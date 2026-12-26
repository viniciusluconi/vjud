"""O que as telas mostravam, lido do mesmo banco: só para os testes.

O detalhe do processo e a lista agora são do app em Go. As simulações dos tribunais conferem por eles o resultado de um
protocolo, de uma renúncia ou de uma coleta; por isso a leitura do Viajud antigo continua aqui, com as mesmas regras.
"""
from collections import defaultdict
from pathlib import Path

from app import capa, certificado, db, eproc_renuncia, protocolo, renuncia, sistemas
from app.config import SISTEMAS, eh_eproc
from app.pipeline import ATUALIZANDO, FILA_COLETA, _bloqueia_coleta, _j, recurso_projudi_coletavel


def registros(ids):
    grupos = defaultdict(list)
    if ids:
        marcas = ",".join("?" for _ in ids)
        for r in db.todos(f"""SELECT t.*, u.nome AS usuario FROM renuncias_projudi t LEFT JOIN usuarios u
                              ON u.id=t.usuario_id WHERE processo_id IN ({marcas}) ORDER BY t.id DESC""", ids):
            r["ato"] = db.json_carregar(r["ato"], {})
            grupos[r["processo_id"]].append(r)
    return grupos


def resumo_renuncia(p, resultado, atos, historico):
    chaves = {renuncia.chave(a) for a in atos}
    atuais = [r for r in historico if r["chave"] in chaves]
    recibos = [r["recibo"] for r in atuais if r["recibo"]]
    estados = {r["estado"] for r in atuais}
    estado = next((s for s in ("enviando", "preparando", "incerto", "falhou") if s in estados), None)
    if not estado and recibos:
        estado = "cumprido" if len(recibos) == len(chaves) else "parcial"
    por_ato = renuncia.situacao_dos_atos(p, resultado, atos, historico)
    mensagem = next((r["mensagem"] for r in atuais if r["estado"] == estado), "")
    renuncia_na_versao = any(r["estado"] == "cumprido" and r["versao"] == p["versao"] for r in historico)
    return {"pode_renunciar": any(s["pode"] for s in por_ato), "estado_renuncia": estado, "mensagem_renuncia": mensagem,
            "recibos_renuncia": recibos, "renuncia_atos": por_ato, "renuncia_na_versao": renuncia_na_versao}


def resumo_renuncia_eproc(r):
    """Situação da renúncia para a lista e a página do processo."""
    m = eproc_renuncia.motivo(r, bool(r.get("protocolo_incerto")))
    return {"renuncia_eproc": {"pode": m is None, "motivo": m or "", "atual": bool(r.get("renuncia_eproc_atual"))}}


def historico_eproc(pid):
    linhas = db.todos("""SELECT t.id,t.assinatura,t.versao,t.evento,t.prazos,t.documentos,t.estado,t.ciencia,t.recibo,t.renuncia,
        t.mensagem,t.atualizado_em,t.usuario_id,u.nome AS usuario FROM protocolos_eproc t
        LEFT JOIN usuarios u ON u.id=t.usuario_id WHERE processo_id=? ORDER BY t.id DESC""", (pid,))
    for t in linhas:
        t["prazos"] = _j(t["prazos"])
        t["documentos"] = _j(t["documentos"])
    return linhas


def exibicao(sistema, dados):
    """Classe, juízo e a parte (Projudi) para mostrar; textos crus, a formatação fica na tela."""
    dados = dados if isinstance(dados, dict) else {}
    lida = dados.get("capa") if isinstance(dados.get("capa"), dict) else {}
    atos = [a for a in dados.get("intimacoes") or [] if isinstance(a, dict)]
    primeiro = atos[0] if atos else {}
    if eh_eproc(sistema):
        codigo = capa.codigo_juizo(primeiro.get("juizo"))
        return {"classe": lida.get("classe") or primeiro.get("classe") or "",
                "juizo": lida.get("juizo") or (_j(db.cfg_ler(capa.CFG_MAPA), {}) or {}).get(f"{sistema}|{codigo}") or codigo, "parte": ""}
    linhas = primeiro.get("linhas") or []
    return {"classe": lida.get("classe") or "", "juizo": lida.get("juizo") or (linhas[1] if len(linhas) > 1 else ""),
            "parte": (linhas[0] if linhas else "") or primeiro.get("parte_juizo") or ""}


