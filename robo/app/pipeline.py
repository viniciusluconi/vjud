"""Leitura dos tribunais: listas de intimações, assinatura dos atos e coleta dos autos.

A fila, a análise e a situação do processo (na_fila … concluido) são do app em Go. O robô grava aqui o que lê no
tribunal: a lista, os autos (`pasta`, `dados.capa`) e o andamento da coleta (`mensagem`).
"""
import hashlib
import json
import os
import queue
import re
import shutil
import threading
import time
import traceback
from concurrent.futures import Future
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

from . import analise, capa, db, exportacao, gerador, horario, renuncia, sistemas
from .config import NOME_SISTEMA, SAIDA, SISTEMAS, TRABALHO, eh_eproc, ORIGENS_2G

FILA_COLETA = {s: queue.Queue() for s in SISTEMAS}
ATUALIZANDO = {s: False for s in SISTEMAS}
# Cada coleta traz o número do pedido do app. Um job só vale enquanto for o pedido vigente do processo: se o advogado
# cancelar e pedir de novo, o job antigo que ainda estava na fila é descartado (sem coletar duas vezes a mesma pasta).
# O cancelamento vale para o número do pedido, não para o processo. Ele pode chegar pouco antes da própria coleta: fica
# guardado por VALIDADE_CANCELAMENTO_S.
JOBS = {}
CANCELAR = {}                          # (processo, pedido) -> instante do cancelamento
VALIDADE_CANCELAMENTO_S = 60
_TRAVA = threading.Lock()
_INICIADO = False

MODOS = ("gerar", "coletar")


# ---------------------------------------------------------------- utilidades
def _j(texto, padrao=None):
    return db.json_carregar(texto, padrao)


def _mensagem(pid, mensagem):
    db.executar("UPDATE processos SET mensagem=? WHERE id=?", (mensagem[:600], pid))


def carregar(pid):
    return db.um("SELECT * FROM processos WHERE id=?", (pid,))


# A ciência leva a intimação de "Aguardando Ciência" para "Aguardando Cumprimento" (Projudi) ou de "pendente de
# citação/intimação" para "prazo em aberto" (eproc) e preenche o início e o fim do prazo. O ato continua o mesmo: a
# assinatura (e com ela a peça gerada e o protocolo) não muda.
VOLATEIS_PROJUDI = ("inicio_prazo", "final_prazo")
# eproc: além das datas do prazo, saem a situação e o que só a lista de pendentes mostra (ex.: prazo em dias).
VOLATEIS_EPROC = ("inicio_prazo", "final_prazo", "situacao", "prazo", "ultimo_dia_ciencia")


def estavel(intimacao, sistema=None):
    """A intimação sem o que muda com a ciência. No Projudi, só as que trazem `situacao` (as gravadas antes dela, todas
    aguardando ciência, têm início e fim do prazo vazios). No eproc, todas."""
    if not isinstance(intimacao, dict):
        return intimacao
    if eh_eproc(sistema):           # o eproc de qualquer tribunal
        return {k: v for k, v in intimacao.items() if k not in VOLATEIS_EPROC}
    if "situacao" not in intimacao:
        return intimacao
    return {k: ("" if k in VOLATEIS_PROJUDI else v) for k, v in intimacao.items() if k not in ("situacao", "grau")}


def mesclar_intimacoes(novas, guardadas, sistema=None):
    """Intimação já conhecida mantém o registro guardado; da lista nova vêm só a situação e os dados do prazo."""
    volateis = VOLATEIS_EPROC if eh_eproc(sistema) else (*VOLATEIS_PROJUDI, "situacao")
    conhecidas = {}
    for a in guardadas or []:
        if isinstance(a, dict):
            conhecidas.setdefault((renuncia.chave(a), a.get("grau") == 2, a.get("origem_ato")), []).append(a)
    out = []
    for i in novas or []:
        iguais = conhecidas.get((renuncia.chave(i), i.get("grau") == 2, i.get("origem_ato"))) if isinstance(i, dict) and "situacao" in i else None
        if iguais:
            a = next((x for x in iguais if x.get("evento") == i.get("evento")), iguais[0])
            i = {**i, **{k: v for k, v in a.items() if k not in volateis}}
        out.append(i)
    return out


def assinatura(intimacoes, sistema=None):
    base = sorted(json.dumps(estavel(i, sistema), sort_keys=True, ensure_ascii=False) for i in intimacoes or [])
    return hashlib.sha1(json.dumps(base, ensure_ascii=False).encode("utf-8")).hexdigest()[:16]


