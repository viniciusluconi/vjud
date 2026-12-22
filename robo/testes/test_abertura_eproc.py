"""Leitura das listas e abertura de prazo no protocolo do eproc: lista incompleta, processo fora da lista e abertura parcial."""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
TEMP = TemporaryDirectory()
os.environ["VIAJUD_DADOS"] = TEMP.name
from app import db, eproc, pipeline  # noqa: E402
from app import eproc_portal as portal  # noqa: E402
import telas  # noqa: E402

NUMERO = "0000001-11.2026.8.16.0001"


def ato(dia, situacao):
    return {"evento": "Intimação", "data_envio": f"{dia}/11/2026 10:00:00", "situacao": situacao}


class Nav:
    sistema = "eproc"

    def __init__(self, *leituras):
        self.leituras, self.renovou = list(leituras), 0

    def _rodar(self, nome, args, kwargs):
        assert nome == "listar"
        return self.leituras.pop(0)

    def _renovar(self):
        self.renovou += 1


def lista(atos, incompleta=False):
    return {"processos": [{"numero": NUMERO, "url": "u", "intimacoes": atos}] if atos else [], "incompleta": incompleta,
            "pendentes_url": "p"}


def erro(funcao):
    try:
        funcao()
    except eproc.Erro as e:
        return str(e)
    raise AssertionError("não recusou")


def principal():
    db.iniciar()
    uid = apoio.criar_agente("Equipe")
    antes = [ato(10, "ciencia"), ato(11, "ciencia")]
    ass = pipeline.assinatura(antes, "eproc")
    pid = db.executar("INSERT INTO processos(sistema,numero,dados,assinatura,presente) VALUES('eproc',?,?,?,1)",
                      (NUMERO, db.json_texto({"url": "u", "intimacoes": antes}), ass))[0]
    prot = db.executar("INSERT INTO protocolos_eproc(processo_id,assinatura,versao,usuario_id,evento,prazos,documentos,pasta,"
                       "estado,mensagem,atualizado_em) VALUES(?,?,1,?,'PETIÇÃO','[]','[]','','preparando','',?)", (pid, ass, uid, db.agora()))[0]
    p = pipeline.carregar(pid)
    # Pendentes não lidas: renova a sessão e lê de novo; se continuar assim, o motivo é a lista, e não a intimação.
    nav = Nav(lista(antes[:1], True), lista(antes))
    assert len(eproc._ler(nav, NUMERO, ass)[0]["intimacoes"]) == 2 and nav.renovou == 1
    assert "não mostrou a lista de pendentes" in erro(lambda: eproc._ler(Nav(lista([], True), lista([], True)), NUMERO, ass))
    assert "não está mais nas listas" in erro(lambda: eproc._ler(Nav(lista([])), NUMERO, ass))
    assert "mudaram" in erro(lambda: eproc._ler(Nav(lista(antes[:1])), NUMERO, ass))

    def abrir(nav, url, alvo, etapa, diagnostico, ao_clicar):
        ao_clicar()
        return True
    portal.abrir_prazo = abrir
    def executar(depois):
        return eproc._abrir_pendentes(Nav(lista(antes), lista(depois)), prot, p, ass, lambda *a, **k: None)
    def ciencia():
        return db.um("SELECT ciencia FROM protocolos_eproc WHERE id=?", (prot,))["ciencia"]
    # Nenhum prazo abriu: para, sem dizer que o prazo corre.
    assert "não abriu o prazo" in erro(lambda: executar(antes)) and ciencia() == 0
    # Um abriu e o outro não (DJEN): segue, sabendo qual ficou sem abrir, e registra o que abriu.
    alvo = executar([ato(10, "cumprimento"), ato(11, "ciencia")])
    assert alvo["prazo_nao_aberto"] == ["11/11/2026 10:00:00"] and ciencia() == 1
    assert [a["situacao"] for a in json.loads(pipeline.carregar(pid)["dados"])["intimacoes"]] == ["cumprimento", "ciencia"]
    # O app abriu e o protocolo não terminou: a lista avisa que o prazo corre.
    eproc._falha(prot, "Falhou.")
    r = telas.detalhe(pid)
    assert r["prazo_correndo"] and "está correndo" in r["protocolos"][0]["mensagem"], r["protocolos"]
    print("eproc: lista incompleta, processo fora da lista, abertura parcial e prazo correndo verificados.")


if __name__ == "__main__":
    principal()