def _intimacoes_publicas(r, dados):
    atos = dados.get("intimacoes") or []
    if r["sistema"] != "projudi" or not any(isinstance(a, dict) and a.get("origem_ato") == "recurso" for a in atos):
        return atos
    chaves = _j(db.cfg_ler("projudi_2g_atos_confirmados", "[]"), []) or []
    return [{**a, "grau": 2} if isinstance(a, dict) and a.get("origem_ato") == "recurso"
            and f'{r["numero"]}:{renuncia.chave(a)}' in chaves else a for a in atos]

def _publico(r, nomes, renuncias=()):
    dados = _j(r.get("dados"), {}) or {}
    res = _j(r.get("resultado"), {}) or {}
    res = res if isinstance(res, dict) else {}
    prazo = res.get("prazo") if isinstance(res.get("prazo"), dict) else {}
    chaves = {renuncia.chave(a) for a in dados.get("intimacoes") or []}
    aberta_na_renuncia = r["presente"] and any(t["ciencia"] and not t["recibo"] and t["estado"] in ("falhou", "incerto")
                                               and t["chave"] in chaves for t in renuncias)
    return {
        "id": r["id"], "sistema": r["sistema"], "numero": r["numero"],
        "intimacoes": _intimacoes_publicas(r, dados),
        "somente_lista": _bloqueia_coleta(r),
        "somente_leitura": recurso_projudi_coletavel(r),
        "presente": bool(r["presente"]),
        "status": r["status"], "mensagem": r.get("mensagem") or "",
        "estado_protocolo": r.get("estado_protocolo"), "protocolo": r.get("recibo"),
        "mensagem_protocolo": r.get("mensagem_protocolo"),
        "ciencia_protocolo": bool(r.get("ciencia")), "tem_protocolo_incerto": bool(r.get("protocolo_incerto")),
        "prazo_correndo": bool(r.get("prazo_correndo") or aberta_na_renuncia), "prazo_aberto": bool(r.get("prazo_aberto")),
        "tem_renuncia_incerta": any(t["estado"] == "incerto" for t in renuncias),
        **(resumo_renuncia(r, res, dados.get("intimacoes") or [], renuncias) if r["sistema"] == "projudi" else {}),
        **(resumo_renuncia_eproc(r) if eh_eproc(r["sistema"]) else {}),
        "capa": exibicao(r["sistema"], dados),
        "bloqueado_por": r.get("bloqueado_por"), "bloqueado_nome": nomes.get(r.get("bloqueado_por")),
        "bloqueado_em": r.get("bloqueado_em"), "visto_em": r.get("visto_em"), "atualizado_em": r.get("atualizado_em"),
        "versao": r.get("versao") or 0,
        "nova_intimacao": bool(r.get("assinatura_gerada") and r.get("assinatura") != r.get("assinatura_gerada")),
        "analise_atual": bool(r.get("assinatura") and r["assinatura"] == r.get("assinatura_gerada")),
        "tem_coleta": bool(r.get("pasta") and (Path(r["pasta"]) / "pacote.md").is_file()),
        "resumo": {"providencia": _texto(res.get("providencia")), "cliente": _texto(res.get("cliente")),
                   "gerar_peca": res.get("gerar_peca"), "depende_do_cliente": res.get("depende_do_cliente"),
                   "tem_mensagem_cliente": bool(_texto(res.get("mensagem_cliente")).strip()),
                   "tem_regra_sugerida": bool(_texto(res.get("regra_sugerida")).strip()),
                   "termo": _texto(prazo.get("termo_final_estimado"))} if res else None,
        "arquivos": _j(r.get("arquivos"), []) or [],
        "tem_orientacao": bool((r.get("orientacao") or "").strip()),
    }


def _texto(valor):
    return valor if isinstance(valor, str) else ""


def _nomes():
    return {u["id"]: u["nome"] for u in db.todos("SELECT id, nome FROM usuarios")}


# O app abriu a intimação (ciência) e o protocolo não terminou: o prazo corre enquanto ela estiver na lista do tribunal.
# O mesmo vale para a renúncia, que `_publico` confere pela chave da intimação.
PRAZO_CORRENDO = ("(p.presente=1 AND (EXISTS(SELECT 1 FROM protocolos_projudi x WHERE x.processo_id=p.id "
                  "AND x.assinatura=p.assinatura AND x.ciencia=1 AND x.recibo IS NULL AND x.estado IN ('falhou','incerto')) "
                  "OR EXISTS(SELECT 1 FROM protocolos_eproc z WHERE z.processo_id=p.id AND z.assinatura=p.assinatura "
                  "AND z.ciencia=1 AND z.recibo IS NULL AND z.estado IN ('falhou','incerto'))))")