def sem_renunciadas(intimacoes, renunciadas):
    """As intimações sem as que tiveram o prazo renunciado: depois da renúncia, o Projudi as tira da Mesa."""
    return [i for i in intimacoes or [] if not (isinstance(i, dict) and renuncia.chave(i) in renunciadas)]


def coleta_confere(processo, con=None, *, aceitar_renunciadas=True):
    pacote = Path(processo["pasta"]) / "pacote.json" if processo["pasta"] else None
    if not pacote or not pacote.is_file():
        return True
    dados = _j(pacote.read_text(encoding="utf-8"), {}) or {}
    if not isinstance(dados, dict):
        return False
    intimacoes = dados.get("intimacoes")
    if assinatura(intimacoes, processo["sistema"]) == processo["assinatura"]:
        return True
    # A coleta continua valendo para as intimações que restaram depois de uma renúncia (uma por vez, no Projudi).
    if not aceitar_renunciadas or processo["sistema"] != "projudi":
        return False
    if con is None:
        with db.conexao() as con:
            feitas = renuncia.renunciadas(con, processo["id"])
    else:
        feitas = renuncia.renunciadas(con, processo["id"])
    atuais = (_j(processo["dados"], {}) or {}).get("intimacoes") or []
    return bool(feitas) and (assinatura(sem_renunciadas(intimacoes, feitas), "projudi")
                             == assinatura(sem_renunciadas(atuais, feitas), "projudi"))


def opcoes_lista(sistema):
    if sistema == "projudi":
        return {"incluirSociedade": db.cfg_ler("projudi_sociedade", "1") == "1", "incluirLidas": True,
                "incluirGrau": True}
    return {"incluirPendentes": True, "conferirPainel": True}


# -------------------------------------------------------------------- listas
# Quantas leituras seguidas contam como incompletas quando a lista do Projudi vem vazia e sem a quantidade: pouco mais de
# uma hora de novas tentativas. Depois delas a mesma resposta vale, com o aviso, e as intimações continuam na lista.
REPETIR_SEM_QUANTIDADE = 6


def _em_lista_nao_lida(intimacao, nao_lidas):
    """A intimação guardada que não apareceu pode estar na lista que faltou ler? Sem `nao_lidas`, não se sabe qual faltou.
    A ciência leva a intimação para a lista de cumprimento: se foi essa que faltou, qualquer uma pode estar nela."""
    return not nao_lidas or "cumprimento" in nao_lidas or intimacao.get("situacao") in (None, "", *nao_lidas)


def _vencida(data, hoje):
    try:
        return datetime.strptime(str(data or "")[:10], "%d/%m/%Y").date() < hoje
    except ValueError:
        return False


def _sem_prova_de_saida(con, sistema, processos, listas):
    """{número: {chave}} das intimações guardadas que deviam estar numa das `listas` do Projudi que vieram vazias e sem a
    quantidade, e não apareceram: uma página assim não prova que elas saíram da Mesa. Ficam de fora as cumpridas e as
    renunciadas pelo Viajud e as de prazo vencido, que saem mesmo."""
    if not listas:
        return {}
    hoje = horario.hoje()
    lidas = {(p.get("numero"), renuncia.chave(i)) for p in processos for i in p.get("intimacoes") or []}
    faltam = {}
    for r in con.execute("SELECT p.id, p.numero, p.dados FROM processos p LEFT JOIN protocolos_projudi t ON "
                         "t.processo_id=p.id AND t.assinatura=p.assinatura WHERE p.sistema=? AND p.presente=1 "
                         "AND t.recibo IS NULL", (sistema,)).fetchall():
        renunciadas = renuncia.renunciadas(con, r["id"])
        for i in (_j(r["dados"], {}) or {}).get("intimacoes") or []:
            if not isinstance(i, dict) or (r["numero"], renuncia.chave(i)) in lidas or renuncia.chave(i) in renunciadas:
                continue
            aberta = i.get("situacao") == "cumprimento"
            if any(i.get("destino") in (None, "", x["destino"])
                   and not _vencida(i.get("final_prazo") if aberta else "", hoje)
                   and (x["situacao"] == "cumprimento" or not aberta and not _vencida(i.get("ultimo_dia_ciencia"), hoje))
                   for x in listas):
                faltam.setdefault(r["numero"], set()).add(renuncia.chave(i))
    return faltam


