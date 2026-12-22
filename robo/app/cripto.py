"""Criptografia dos segredos guardados no banco (senhas dos sistemas, TOTP, certificado) e das sessões dos tribunais.

É a mesma do libredesk (internal/crypto): AES-256-GCM, com a `app.encryption_key` da instalação, prefixo "enc:" e, em
base64, o nonce de 12 bytes seguido do texto cifrado. O que um grava o outro lê.
"""
import base64
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from . import db

PREFIXO = "enc:"
_NONCE = 12


def _aes():
    chave = (os.environ.get("VIAJUD_CHAVE") or "").encode("utf-8")
    if len(chave) != 32:
        raise RuntimeError("Defina VIAJUD_CHAVE com os 32 caracteres de app.encryption_key do libredesk.")
    return AESGCM(chave)


def conferir():
    """Na partida: sem a chave certa, o robô não abriria nenhuma credencial."""
    _aes()


def cifrar(texto):
    if not texto:
        return ""
    nonce = os.urandom(_NONCE)
    return PREFIXO + base64.b64encode(nonce + _aes().encrypt(nonce, texto.encode("utf-8"), None)).decode("ascii")


def decifrar(texto):
    """O texto guardado, ou "" se não abrir. Sem o prefixo não é um segredo gravado pelo app: também devolve ""."""
    if not texto or not texto.startswith(PREFIXO):
        return ""
    aes = _aes()
    try:
        dados = base64.b64decode(texto[len(PREFIXO):], validate=True)
        return aes.decrypt(dados[:_NONCE], dados[_NONCE:], None).decode("utf-8")
    except (InvalidTag, ValueError):
        return ""


def segredo_gravar(chave, valor):
    db.cfg_gravar(chave, cifrar(valor))


def segredo_ler(chave):
    return decifrar(db.cfg_ler(chave, ""))


def segredo_definido(chave):
    return bool(db.cfg_ler(chave, ""))