# A petição saiu, mas o tribunal ainda tinha a intimação numa leitura completa feita depois dela.
PRAZO_ABERTO = ("(p.presente=1 AND EXISTS(SELECT 1 FROM listas l JOIN ("
                "SELECT processo_id, assinatura, recibo, atualizado_em FROM protocolos_projudi UNION ALL "
                "SELECT processo_id, assinatura, recibo, atualizado_em FROM protocolos_eproc WHERE renuncia=0) f "
                "ON f.atualizado_em<l.atualizado_em WHERE l.sistema=p.sistema AND f.processo_id=p.id "
                "AND f.assinatura=p.assinatura AND f.recibo IS NOT NULL))")

# O protocolo do eproc da intimação atual é uma renúncia ao prazo (e não uma petição).
RENUNCIA_EPROC = ("COALESCE((SELECT e.renuncia FROM protocolos_eproc e WHERE e.processo_id=p.id "
                  "AND e.assinatura=p.assinatura), 0)")


def listar_fila(sistema):
    """A fila reproduz a lista do tribunal: só os processos que estavam nela na última leitura. O que já tem protocolo
    no tribunal sai da lista na hora, sem esperar a próxima leitura: a intimação cumprida (petição protocolada, no
    Projudi ou no eproc) e a intimação com o prazo renunciado (no eproc, pelo mesmo registro do protocolo). A cumprida
    volta se a leitura seguinte ainda a encontrar no tribunal. O histórico continua na página do processo."""
    sql = f"""SELECT p.*, t.estado AS estado_protocolo, t.ciencia, t.recibo, t.mensagem AS mensagem_protocolo,
             {PRAZO_CORRENDO} AS prazo_correndo, {PRAZO_ABERTO} AS prazo_aberto, {RENUNCIA_EPROC} AS renuncia_eproc_atual,
             EXISTS(SELECT 1 FROM resumo_protocolos h WHERE h.processo_id=p.id AND h.estado='incerto') AS protocolo_incerto FROM processos p
             LEFT JOIN resumo_protocolos t ON t.processo_id=p.id AND t.assinatura=p.assinatura
             WHERE sistema=? AND presente=1"""
    nomes = _nomes()
    processos = [r for r in db.todos(sql + " ORDER BY p.id", (sistema,))
                 if not r.get("recibo") or r["prazo_aberto"]]
    renuncias = registros([p["id"] for p in processos]) if sistema == "projudi" else {}
    fila = []
    for r in processos:
        historico = renuncias.get(r["id"], ())
        r = _sem_renunciadas(r, historico)
        if r:
            fila.append(_publico(r, nomes, historico))
    return fila


def _sem_renunciadas(r, historico):
    """O processo sem as intimações com o prazo já renunciado; None se todas foram renunciadas. As intimações e a
    situação de cada renúncia (`renuncia_atos`) saem juntas, porque a tela casa uma com a outra pela posição."""
    renunciadas = {t["chave"] for t in historico if t["estado"] == "cumprido" and t.get("recibo")}
    if not renunciadas:
        return r
    dados = _j(r.get("dados"), {}) or {}
    atos = dados.get("intimacoes") or []
    restantes = [a for a in atos if renuncia.chave(a) not in renunciadas]
    if len(restantes) == len(atos):
        return r
    if not restantes:
        return None
    return {**r, "dados": db.json_texto({**dados, "intimacoes": restantes})}