def _leitura_sem_sucesso(con, sistema, mensagem, avisos):
    """A leitura falhou ('erro') ou faltou parte dela ('parcial'): `atualizado_em` continua sendo o da última completa, e
    as falhas seguidas marcam a próxima tentativa do app."""
    con.execute("INSERT INTO listas(sistema, mensagem, avisos, tentativa_em, falhas) VALUES(?,?,?,?,1) "
                "ON CONFLICT(sistema) DO UPDATE SET mensagem=excluded.mensagem, avisos=excluded.avisos, "
                "tentativa_em=excluded.tentativa_em, falhas=listas.falhas+1",
                (sistema, mensagem, db.json_texto(avisos), db.agora()))


def _iguais(a, b):
    def texto(atos):
        return sorted(json.dumps(i, sort_keys=True, ensure_ascii=False) for i in atos)
    return texto(a) == texto(b)


def gravar_lista(sistema, processos, avisos, mensagem, marcar_ausentes=True, nao_lidas=(), sem_quantidade=()):
    """Grava a lista lida no tribunal: a fila do aplicativo mostra exatamente os processos dela (`presente=1`). Com
    leitura incompleta (`marcar_ausentes=False`), quem não apareceu continua na lista: faltou ler, não saiu da Mesa. Ela
    fica registrada como 'parcial', e o app tenta de novo logo.
    `nao_lidas`: situações cuja lista não foi lida até o fim (ex.: pendentes do eproc).
    `sem_quantidade`: listas do Projudi que vieram vazias sem dizer quantas intimações há.
    Devolve as intimações novas (as que o Viajud ainda não conhecia); na primeira lista do tribunal, nenhuma. O aviso à
    equipe é do app em Go, que lê `intimacoes_recebidas` (avisada_em vazio)."""
    agora = db.agora()
    numeros = []
    recebidas = []                     # intimações que não estavam na lista guardada
    avisos = list(avisos or [])
    parcial = not marcar_ausentes
    with db.conexao() as con:
        con.execute("BEGIN IMMEDIATE")            # a análise do app grava assinatura_gerada enquanto a lista é lida
        lista = con.execute("SELECT atualizado_em, mensagem, avisos, falhas FROM listas WHERE sistema=?", (sistema,)).fetchone()
        # A primeira lista de um tribunal traz tudo o que já estava lá: não é novidade. Se ela veio incompleta, o que
        # aparecer nas seguintes é.
        primeira = not (lista and lista["atualizado_em"]) and not con.execute(
            "SELECT 1 FROM intimacoes_recebidas WHERE sistema=? LIMIT 1", (sistema,)).fetchone()
        sem_prova = {} if parcial else _sem_prova_de_saida(con, sistema, processos, sem_quantidade)
        if sem_prova:
            aviso = ("O Projudi não informou a quantidade de intimações, e parte das que estavam na lista não apareceu "
                     f"({len(sem_prova)} processo(s)). Elas continuam aqui: confira no tribunal.")
            avisos.append(aviso)
            ja_vale = (lista and lista["mensagem"] not in ("erro", "parcial")
                       and aviso in (_j(lista["avisos"], []) or []))
            parcial = not ja_vale and (lista["falhas"] if lista else 0) < REPETIR_SEM_QUANTIDADE
        for p in processos:
            numero = (p.get("numero") or "").strip()
            if not numero or numero in numeros:
                continue
            numeros.append(numero)
            atual = con.execute("SELECT id, dados, assinatura, assinatura_gerada, presente FROM processos WHERE sistema=? "
                                "AND numero=?", (sistema, numero)).fetchone()
            intimacoes = p.get("intimacoes") or []
            conhecidas = set()
            if atual:
                guardadas = (_j(atual["dados"], {}) or {}).get("intimacoes") or []
                conhecidas = {renuncia.chave(i) for i in guardadas if isinstance(i, dict)}
                intimacoes = mesclar_intimacoes(intimacoes, guardadas, sistema)
                lidas = {renuncia.chave(i) for i in intimacoes if isinstance(i, dict)}
                intimacoes += [i for i in guardadas if isinstance(i, dict) and renuncia.chave(i) not in lidas
                               and (_em_lista_nao_lida(i, nao_lidas) if not marcar_ausentes
                                    else renuncia.chave(i) in sem_prova.get(numero, ()))]
            dados = {"url": p.get("url") or "", "intimacoes": intimacoes}
            capa_guardada = atual and (_j(atual["dados"], {}) or {}).get("capa")
            if isinstance(capa_guardada, dict):
                dados["capa"] = capa_guardada        # classe e juízo da capa coletada (capa.py)
            ass = assinatura(dados["intimacoes"], sistema)
            if atual:
                gerada = atual["assinatura_gerada"]
                if sistema == "projudi" and gerada and gerada == atual["assinatura"] != ass:
                    # Só saíram intimações com o prazo renunciado: a análise continua valendo para as que restaram,
                    # que podem ter a renúncia feita uma de cada vez sem nova análise.
                    guardadas = (_j(atual["dados"], {}) or {}).get("intimacoes") or []
                    feitas = renuncia.renunciadas(con, atual["id"])
                    restantes = sem_renunciadas(intimacoes, feitas)
                    if feitas and restantes and (assinatura(sem_renunciadas(guardadas, feitas), sistema)
                                                 == assinatura(restantes, sistema)):
                        gerada = ass
                # O endereço dos autos muda a cada leitura; `atualizado_em` só anda com as intimações ou com a volta à lista.
                mudou = not atual["presente"] or not _iguais(intimacoes, guardadas)
                con.execute("UPDATE processos SET dados=?, assinatura=?, assinatura_gerada=?, presente=1, "
                            "atualizado_em=COALESCE(?, atualizado_em) WHERE id=?",
                            (db.json_texto(dados), ass, gerada, agora if mudou else None, atual["id"]))
            else:
                con.execute("INSERT INTO processos(sistema, numero, dados, assinatura, presente, visto_em, "
                            "atualizado_em, status) VALUES(?,?,?,?,1,?,?,'nova')",
                            (sistema, numero, db.json_texto(dados), ass, agora, agora))
                atual = con.execute("SELECT id FROM processos WHERE sistema=? AND numero=?", (sistema, numero)).fetchone()
            # As que o Viajud já conhecia (de antes deste registro) entram como iniciais: se saírem e voltarem à lista,
            # não contam como recebidas de novo.
            con.executemany("INSERT INTO intimacoes_recebidas(processo_id, sistema, chave, inicial, recebida_em) "
                            "VALUES(?,?,?,1,?) ON CONFLICT DO NOTHING", [(atual["id"], sistema, k, agora) for k in conhecidas if k])
            for i in intimacoes:
                k = renuncia.chave(i) if isinstance(i, dict) else ""
                if k and k not in conhecidas and con.execute(
                        "INSERT INTO intimacoes_recebidas(processo_id, sistema, chave, inicial, prazo, recebida_em) "
                        "VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
                        (atual["id"], sistema, k, int(primeira), str(i.get("final_prazo") or ""), agora)).rowcount and not primeira:
                    recebidas.append({"processo_id": atual["id"], "numero": numero, "intimacao": i})
        ficam = [*numeros, *sem_prova]
        if not marcar_ausentes:
            pass
        elif ficam:
            con.execute(f"UPDATE processos SET presente=0 WHERE sistema=? AND presente=1 AND numero NOT IN "
                        f"({','.join('?' * len(ficam))})", (sistema, *ficam))
        else:
            con.execute("UPDATE processos SET presente=0 WHERE sistema=?", (sistema,))
        if parcial:
            _leitura_sem_sucesso(con, sistema, "parcial", avisos)
        else:
            con.execute("INSERT INTO listas(sistema, atualizado_em, mensagem, avisos, tentativa_em, falhas) "
                        "VALUES(?,?,?,?,?,0) ON CONFLICT(sistema) DO UPDATE SET atualizado_em=excluded.atualizado_em, "
                        "mensagem=excluded.mensagem, avisos=excluded.avisos, tentativa_em=excluded.tentativa_em, falhas=0",
                        (sistema, agora, mensagem, db.json_texto(avisos), agora))
    return recebidas


