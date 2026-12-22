"""Base dos testes: um banco Postgres descartável (schema.sql do libredesk), pasta de dados temporária, os cabeçalhos do app
e o navegador sem rede. Importe antes de `app`: as variáveis de ambiente são lidas na importação.

O Postgres vem de VIAJUD_TESTE_DSN (um usuário que possa criar bancos). Cada processo de teste tem o próprio banco, apagado
no fim. Nenhum tribunal de verdade é chamado: o Chromium só alcança os endereços que o teste simula.
"""
import atexit
import functools
import os
import secrets
import shutil
import struct
import sys
import tempfile
from pathlib import Path

import httpx
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

RAIZ = Path(__file__).resolve().parent.parent
if str(RAIZ) not in sys.path:
    sys.path.insert(0, str(RAIZ))
DSN = os.environ.get("VIAJUD_TESTE_DSN") or "postgres://libredesk:libredesk@127.0.0.1:5433/libredesk"
BANCO = f"viajud_teste_{os.getpid()}_{secrets.token_hex(4)}"
TOKEN = "token-dos-testes"
_TEMP = tempfile.mkdtemp(prefix="viajud-teste-")


def _criar_banco():
    with psycopg.connect(DSN, autocommit=True) as con:
        con.execute(sql.SQL("CREATE DATABASE {} TEMPLATE template0").format(sql.Identifier(BANCO)))
    dsn = make_conninfo(DSN, dbname=BANCO)
    with psycopg.connect(dsn, autocommit=True) as con:
        con.execute((RAIZ.parent / "schema.sql").read_text(encoding="utf-8"))
    return dsn


def _apagar():
    from app import db
    db.fechar()
    with psycopg.connect(DSN, autocommit=True) as con:
        con.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(BANCO)))
    shutil.rmtree(_TEMP, ignore_errors=True)


os.environ.update(VIAJUD_DB_DSN=_criar_banco(), VIAJUD_TOKEN=TOKEN, VIAJUD_CHAVE="chave-de-teste-com-32-caracteres",
                  VIAJUD_DADOS=os.path.join(_TEMP, "dados"))
atexit.register(_apagar)


# ----------------------------------------------------------------- navegador
def _navegador_dos_testes():
    """Sem rede: um endereço que escape da simulação morre num proxy que não existe. Usa o Chromium da máquina
    (VIAJUD_CHROMIUM) quando ele não é o da versão do Playwright instalada."""
    from playwright.sync_api import BrowserType, sync_playwright
    with sync_playwright() as pw:
        instalado = Path(pw.chromium.executable_path).exists()
    if not instalado and not os.environ.get("VIAJUD_CHROMIUM") and Path("/opt/pw-browsers/chromium").exists():
        os.environ["VIAJUD_CHROMIUM"] = "/opt/pw-browsers/chromium"

    def fechado(original):
        @functools.wraps(original)
        def abrir(self, *args, **opcoes):
            opcoes["executable_path"] = opcoes.get("executable_path") or os.environ.get("VIAJUD_CHROMIUM") or None
            if not opcoes.get("proxy"):
                # Os servidores falsos dos testes rodam nesta máquina; o resto da internet não existe.
                opcoes["proxy"] = {"server": "http://127.0.0.1:9", "bypass": "127.0.0.1,localhost"}
            return original(self, *args, **opcoes)
        return abrir
    for metodo in ("launch", "launch_persistent_context"):
        setattr(BrowserType, metodo, fechado(getattr(BrowserType, metodo)))


_navegador_dos_testes()


# ---------------------------------------------------------------- assinador
def assinador_simulado():
    """Sem o assinador oficial do TJPR (baixado na instalação), um .p7s de verdade feito aqui com o mesmo certificado: o
    caminho do protocolo é testado do mesmo jeito. Devolve True se foi preciso simular."""
    from app import certificado
    if (certificado.ASSINADOR / "assinadorDesktop-full.jar").is_file() and shutil.which("java"):
        return False
    pasta = Path(_TEMP) / "assinador-tjpr"
    pasta.mkdir(exist_ok=True)
    for nome in ("assinadorDesktop-full.jar", "AssinarProjudi.class"):
        (pasta / nome).touch()
    certificado.ASSINADOR = pasta
    certificado.shutil = _Atalho(shutil, which=lambda nome: f"/usr/bin/{nome}")
    certificado.subprocess = _Atalho(certificado.subprocess, run=_assinar)
    return True


class _Atalho:
    """O módulo original com um nome trocado."""

    def __init__(self, modulo, **trocas):
        self._modulo = modulo
        self.__dict__.update(trocas)

    def __getattr__(self, nome):
        return getattr(self._modulo, nome)


def _assinar(comando, input, **_opcoes):  # noqa: A002 - mesmo nome de subprocess.run
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.serialization import pkcs7, pkcs12
    n = struct.unpack(">I", input[:4])[0]
    chave, cert, _ = pkcs12.load_key_and_certificates(input[4 + n:], input[4:4 + n])
    pares = comando[comando.index("AssinarProjudi") + 1:]
    for pdf, destino in zip(pares[::2], pares[1::2]):
        assinado = (pkcs7.PKCS7SignatureBuilder().set_data(Path(pdf).read_bytes()).add_signer(cert, chave, hashes.SHA256())
                    .sign(serialization.Encoding.DER, [pkcs7.PKCS7Options.Binary]))
        Path(destino).write_bytes(assinado)


