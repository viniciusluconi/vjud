"""Número do processo: dígitos, máscara do CNJ e o processo já cadastrado. A busca da tela é do app em Go."""
import re

from . import db

_DIGITOS = re.compile(r"\D+")


def digitos(texto):
    return _DIGITOS.sub("", str(texto or ""))


def achar_processo(ref):
    """Processo pelo id do Viajud ou pelo número (com ou sem máscara). None se não houver."""
    texto = str(ref or "").strip()
    if not texto:
        return None
    if texto.isdigit() and len(texto) < 10:
        r = db.um("SELECT * FROM processos WHERE id=?", (int(texto),))
        if r:
            return r
    alvo = digitos(texto)
    if len(alvo) >= 7:
        candidatos = [r for r in db.todos("SELECT * FROM processos") if digitos(r["numero"]) == alvo]
        if len(candidatos) == 1:
            return candidatos[0]
        if candidatos:                       # o mesmo número em dois sistemas (origem e 2º grau): o da lista primeiro
            return sorted(candidatos, key=lambda r: (not r.get("presente"), r["id"]))[0]
    return None


def mascara_cnj(numero):
    d = digitos(numero)
    return f"{d[:7]}-{d[7:9]}.{d[9:13]}.{d[13]}.{d[14:16]}.{d[16:]}" if len(d) == 20 else str(numero or "").strip()