def _guardar_leitura(sistema, r):
    """Grava a leitura como o navegador a devolveu, na atualização da lista ou no meio de uma coleta."""
    return gravar_lista(sistema, r["processos"], r["avisos"], f"{len(r['processos'])} processo(s)",
                        marcar_ausentes=not r.get("incompleta"), nao_lidas=r.get("nao_lidas") or (),
                        sem_quantidade=r.get("sem_quantidade") or ())


def _erro_lista(sistema, mensagem):
    with db.conexao() as con:
        _leitura_sem_sucesso(con, sistema, "erro", [mensagem])


def atualizar_lista(sistema):
    with _TRAVA:
        if ATUALIZANDO[sistema]:
            return False
        ATUALIZANDO[sistema] = True

    def tarefa():
        try:
            nav = sistemas.navegador(sistema)
            _guardar_leitura(sistema, nav.executar("listar", opcoes_lista(sistema), timeout=1200))
        except TimeoutError:
            _erro_lista(sistema, "A leitura da lista no tribunal demorou demais. Tente atualizar de novo em alguns "
                                 "minutos.")
        except Exception as e:  # noqa: BLE001
            if not isinstance(e, sistemas.ErroSistema):
                traceback.print_exc()
            _erro_lista(sistema, mensagem_amigavel(e)[:500])
        finally:
            ATUALIZANDO[sistema] = False
    threading.Thread(target=tarefa, daemon=True, name=f"lista-{sistema}").start()
    return True


