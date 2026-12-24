"""Preparo dos autos coletados: documentos (PDF e texto), pacote.json e pacote.md. A análise pela IA é do app em Go."""
import base64
import io
import json
import re
import shutil
from pathlib import Path

from . import db, exportacao, horario, ocr
from .config import NOME_SISTEMA, eh_eproc
from .gerador import limpar_nome


def slug_processo(sistema, numero):
    return f"{sistema}_{re.sub(r'[^0-9A-Za-z]+', '_', numero or 'sem_numero').strip('_')}"


def ler_pdf(dados):
    """Texto (página a página) e número de páginas de um PDF."""
    try:
        from pypdf import PdfReader
        paginas = PdfReader(io.BytesIO(dados)).pages
        partes = []
        for pagina in paginas:
            try:
                t = pagina.extract_text() or ""
            except Exception:
                t = ""
            if t.strip():
                partes.append(t.strip())
        return "\n\n".join(partes), len(paginas)
    except Exception:
        return "", 0


# ----------------------------------------------------------------------- pacote
def salvar_pacote(pac, pasta: Path, progresso=None, cancelado=None):
    """Grava documentos (PDF + texto), pacote.json e pacote.md. Devolve o pacote sem os binários.

    `progresso` também serve de ponto de parada: quem chama pode interromper (cancelamento) levantando uma exceção."""
    if pasta.exists():
        # Primeiro o pacote: se algo falhar no meio, não fica um pacote antigo apontando para documentos novos.
        for nome in ("pacote.json", "pacote.md"):
            (pasta / nome).unlink(missing_ok=True)
        shutil.rmtree(pasta / "documentos", ignore_errors=True)
    (pasta / "documentos").mkdir(parents=True, exist_ok=True)
    docs, textos = [], {}
    for i, d in enumerate(pac.get("documentos") or [], 1):
        base_nome = limpar_nome(f"{i:02d} {d.get('ref', '')} {d.get('rotulo', '')}", 90)
        arquivo = None
        paginas = d.get("paginas") or 0
        bruto = d.get("pdf") or (base64.b64decode(d["b64"]) if d.get("b64") else None)
        if bruto:
            arquivo = f"{base_nome}.pdf"
            (pasta / "documentos" / arquivo).write_bytes(bruto)
            if d.get("origem") == "exportação":        # texto já separado e sem os carimbos de cada página
                texto, sem_texto = d.get("texto") or "", bool(d.get("sem_texto"))
            else:
                bruto_texto, paginas = ler_pdf(bruto)
                # O carimbo do tribunal em cada página não é conteúdo: um escaneado só com ele fica "sem texto".
                sem_texto = exportacao.sem_texto(bruto_texto, paginas)
                texto, carimbos = exportacao.limpar_texto(bruto_texto)
                if carimbos:
                    texto = (texto + "\n\n" + "\n".join(f"[{c}]" for c in carimbos[:3])).strip()
        else:
            texto = d.get("texto") or ""
            if "\x00" in texto[:4096]:                      # vídeo, foto ou outro arquivo que o tribunal entregou no lugar do texto
                texto = ""
            sem_texto = not texto.strip()
        (pasta / "documentos" / f"{base_nome}.txt").write_text(texto, encoding="utf-8")
        meta = {k: v for k, v in d.items() if k not in ("b64", "texto", "pdf")}
        meta.update({"arquivo": arquivo, "txt": f"{base_nome}.txt", "caracteres": len(texto),
                     "sem_texto": sem_texto, "paginas": paginas})
        docs.append(meta)
        textos[i] = texto
    if db.cfg_ler("ocr_ativo", "1") == "1":
        # Páginas escaneadas (só o carimbo do tribunal como texto) passam pelo OCR antes da seleção.
        lidos, avisos_ocr = ocr.aplicar([(m, textos[i]) for i, m in enumerate(docs, 1)], pasta / "documentos",
                                        db.cfg_int("ocr_max_paginas", 300, 0, 2000), progresso, cancelado)
        textos.update(enumerate(lidos, 1))
        if avisos_ocr:
            pac["avisos"] = list(pac.get("avisos") or []) + avisos_ocr
    if progresso:
        progresso("Separando os documentos mais relevantes para a análise…")
    if pac.get("origem") == "exportacao":
        # Autos inteiros no servidor: vão na íntegra os documentos prioritários; os demais ficam em arquivo.
        com_texto = [{**m, "texto": textos[i]} for i, m in enumerate(docs, 1)]
        integra = exportacao.selecionar(com_texto, pac.get("eventos") or [],
                                        max_docs=db.cfg_int("max_docs", 20, 5, 40),
                                        max_chars=db.cfg_int("max_chars_pacote", 200000, 20000, 400000),
                                        max_chars_doc=db.cfg_int("max_chars_documento", 40000, 10, 400000))
        for m in docs:
            m["integra"] = m.get("id") in integra
            m["motivo"] = integra.get(m.get("id")) or m.get("motivo") or "texto em arquivo"
    else:
        for m in docs:
            m["integra"] = True
    salvo = {k: v for k, v in pac.items() if k != "documentos"}
    if salvo.get("coletado_em"):
        salvo["coletado_em"] = horario.iso_local(salvo["coletado_em"])
    salvo["documentos"] = docs
    (pasta / "pacote.json").write_text(json.dumps(salvo, ensure_ascii=False, indent=1), encoding="utf-8")
    (pasta / "pacote.md").write_text(montar_pacote_md(salvo, pasta), encoding="utf-8")
    return salvo


