"""Cadastro de processo pelo número (página Processos), para o que não veio da lista de intimações.

O servidor põe o comando "buscar" (sem baixar documentos) na fila do navegador do sistema, a mesma da coleta, com a
guarda que bloqueia os endereços de ciência, de protocolo e de renúncia: a pesquisa não tem efeito no tribunal. Cada
pesquisa fica registrada (quem, qual processo, quando, resultado).

Limites: um número máximo de pesquisas por hora por sistema (`consultas_hora`, 30 de início), nada roda com o login
suspenso ou sem cadastro, e cada pesquisa espera no máximo TEMPO_MAXIMO na fila e no tribunal.

Só no eproc, pela pesquisa rápida do cabeçalho: o Projudi não tem pesquisa pelo número. O sistema sai do número do CNJ
quando não é informado (8.16 → eproc do TJPR, 8.24 → TJSC, 4.04 → JF pela origem).
"""
import threading
from datetime import datetime, timedelta, timezone

from . import busca, db, pipeline, sistemas
from .config import NOME_SISTEMA, ORIGENS_2G, SISTEMAS, eh_eproc

TEMPO_MAXIMO = 300                 # segundos de espera por pesquisa (fila do navegador + tribunal)
# Justiça e tribunal do número do CNJ (J.TR) → eproc daquele tribunal. Na Justiça Federal da 4ª Região, a seção
# judiciária sai dos dois primeiros dígitos da origem (70 PR, 71 RS, 72 SC).
_EPROC_DO_CNJ = {("8", "16"): "eproc", ("8", "24"): "eproc_tjsc", ("8", "21"): "eproc_tjrs"}
_JF_DA_ORIGEM = {"70": "eproc_jfpr", "71": "eproc_jfrs", "72": "eproc_jfsc"}
LIMITE_HORA_PADRAO = 30
_TRAVA = threading.Lock()


class Erro(Exception):
    pass


def _nome(sistema):
    return NOME_SISTEMA.get(sistema, sistema)


mascara_cnj = busca.mascara_cnj


def sistema_do_numero(numero):
    """eproc provável do processo pelo número do CNJ (só os cadastrados); None se não der para saber."""
    d = busca.digitos(numero)
    if len(d) != 20:
        return None
    s = _EPROC_DO_CNJ.get((d[13], d[14:16]))
    if not s and (d[13], d[14:16]) == ("4", "04"):
        s = _JF_DA_ORIGEM.get(d[16:18])
    return s if s in SISTEMAS and sistemas.configurado(s) else None


def _externo(ref, sistema):
    """Número e sistema de um processo que não está no Viajud (só eproc, pela pesquisa rápida)."""
    numero = mascara_cnj(ref)
    if len(busca.digitos(ref)) != 20:
        raise Erro("Processo não encontrado no Viajud. Informe o número completo no padrão do CNJ "
                   "(0000000-00.0000.0.00.0000).")
    sistema = (sistema or "").strip() or sistema_do_numero(numero)
    if not sistema:
        raise Erro("O processo não está no Viajud e o sistema não sai do número. Confira o número e se o acesso ao "
                   "eproc desse tribunal está cadastrado em Configurações.")
    if not eh_eproc(sistema):
        raise Erro("O Projudi não tem pesquisa pelo número para processos fora da lista de intimações. Só o eproc tem.")
    return numero, sistema


def _conferir_login(sistema):
    if sistema in ORIGENS_2G:
        raise Erro("A origem de 2º grau está disponível somente para a lista de intimações.")
    if sistema not in SISTEMAS:
        raise Erro("Sistema desconhecido.")
    if not sistemas.configurado(sistema):
        raise Erro(f"O {_nome(sistema)} não tem usuário e senha cadastrados em Configurações.")
    s = sistemas.suspensao(sistema)
    if s:
        raise Erro(f"O login automático do {_nome(sistema)} está parado ({s.get('mensagem')}). Resolva em "
                   "Configurações › Tribunais antes de pesquisar.")


def limite_hora():
    return db.cfg_int("consultas_hora", LIMITE_HORA_PADRAO, 1, 200)