# ------------------------------------------------------------------ consulta
def origem_somente_lista(r):
    if not r:
        return False
    if r["sistema"] in ORIGENS_2G:
        return True
    if r["sistema"] != "projudi":
        return False
    atos = (_j(r["dados"], {}) or {}).get("intimacoes") or []
    return any(isinstance(a, dict) and a.get("origem_ato") == "recurso" for a in atos)

def recurso_projudi_coletavel(r):
    if not r or r["sistema"] != "projudi" or not origem_somente_lista(r):
        return False
    dados = _j(r["dados"], {}) or {}
    try:
        u = urlsplit(dados.get("url") or "")
        return (u.scheme == "https" and u.netloc == "projudi.tjpr.jus.br"
                and u.path == "/projudi/processo/recursal/recurso.do" and not u.fragment
                and re.fullmatch(r"_tj=[a-fA-F0-9]+", u.query) is not None)
    except ValueError:
        return False


def _bloqueia_coleta(r):
    return origem_somente_lista(r) and not recurso_projudi_coletavel(r)


def _lista_textos(valor):
    if isinstance(valor, str):
        valor = [valor]
    return [str(x) for x in valor if str(x).strip()] if isinstance(valor, list) else []


def normalizar_resultado(res):
    """A IA pode devolver um campo com o tipo errado (ex.: lista em vez de texto). Corrige antes de gravar: um
    resultado malformado não pode derrubar a mesa da equipe inteira."""
    if not isinstance(res, dict):
        return {}
    for k in ("providencia", "justificativa", "cliente", "polo_cliente", "parte_contraria", "fase", "ato_pendente",
              "modelo_utilizado", "mensagem_cliente", "regra_sugerida", "motivo_sem_peca", "nome_arquivo"):
        if k in res and not isinstance(res[k], str):
            res[k] = "; ".join(_lista_textos(res[k])) if isinstance(res[k], list) else ""
    for k in ("documentos_anexar", "riscos", "observacoes"):
        if k in res:
            res[k] = _lista_textos(res[k])
    for k in ("prazo", "calculo"):
        if k in res and not isinstance(res[k], dict):
            res[k] = {}
    return res


class Recusado(Exception):
    pass


# ------------------------------------------------------------------- coleta
def _cancelado(job):
    """Verdadeiro se o job deve parar: foi cancelado ou outro pedido do mesmo processo o substituiu."""
    return not _pedido_vale(job)


def _pedido_vale(job):
    with _TRAVA:
        return JOBS.get(job["id"]) == job.get("pedido") and (job["id"], job.get("pedido")) not in CANCELAR


def cancelar(pid, pedido):
    """Interrompe a coleta desse pedido na próxima etapa (ou antes de começar, se ainda estiver na fila)."""
    agora = time.monotonic()
    with _TRAVA:
        for chave in [c for c, quando in CANCELAR.items()
                      if JOBS.get(c[0]) != c[1] and agora - quando > VALIDADE_CANCELAMENTO_S]:
            del CANCELAR[chave]
        CANCELAR[(pid, str(pedido))] = agora
        return JOBS.get(pid) == str(pedido)


def _interromper_se_cancelado(job):
    if _cancelado(job):
        raise Interrompido()


class Interrompido(Exception):
    """Cancelamento percebido no meio de uma etapa longa (ex.: OCR)."""


def mensagem_amigavel(e):
    """Texto do erro para o advogado: sem nome de exceção nem detalhe técnico."""
    if isinstance(e, TimeoutError):
        return "O tribunal demorou demais para responder. Tente de novo mais tarde."
    if isinstance(e, (sistemas.ErroSistema, RuntimeError, Recusado)) and str(e).strip():
        return str(e).strip()
    return "Falha inesperada no servidor. Tente de novo; se repetir, avise o administrador."


def _detalhe(e):
    """Motivo curto para os avisos da coleta (vazio quando é uma falha técnica sem explicação útil)."""
    if isinstance(e, TimeoutError):
        return "o tribunal demorou demais para responder"
    if isinstance(e, (sistemas.ErroSistema, exportacao.ErroExportacao, RuntimeError)) and str(e).strip():
        return str(e).strip().rstrip(".")[:300]
    return ""


