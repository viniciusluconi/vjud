"""Consulta de uma evidência dos autos de origem de um recurso, em leitura estrita.

O robô lê no Projudi o número e o índice dos autos de origem e baixa um documento. Quem escolhe o documento é o app em Go.
"""
import base64
import re

from . import analise, db, gerador, sistemas
from .config import SAIDA

CNJ = re.compile(r"[0-9]{7}-[0-9]{2}\.[0-9]{4}\.[0-9]\.[0-9]{2}\.[0-9]{4}")
MOV = re.compile(r"[0-9]{1,10}\.[1-9][0-9]{0,6}")


def _origem(processo):
    """O recurso do Projudi pelo qual se chega aos autos de origem; None para os demais processos."""
    if not processo or processo.get("sistema") != "projudi":
        return None
    dados = db.json_carregar(processo.get("dados"), {}) or {}
    if not any(a.get("origem_ato") == "recurso" for a in (dados.get("intimacoes") or [])):
        return None   # piloto: vínculo explícito recurso → autos de origem
    return {"numero": processo["numero"], "url": dados.get("url") or ""}


def indice(processo):
    """Número e índice de documentos dos autos de origem, ou o aviso do que não foi possível ler."""
    origem = _origem(processo)
    if not origem:
        return {"numero": "", "indice": [], "aviso": ""}
    try:
        p = sistemas.navegador("projudi").executar("relacionado", origem, timeout=120)
    except Exception:
        return {"numero": "", "indice": [], "aviso": "Não foi possível verificar os autos de origem no Projudi em modo somente leitura."}
    if p.get("aviso"):
        return {"numero": "", "indice": [], "aviso": p["aviso"]}
    numero = p.get("numero") or ""
    if not CNJ.fullmatch(numero) or numero == origem["numero"]:
        return {"numero": "", "indice": [],
                "aviso": "O Viajud não confirmou o número dos autos de origem. Nenhum documento adicional foi consultado."}
    possiveis = [d for d in p.get("indice") or [] if isinstance(d, dict) and MOV.fullmatch(str(d.get("id", "")))]
    if not p.get("indice"):
        return {"numero": numero, "indice": [],
                "aviso": f"Autos de origem {numero}: o índice de documentos não ficou disponível para leitura."}
    return {"numero": numero, "indice": possiveis, "aviso": ""}


def documento(processo, numero, mov):
    """Baixa um documento do índice e o guarda com os arquivos do dia. Devolve o texto e, quando não há o que ler, o aviso."""
    vazio = {"texto": "", "paginas": 0, "sem_texto": True, "arquivo": None}
    origem = _origem(processo)
    if not origem or not CNJ.fullmatch(str(numero)) or numero == origem["numero"] or not MOV.fullmatch(str(mov)):
        return {**vazio, "aviso": "Documento dos autos de origem não identificado."}
    ref = f"Processo de origem {numero} · mov. {mov}"
    try:
        r = sistemas.navegador("projudi").executar("relacionado", origem, {"numero": numero, "id": mov}, timeout=120)
        if r.get("numero") != numero or (r.get("doc") or {}).get("id") != mov:
            return {**vazio, "aviso": f"{ref}: não obtido em modo somente leitura. {r.get('aviso', '')}".strip()}
        ref += f" · {str(r['doc'].get('rotulo') or 'documento')[:120]}"
        b64 = (r.get("arquivo") or {}).get("b64") or ""
        if not isinstance(b64, str) or not b64 or len(b64) > 16_000_000:
            raise ValueError()
        pdf = base64.b64decode(b64, validate=True)
        if not pdf.startswith(b"%PDF-"):
            raise ValueError()
        texto, paginas = analise.ler_pdf(pdf)
        if not paginas:
            raise ValueError()
        limpo, _ = analise.exportacao.limpar_texto(texto)
    except Exception:
        return {**vazio, "aviso": f"{ref}: o PDF do tribunal não pôde ser validado. Confira esse movimento no Projudi."}
    destino = gerador.pasta_do_dia("Documentos relacionados")
    nome = gerador.limpar_nome(f"{processo['numero']} v{(processo.get('versao') or 0) + 1} - origem {numero} mov {mov}")
    alvo = destino / (gerador.nome_unico(destino, nome, [".pdf"]) + ".pdf")
    alvo.write_bytes(pdf)
    saida = {"texto": limpo, "paginas": paginas, "sem_texto": False, "aviso": "",
             "arquivo": {"tipo": "documento_relacionado_pdf", "rotulo": "Documento dos autos de origem", "nome": alvo.name,
                         "caminho": alvo.relative_to(SAIDA).as_posix()}}
    if not limpo.strip() or analise.exportacao.sem_texto(limpo, paginas):
        saida.update(texto="", sem_texto=True,
                     aviso=f"{ref}: PDF coletado, mas sem texto utilizável; confira o teor no arquivo antes de se apoiar nele.")
    return saida