# ------------------------------------------------------------------- cliente
def criar_agente(nome, email=None):
    """Um agente do libredesk. Devolve o id."""
    with psycopg.connect(os.environ["VIAJUD_DB_DSN"], autocommit=True) as con:
        return con.execute("INSERT INTO users(type, email, first_name) VALUES('agent', %s, %s) RETURNING id",
                           (email or f"{secrets.token_hex(4)}@teste.invalid", nome)).fetchone()[0]


def _cliente():
    from fastapi.testclient import TestClient

    class Cliente(TestClient):
        """O app em Go para os testes: manda o token e quem pediu. Sem usuário é um estranho, que não conhece o token.

        As leituras que hoje são do app (detalhe, lista, documentos) respondem por telas.py; o resto vai para o robô."""

        def __init__(self, app, usuario=None, admin=False, **opcoes):
            super().__init__(app, **opcoes)
            self.usuario, self.admin = usuario, admin

        def cabecalhos(self):
            if self.usuario is None:
                return {}
            return {"X-Robo-Token": TOKEN, "X-Usuario-Id": str(self.usuario), "X-Usuario-Admin": str(int(self.admin))}

        def request(self, method, url, **opcoes):
            opcoes["headers"] = {**self.cabecalhos(), **(opcoes.get("headers") or {})}
            if self.usuario is not None and method == "GET":
                resposta = _do_app(self, str(url))
                if resposta is not None:
                    return resposta
            return super().request(method, url, **opcoes)

    return Cliente


def cliente(nome="Equipe", admin=False):
    """Um cliente com um agente novo."""
    from app import main
    return _cliente()(main.app, criar_agente(nome), admin)


def estranho():
    from app import main
    return _cliente()(main.app)


def _do_app(c, url):
    import telas
    from app import horario, pipeline
    from app.config import SAIDA, SISTEMAS, origens_da_mesa
    caminho, _, consulta = url.partition("?")
    partes = caminho.strip("/").split("/")
    json = lambda dados: httpx.Response(200, json=horario.horarios_da_resposta(dados))  # noqa: E731
    if partes[:2] == ["api", "processos"] and len(partes) == 3 and partes[2].isdigit():
        d = telas.detalhe(int(partes[2]))
        return json(d) if d else httpx.Response(404)
    if partes == ["api", "fila"]:
        sistema = consulta.removeprefix("sistema=")
        assert sistema in SISTEMAS, sistema
        return json({"itens": [i for s in origens_da_mesa(sistema) for i in telas.listar_fila(s)], "listas": telas.estado_listas()})
    if partes == ["api", "config"]:
        return c.get("/api/robo/config")
    if partes[:2] == ["api", "arquivos"]:
        return httpx.Response(200, content=(SAIDA / httpx.URL(caminho).path.removeprefix("/api/arquivos/")).read_bytes())
    if partes[:2] == ["api", "processos"] and partes[3:4] == ["documentos"]:
        alvo = Path(pipeline.carregar(int(partes[2]))["pasta"]) / "documentos" / httpx.URL(caminho).path.rsplit("/", 1)[1]
        return httpx.Response(200, content=alvo.read_bytes()) if alvo.is_file() else httpx.Response(404)
    return None


def node():
    """O Node da máquina ou o que vem com o Playwright: alguns testes rodam trechos dos coletores fora do navegador."""
    from playwright._impl._driver import compute_driver_executable
    return shutil.which("node") or compute_driver_executable()[0]


def coletar(c, pid, modo="coletar", pedido=None):
    """O que o app faz com uma coleta: chama o robô e grava a situação e os arquivos que ele devolve. Devolve o detalhe."""
    from app import db
    db.executar("UPDATE processos SET status='coletando' WHERE id=?", (pid,))
    r = c.post(f"/api/robo/processos/{pid}/coletar", json={"modo": modo, "pedido": pedido or secrets.token_hex(8)})
    d = r.json()
    if r.is_success and d["ok"]:
        db.executar("UPDATE processos SET status=?, arquivos=? WHERE id=?",
                    ("coletado" if modo == "coletar" else "na_fila", db.json_texto(d["arquivos"]), pid))
    else:
        db.executar("UPDATE processos SET status=?, mensagem=? WHERE id=?",
                    ("cancelado" if d.get("cancelado") else "erro", d.get("detail") or "Cancelado.", pid))
    return c.get(f"/api/processos/{pid}").json()


def cadastrar_acessos():
    """Usuário e senha em todos os tribunais."""
    from app import cripto
    from app.config import SISTEMAS
    for sistema in SISTEMAS:
        cripto.segredo_gravar(f"{sistema}_usuario", "teste")
        cripto.segredo_gravar(f"{sistema}_senha", "teste")