def _assinatura_do_pacote(pacote, sistema):
    """Assinatura das intimações com que os autos foram coletados: a análise fica vinculada a elas, mesmo que a lista mude
    enquanto a peça é redigida. None quando o pacote não as registra."""
    if not isinstance(pacote, dict) or pacote.get("intimacoes") is None:
        return None
    return assinatura(pacote["intimacoes"], sistema)


def assinatura_coletada(pid):
    r = carregar(pid)
    if not r:
        raise Recusado("Processo não encontrado.")
    arquivo = Path(r["pasta"]) / "pacote.json" if r["pasta"] else None
    if not arquivo or not arquivo.is_file():
        return None
    return _assinatura_do_pacote(_j(arquivo.read_text(encoding="utf-8"), {}), r["sistema"])


def _coletar(job):
    """Baixa os autos e grava o pacote. A situação e os arquivos do processo quem grava é o app, com o que isto devolve."""
    pid = job["id"]
    _interromper_se_cancelado(job)
    r = carregar(pid)
    if not r:
        raise Recusado("Processo não encontrado.")
    if _bloqueia_coleta(r):
        raise Recusado("Esta origem de 2º grau está disponível somente para listagem.")
    if r["status"] == "protocolando":
        raise Recusado("Aguarde o resultado do protocolo no tribunal.")
    sistema = r["sistema"]
    nav = sistemas.navegador(sistema)
    dados = _j(r["dados"], {}) or {}
    processo = {"numero": r["numero"], "url": dados.get("url") or "", "intimacoes": dados.get("intimacoes") or []}
    recurso = recurso_projudi_coletavel(r)
    if recurso:
        processo["recurso"] = True
    opcoes = {"maxDocs": db.cfg_int("max_docs", 20, 5, 40), "pausaMs": 300}
    pasta = TRABALHO / analise.slug_processo(sistema, r["numero"])
    _mensagem(pid, f"{NOME_SISTEMA[sistema]}: abrindo o processo pelo número…")
    progresso = lambda t: _mensagem(pid, t)  # noqa: E731
    pacote, aviso = None, ""
    if recurso or (db.cfg_ler("coleta_modo", "exportacao") or "exportacao") == "exportacao":
        try:
            pacote, processo = _coletar_exportacao(nav, sistema, processo, opcoes, pasta, job, progresso)
        except (sistemas.ErroLogin, Interrompido):
            raise
        except TimeoutError:
            # O navegador ainda pode estar no meio do download: não emenda outra leitura atrás dele.
            raise RuntimeError("O tribunal demorou demais para entregar o processo completo. Tente de novo mais tarde.") from None
        except Exception as e:  # noqa: BLE001 - a leitura documento a documento continua disponível para 1º grau
            if recurso:
                raise
            if isinstance(e, sistemas.ErroSistema) and _erro_de_acesso(e):
                raise
            if not isinstance(e, (sistemas.ErroSistema, exportacao.ErroExportacao, RuntimeError)):
                traceback.print_exc()
            detalhe = _detalhe(e)
            aviso = ("Não foi possível usar o processo completo gerado pelo tribunal"
                     + (f" ({detalhe})" if detalhe else "") + ". Os documentos foram lidos um a um.")
            _mensagem(pid, aviso)
    if pacote is None:
        _interromper_se_cancelado(job)
        pacote, processo = _executar_no_processo(nav, sistema, processo, "coletar", opcoes, progresso=progresso)
        if aviso:
            pacote.setdefault("avisos", []).insert(0, aviso)
    _interromper_se_cancelado(job)
    # O sistema do pacote é o do processo (a análise usa o nome do tribunal e as regras do eproc ou do Projudi).
    pacote["sistema"] = sistema

    def progresso_pacote(texto):                 # o OCR pode levar minutos: o cancelamento vale entre as páginas
        _interromper_se_cancelado(job)
        _mensagem(pid, texto)
    salvo = analise.salvar_pacote(pacote, pasta, progresso=progresso_pacote, cancelado=lambda: not _pedido_vale(job))
    db.executar("UPDATE processos SET pasta=? WHERE id=?", (str(pasta), pid))
    try:
        capa.gravar(pid, sistema, salvo)      # classe e juízo da capa, para a lista
    except Exception:  # noqa: BLE001 - a exibição nunca derruba a coleta
        traceback.print_exc()
    arquivos = []
    if job["modo"] == "coletar":
        destino = gerador.pasta_do_dia("Pacotes")
        nome = gerador.nome_unico(destino, gerador.limpar_nome(f"Pacote {r['numero']}"), [".md", ".zip", ".pdf"])
        shutil.copyfile(pasta / "pacote.md", destino / f"{nome}.md")
        zipado = shutil.make_archive(str(destino / nome), "zip", root_dir=str(pasta), base_dir="documentos")
        arquivos = [{"tipo": "pacote", "rotulo": "Pacote (.md)", "nome": f"{nome}.md",
                     "caminho": (destino / f"{nome}.md").relative_to(SAIDA).as_posix()},
                    {"tipo": "documentos", "rotulo": "Documentos (.zip)", "nome": Path(zipado).name,
                     "caminho": Path(zipado).relative_to(SAIDA).as_posix()}]
        exportados = sorted((pasta / "exportacao").glob("exportacao_*.pdf")) if salvo.get("origem") == "exportacao" else []
        for i, origem in enumerate(exportados, 1):
            alvo = destino / (f"{nome}.pdf" if len(exportados) == 1 else f"{nome} parte {i}.pdf")
            try:
                os.link(origem, alvo)          # mesmo disco: não duplica o arquivo
            except OSError:
                shutil.copyfile(origem, alvo)
            arquivos.append({"tipo": "processo_completo", "nome": alvo.name,
                             "rotulo": "Processo completo (.pdf)" + (f" parte {i}" if len(exportados) > 1 else ""),
                             "caminho": alvo.relative_to(SAIDA).as_posix()})
    _interromper_se_cancelado(job)
    return {"ok": True, "documentos": len(salvo.get("documentos") or []), "arquivos": arquivos,
            "assinatura": _assinatura_do_pacote(salvo, sistema)}