def detalhe(pid):
    r = db.um(f"""SELECT p.*, t.estado AS estado_protocolo, t.ciencia, t.recibo, t.mensagem AS mensagem_protocolo,
                 {PRAZO_CORRENDO} AS prazo_correndo, {PRAZO_ABERTO} AS prazo_aberto, {RENUNCIA_EPROC} AS renuncia_eproc_atual
                 FROM processos p LEFT JOIN resumo_protocolos t
                 ON t.processo_id=p.id AND t.assinatura=p.assinatura WHERE p.id=?""", (pid,))
    if not r:
        return None
    renuncias = registros([pid])[pid] if r["sistema"] == "projudi" else []
    out = _publico(r, _nomes(), renuncias)
    out["orientacao"] = r.get("orientacao") or ""
    out["resultado"] = {k: v for k, v in (_j(r.get("resultado"), {}) or {}).items()
                        if k not in ("_sessao", "_contexto_sessao")}
    if r["sistema"] == "projudi":
        historico = db.todos("""SELECT t.id, t.assinatura, t.versao, t.tipo, t.urgente, t.estado, t.ciencia, t.recibo,
                                t.mensagem, t.atualizado_em, t.titular, t.usuario_id, u.nome AS usuario
                                FROM protocolos_projudi t LEFT JOIN usuarios u ON u.id=t.usuario_id
                                WHERE t.processo_id=? ORDER BY t.id DESC""", (pid,))
        atual = next((t for t in historico if t["assinatura"] == r["assinatura"]), {})
        out.update(assinatura=r["assinatura"], estado_protocolo=atual.get("estado"), protocolo=atual.get("recibo"),
                   tem_protocolo_incerto=any(t["estado"] == "incerto" for t in historico),
                   protocolos=historico, renuncias=renuncias, certificado=certificado.info(), tipos_documento=protocolo.TIPOS,
                   tipo_sugerido=protocolo.sugerir_tipo(out["resultado"]))
    elif eh_eproc(r["sistema"]):
        historico = historico_eproc(pid)
        out.update(assinatura=r["assinatura"], protocolos=historico,
                   tem_protocolo_incerto=any(t["estado"] == "incerto" for t in historico))
        out.update(resumo_renuncia_eproc({**r, "protocolo_incerto": out["tem_protocolo_incerto"]}))
    out["versoes"] = db.todos("""SELECT v.versao, v.adendo, v.criado_em, v.arquivos, u.nome AS usuario,
                                        v.resultado->>'nome_arquivo' AS nome,
                                        v.resultado->>'providencia' AS providencia,
                                        v.resultado->>'modelo_utilizado' AS modelo,
                                        v.resultado->>'gerar_peca' AS gerar_peca
                                 FROM versoes v LEFT JOIN usuarios u ON u.id = v.usuario_id
                                 WHERE v.processo_id=? ORDER BY v.versao DESC""", (pid,))
    # Aba Petições: o protocolo feito com cada versão (Projudi ou eproc; a renúncia do eproc não é petição).
    protocolados = {}
    for t in db.todos("SELECT versao, recibo, atualizado_em, 'Projudi' AS sistema FROM protocolos_projudi "
                      "WHERE processo_id=? AND estado='cumprido' UNION ALL "
                      "SELECT versao, recibo, atualizado_em, 'eproc' FROM protocolos_eproc "
                      "WHERE processo_id=? AND estado='cumprido' AND renuncia=0 ORDER BY atualizado_em", (pid, pid)):
        protocolados[t["versao"]] = {"recibo": t["recibo"], "em": t["atualizado_em"], "sistema": t["sistema"]}
    for v in out["versoes"]:
        v["arquivos"] = _j(v["arquivos"], [])
        v["providencia"] = str(v.get("providencia") or "")[:400]
        v["sem_peca"] = v.pop("gerar_peca") in (0, False, "false")
        v["protocolo"] = protocolados.get(v["versao"])
    pasta = Path(r["pasta"]) if r.get("pasta") else None
    if pasta and (pasta / "pacote.json").exists():
        pac = _j((pasta / "pacote.json").read_text(encoding="utf-8"), {}) or {}
        out["coleta"] = {"coletado_em": pac.get("coletado_em"), "eventos": len(pac.get("eventos") or []),
                         "origem": pac.get("origem") or "documentos",
                         "paginas": (pac.get("exportacao") or {}).get("paginas"),
                         "documentos": [{"ref": d.get("ref"), "rotulo": d.get("rotulo"), "data": d.get("data"),
                                         "motivo": d.get("motivo"), "sem_texto": d.get("sem_texto"), "ocr": d.get("ocr"),
                                         "integra": d.get("integra", True),
                                         "arquivo": d.get("arquivo") or d.get("txt")}
                                        for d in pac.get("documentos") or []],
                         "avisos": pac.get("avisos") or []}
    return out


def estado_listas():
    out = {}
    for s in SISTEMAS:
        r = db.um("SELECT * FROM listas WHERE sistema=?", (s,)) or {}
        total = db.um("SELECT COUNT(*) AS n FROM processos WHERE sistema=? AND presente=1", (s,))["n"]
        out[s] = {"atualizando": ATUALIZANDO[s], "atualizado_em": r.get("atualizado_em"),
                  "mensagem": r.get("mensagem"), "avisos": _j(r.get("avisos"), []), "total": total,
                  "fila": FILA_COLETA[s].qsize(), "navegador": sistemas.estado(s)}
    return out