def montar_pacote_md(pac, pasta):
    sistema = pac.get("sistema", "")
    ref = "mov. 203.1" if sistema == "projudi" else "evento 13 / evento 8, DESPADEC1"
    limite = db.cfg_int("max_chars_documento", 40000, 10, 400000)
    L = [f"# Pacote do processo {pac.get('numero', '')}", ""]
    L.append(f"- Sistema: {NOME_SISTEMA.get(sistema, sistema)}")
    L.append(f"- Coletado em: {horario.formatar(pac.get('coletado_em'))} (navegador do servidor, sem IA)")
    L.append(f"- Forma de citar os autos: {ref}")
    todos = pac.get("documentos") or []
    integra = [d for d in todos if d.get("integra", True)]
    if pac.get("origem") == "exportacao":
        exp = pac.get("exportacao") or {}
        funcao = "Exportar Processo › Tudo" if sistema == "projudi" else "Download Completo"
        L.append(f"- Coleta: exportação completa pelo próprio sistema ({funcao}), {exp.get('paginas', '?')} páginas. "
                 f"Os {len(todos)} documentos dos autos estão em documentos/ (PDF original e texto). "
                 f"{len(integra)} vão na íntegra abaixo; os demais estão listados com o arquivo de texto.")
    L.append("")
    L.append("## Intimações pendentes nesta lista")
    intimacoes = pac.get("intimacoes") or []
    if sistema == "projudi":
        L.append("Origem: Projudi › Mesa do Advogado › Intimações. Situação de cada uma:")
        L.append("- aguardando ciência: a intimação NÃO foi aberta (a ciência ocorre na consulta ou, sem consulta, no "
                 "'último dia' indicado, 10 dias corridos após o envio);")
        L.append("- aguardando cumprimento: a intimação JÁ FOI ABERTA (ciência confirmada) e o prazo está correndo, do "
                 "'início prazo' ao 'final prazo' indicados.")
    elif eh_eproc(sistema):
        L.append("Origem: eproc › Painel do Advogado › Citações/Intimações. Situação de cada uma:")
        L.append("- pendente de citação/intimação: a intimação NÃO foi aberta (a ciência ocorre na consulta ou, sem "
                 "consulta, 10 dias corridos após a disponibilização);")
        L.append("- prazo em aberto: a intimação JÁ FOI ABERTA e o prazo está correndo, do início ao final indicados. "
                 "Sem situação indicada, a intimação veio da lista de prazo em aberto.")
    if not intimacoes:
        L.append("- (sem dados da lista de intimações)")
    rotulos = ({"ciencia": "pendente de citação/intimação", "cumprimento": "prazo em aberto (já aberta, prazo correndo)"}
               if eh_eproc(sistema) else
               {"ciencia": "aguardando ciência", "cumprimento": "aguardando cumprimento (já aberta, prazo correndo)"})
    for it in intimacoes:
        campos = {**({"situacao": rotulos.get(it["situacao"], it["situacao"])} if it.get("situacao") else {}),
                  **{k: v for k, v in it.items() if k != "situacao"}}
        L.append("- " + " | ".join(f"{k.replace('_', ' ')}: {v}" for k, v in campos.items() if v))
    L += ["", "## Capa e dados do processo", "```text", (pac.get("cabecalho") or "(não coletada)").strip(), "```", ""]
    L.append("## Índice completo de movimentos/eventos (do mais recente ao mais antigo)")
    for e in sorted(pac.get("eventos") or [], key=lambda x: -(x.get("seq") or 0)):
        docs = e.get("documentos") or []
        sufixo = f"  [documentos: {'; '.join(docs)}]" if docs else ""
        L.append(f"- {e.get('seq')} | {e.get('data', '')} | {e.get('descricao', '')}{sufixo}")
    L += ["", "## Documentos coletados (íntegra)"]
    if pac.get("origem") == "exportacao":       # do mais recente ao mais antigo, como o índice
        integra = sorted(integra, key=lambda d: -(d.get("evento") or 0))
    for d in integra:
        L.append(f"### {d.get('ref', '')} · {d.get('rotulo', '')} · {d.get('data', '')}")
        info = [f"motivo da seleção: {d.get('motivo', '')}"]
        if d.get("tipo") and d.get("tipo") != d.get("rotulo"):
            info.insert(0, f"tipo: {d['tipo']}")
        if d.get("ocr"):
            info.append("texto de página escaneada obtido por OCR")
        if d.get("arquivo"):
            info.append(f"PDF original: documentos/{d['arquivo']}")
        L += ["_" + " | ".join(info) + "_", ""]
        txt_path = pasta / "documentos" / d["txt"]
        texto = txt_path.read_text(encoding="utf-8") if txt_path.exists() else ""
        if d.get("sem_texto"):
            if texto.strip():
                L.append(texto.strip())
            if d.get("arquivo"):
                L.append("[Extração de texto insuficiente. Consulte o PDF indicado se precisar desse conteúdo.]")
            elif not texto.strip():
                L.append("[Conteúdo indisponível na coleta. Use os elementos identificados nos demais autos.]")
        elif len(texto) > limite:
            L += [texto[:limite], f"\n[Texto truncado em {limite} caracteres; íntegra em documentos/{d['txt']}]"]
        else:
            L.append(texto)
        L.append("")
    demais = [d for d in todos if not d.get("integra", True)]
    if demais:
        L += ["## Demais documentos dos autos (íntegra em arquivo)",
              "Texto em documentos/<arquivo>.txt e original em .pdf, na mesma pasta do pacote. Consulte quando o "
              "documento for necessário para decidir ou fundamentar o pedido."]
        for d in sorted(demais, key=lambda d: -(d.get("evento") or 0)):
            partes = [d.get("ref"), d.get("rotulo"), d.get("data"),
                      f"tipo: {d['tipo']}" if d.get("tipo") and d.get("tipo") != d.get("rotulo") else "",
                      f"{d['paginas']} pág." if d.get("paginas") else "",
                      "só imagem" if d.get("sem_texto") else ("texto por OCR" if d.get("ocr") else ""),
                      f"documentos/{d['txt']}"]
            L.append("- " + " · ".join(str(x) for x in partes if x))
        L.append("")
    nao = pac.get("nao_coletados") or []
    if nao:
        L += ["## Documentos existentes nos autos e não coletados"] + [f"- {x}" for x in nao] + [""]
    avisos = pac.get("avisos") or []
    if avisos:
        L += ["## Avisos da coleta"] + [f"- {x}" for x in avisos]
    return "\n".join(L) + "\n"