def _erro_de_acesso(erro):
    """Falha do acesso ao tribunal (login, cadastro, tribunal fora do ar ou sem rede): outra forma de ler os autos
    também falharia, então a coleta para com a mensagem do acesso."""
    if isinstance(erro, (sistemas.ErroInstabilidade, sistemas.ErroConfiguracao)):
        return True
    texto = str(erro)
    return "login" in texto.lower() or "Cadastre" in texto or "CAPTCHA" in texto


def _executar_no_processo(nav, sistema, processo, comando, opcoes, timeout=2400, progresso=None):
    """Executa o comando no processo. O endereço do processo pode expirar com a sessão: se falhar, relê a lista e
    tenta mais uma vez. Devolve (resultado, processo com o endereço usado)."""
    try:
        return nav.executar(comando, processo, opcoes, timeout=timeout, progresso=progresso), processo
    except (sistemas.ErroLogin, sistemas.ErroExportacaoTribunal, TimeoutError):
        # Falha da exportação ou tempo esgotado (o navegador pode seguir ocupado): não é endereço vencido.
        raise
    except Exception as e:  # noqa: BLE001
        if isinstance(e, sistemas.ErroSistema) and _erro_de_acesso(e):
            raise
        if not processo.get("url"):
            raise                     # cadastrado pelo número (fora da lista): abre pela pesquisa, reler a lista não ajuda
        r = nav.executar("listar", opcoes_lista(sistema), timeout=1200)
        _guardar_leitura(sistema, r)
        novo = next((x for x in r["processos"] if x.get("numero") == processo["numero"]), None)
        if not novo:
            raise RuntimeError("O processo não abriu no tribunal e não está mais na lista de intimações.") from None
        # As intimações gravadas (mescladas com as já conhecidas) mantêm a assinatura do processo.
        gravado = db.um("SELECT dados FROM processos WHERE sistema=? AND numero=?", (sistema, processo["numero"])) or {}
        intimacoes = (_j(gravado.get("dados"), {}) or {}).get("intimacoes") or novo.get("intimacoes")
        processo = {**processo, "url": novo.get("url"), "intimacoes": intimacoes or processo["intimacoes"]}
        return nav.executar(comando, processo, opcoes, timeout=timeout, progresso=progresso), processo


def _exportacao_vencida(pacote, faltantes, recurso):
    """A exportação que já estava na lista do Projudi é anterior a algum documento do processo? O que falta no meio dela é
    erro do tribunal, lido depois um a um; do recurso, que não tem essa leitura, nada pode faltar."""
    ultimo = max(d["evento"] for d in pacote["documentos"])
    return any(recurso or int(f.split(".")[0]) > ultimo for f in faltantes)