def _registrar(usuario, sistema, numero):
    """Confere o limite por hora do sistema e registra a pesquisa (estado na_fila), numa operação só."""
    maximo = limite_hora()
    desde = (datetime.now(timezone.utc) - timedelta(hours=1)).strftime("%Y-%m-%d %H:%M:%S")
    with _TRAVA:
        n = db.um("SELECT COUNT(*) AS n FROM consultas_tribunal WHERE sistema=? AND criado_em>=?", (sistema, desde))["n"]
        if n >= maximo:
            raise Erro(f"O limite de {maximo} pesquisas por hora ao {_nome(sistema)} foi atingido. Tente de novo mais "
                       "tarde (o limite protege a conta do escritório no tribunal).")
        cid, _ = db.executar("INSERT INTO consultas_tribunal(usuario_id, sistema, numero, tipo, estado, criado_em) "
                             "VALUES(?,?,?,?,?,?)", (usuario["id"], sistema, numero, "cadastro", "na_fila", db.agora()))
    return cid


def _concluir(cid, estado, mensagem):
    db.executar("UPDATE consultas_tribunal SET estado=?, mensagem=?, concluido_em=? WHERE id=?",
                (estado, str(mensagem or "")[:600], db.agora(), cid))


def cadastrar(usuario, ref, sistema=None):
    """Cadastra no Viajud um processo que não veio da lista de intimações: pesquisa o número no tribunal (só
    eproc, pela pesquisa rápida, sem baixar documentos), confere que ele existe e cria o processo fora da lista
    (`presente=0`), com a capa lida. Daí em diante ele é um processo do Viajud como os outros: autos, análise,
    peça com o timbrado e protocolo. Se uma intimação dele chegar pela lista, a mesma linha passa a valer para ela.
    Devolve (processo, cadastrado_agora)."""
    r = busca.achar_processo(ref)
    if r:
        return r, False
    numero, sistema = _externo(ref, sistema)
    _conferir_login(sistema)
    cid = _registrar(usuario, sistema, numero)
    nav = sistemas.navegador(sistema)
    try:
        pacote = nav.executar("buscar", numero, {"somenteIds": [], "maxDocs": 1, "pausaMs": 0}, timeout=TEMPO_MAXIMO)
    except TimeoutError:
        _concluir(cid, "tempo", "Tempo esgotado")
        raise Erro(f"O navegador do {_nome(sistema)} está ocupado e a pesquisa não terminou em "
                   f"{TEMPO_MAXIMO // 60} minutos. Tente de novo mais tarde.") from None
    except Exception as e:  # noqa: BLE001
        motivo = pipeline.mensagem_amigavel(e)
        _concluir(cid, "erro", motivo)
        raise Erro(f"O processo não foi encontrado no {_nome(sistema)}: {motivo} (confira o número; ele pode estar "
                   "em outro sistema, como o Projudi).") from None
    pacote = pacote or {}
    if not (pacote.get("eventos") or pacote.get("cabecalho")):
        _concluir(cid, "erro", "Página do processo sem eventos")
        raise Erro(f"O {_nome(sistema)} não mostrou a página do processo {numero}.")
    agora = db.agora()
    dados = {"url": "", "intimacoes": [], "cadastro": {"usuario_id": usuario["id"], "em": agora}}
    db.executar("INSERT INTO processos(sistema, numero, dados, assinatura, presente, visto_em, atualizado_em, status) "
                "VALUES(?,?,?,?,0,?,?,'nova') ON CONFLICT(sistema, numero) DO NOTHING",
                (sistema, numero, db.json_texto(dados), pipeline.assinatura([], sistema), agora, agora))
    r = db.um("SELECT * FROM processos WHERE sistema=? AND numero=?", (sistema, numero))
    try:
        from . import capa                      # classe e juízo da capa, para a lista
        capa.gravar(r["id"], sistema, pacote)
        r = db.um("SELECT * FROM processos WHERE id=?", (r["id"],))
    except Exception:  # noqa: BLE001 - a capa é só exibição
        pass
    db.executar("UPDATE consultas_tribunal SET processo_id=? WHERE id=?", (r["id"], cid))
    _concluir(cid, "ok", "processo cadastrado")
    return r, True