def _coletar_exportacao(nav, sistema, processo, opcoes, pasta, job=None, progresso=None):
    """Autos inteiros pela exportação do próprio sistema; o que ela não trouxer é lido documento a documento."""
    destino = pasta / "exportacao"
    shutil.rmtree(destino, ignore_errors=True)
    destino.mkdir(parents=True, exist_ok=True)
    opcoes_exp = {**opcoes, "destino": str(destino)}
    intervalo = (db.cfg_ler("exportacao_intervalo_ms", "") or "").strip()     # interno (testes); padrão no coletor
    if intervalo.isdigit():
        opcoes_exp["intervaloExportacaoMs"] = int(intervalo)
    for nova in (False, True):
        r, processo = _executar_no_processo(nav, sistema, processo, "exportar", {**opcoes_exp, "nova": nova}, timeout=3600,
                                            progresso=progresso)
        try:
            pacote, faltantes = exportacao.montar(sistema, r["pacote"], r["arquivos"])
        except exportacao.ErroExportacao:
            if not r.get("anterior"):
                raise
            continue                  # a que já estava na lista do Projudi não é do processo completo: pede outra
        if not (r.get("anterior") and _exportacao_vencida(pacote, faltantes, processo.get("recurso"))):
            break
    if faltantes and processo.get("recurso"):
        raise exportacao.ErroExportacao("A exportação do recurso não trouxe todos os documentos do índice. Nenhuma peça foi gerada.")
    if faltantes:
        if job:
            _interromper_se_cancelado(job)
        prefixo = "mov." if sistema == "projudi" else "evento"
        try:
            extra = nav.executar("coletar", processo, {**opcoes, "somenteIds": faltantes, "maxDocs": len(faltantes)},
                                 timeout=2400, progresso=progresso)
            lidos = {str(d.get("id")) for d in extra.get("documentos") or []}
            pacote["documentos"] += extra.get("documentos") or []
            pacote["avisos"] += extra.get("avisos") or []
            pacote["nao_coletados"] = [f"{prefixo} {f}" for f in faltantes if str(f) not in lidos]
        except sistemas.ErroLogin:
            raise
        except Exception as e:  # noqa: BLE001
            detalhe = _detalhe(e)
            pacote["avisos"].append(f"{len(faltantes)} documento(s) não vieram no processo completo e não puderam ser "
                                    "lidos um a um" + (f" ({detalhe[:200]})" if detalhe else "") + ".")
            pacote["nao_coletados"] = [f"{prefixo} {f}" for f in faltantes]
    return pacote, processo


# ----------------------------------------------------------------- threads
def coletar(pid, modo, pedido):
    """Põe a coleta na fila do sistema do processo (uma de cada vez por tribunal). Devolve o Future com o resultado."""
    if modo not in MODOS:
        raise Recusado("Modo inválido.")
    r = carregar(pid)
    if not r:
        raise Recusado("Processo não encontrado.")
    if r["sistema"] not in FILA_COLETA:
        raise Recusado("Sistema desconhecido.")
    iniciar()
    job = {"id": pid, "pedido": str(pedido), "modo": modo, "resultado": Future()}
    with _TRAVA:
        quando = CANCELAR.get((pid, job["pedido"]))
        if quando is not None and time.monotonic() - quando > VALIDADE_CANCELAMENTO_S:
            del CANCELAR[(pid, job["pedido"])]
        JOBS[pid] = job["pedido"]
    FILA_COLETA[r["sistema"]].put(job)
    return job["resultado"]


def _trabalhador(fila):
    while True:
        job = fila.get()
        try:
            if not job["resultado"].set_running_or_notify_cancel():
                continue                          # quem pediu não espera mais (o servidor está parando)
            resultado = _coletar(job)
        except Interrompido:
            job["resultado"].set_result({"ok": False, "cancelado": True})
        except Exception as e:  # noqa: BLE001
            if not isinstance(e, (sistemas.ErroSistema, Recusado, RuntimeError, TimeoutError)):
                traceback.print_exc()
            job["resultado"].set_exception(e)
        else:
            job["resultado"].set_result(resultado)
        finally:
            with _TRAVA:
                CANCELAR.pop((job["id"], job["pedido"]), None)
                if JOBS.get(job["id"]) == job["pedido"]:
                    del JOBS[job["id"]]
            fila.task_done()


def iniciar():
    global _INICIADO
    with _TRAVA:
        if _INICIADO:
            return
        _INICIADO = True
    for s in SISTEMAS:
        threading.Thread(target=_trabalhador, args=(FILA_COLETA[s],), daemon=True, name=f"coleta-{s}").start()
