"""Correções da revisão de 22/11/2026: cancelamento sem processar duas vezes, prazo correndo, lista incompleta,
resposta malformada da IA, conferência pelo número, configurações inválidas, documentos do Projudi e fila do navegador.

bash testes/rodar.sh test_revisao
"""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import json
import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
DADOS = TemporaryDirectory()
os.environ["VIAJUD_DADOS"] = DADOS.name

import telas  # noqa: E402
from app import analise, db, pipeline, sistemas  # noqa: E402
from app.config import TRABALHO  # noqa: E402
from app.projudi_protocolo import numero_conferido  # noqa: E402

NUM = "0001111-22.2026.8.16.0001"


class NavegadorFalso:
    """Demora na coleta até ser liberado, como o tribunal."""

    def __init__(self):
        self.chamadas, self.entrou, self.liberar = [], threading.Event(), threading.Event()

    def executar(self, comando, processo, opcoes, **_):
        self.chamadas.append(processo["numero"])
        self.entrou.set()
        assert self.liberar.wait(20)
        return {"documentos": [], "eventos": [], "intimacoes": processo["intimacoes"]}


def testar_cancelamento(c):
    """O cancelamento vale para o pedido, não para o processo. O robô não mexe na situação: só devolve o que aconteceu."""
    db.cfg_gravar("coleta_modo", "documentos")
    pipeline.gravar_lista("projudi", [{"numero": NUM, "intimacoes": [{"evento": "Despacho"}]}], [], "ok")
    pid = telas.listar_fila("projudi")[0]["id"]
    url = f"/api/robo/processos/{pid}"
    db.executar("UPDATE processos SET status='na_fila' WHERE id=?", (pid,))
    falso = NavegadorFalso()
    original, sistemas.navegador = sistemas.navegador, lambda s: falso
    cancelado = {"ok": False, "cancelado": True}
    try:
        with ThreadPoolExecutor(8) as fora:
            def pedir(n):
                return fora.submit(lambda: c.post(url + "/coletar", json={"modo": "gerar", "pedido": n}).json())
            # Um em andamento e outro na fila. Cancelado o da fila, ele nem começa; o que está no tribunal continua.
            a = pedir(1)
            assert falso.entrou.wait(20)
            b = pedir(2)
            while pipeline.JOBS.get(pid) != "2":
                time.sleep(0.01)
            assert c.post(url + "/cancelar", json={"pedido": 2}).json()["em_andamento"]
            falso.liberar.set()
            # O pedido 2 substituiu o 1: nenhum dos dois grava pacote.
            assert a.result(30) == cancelado and b.result(30) == cancelado
            assert len(falso.chamadas) == 1 and not pipeline.carregar(pid)["pasta"]
            assert pipeline.carregar(pid)["status"] == "na_fila" and not pipeline.JOBS and not pipeline.CANCELAR
            # Pedido de novo: vale. Cancelar um pedido velho não o derruba.
            c.post(url + "/cancelar", json={"pedido": 1})
            d = pedir(3).result(30)
            assert d == {"ok": True, "documentos": 0, "arquivos": [], "assinatura": pipeline.carregar(pid)["assinatura"]}, d
            assert c.get(url + "/assinatura").json() == {"assinatura": d["assinatura"]}
            assert pipeline.carregar(pid)["status"] == "na_fila"
            # O cancelamento que chega antes da própria coleta também vale.
            c.post(url + "/cancelar", json={"pedido": "4"})
            assert pedir(4).result(30) == cancelado and len(falso.chamadas) == 2
            # No meio da separação dos documentos (OCR, página a página): para no próximo aviso de andamento.
            salvar, leituras = pipeline.analise.salvar_pacote, []

            def ocr(pacote, pasta, progresso, cancelado):
                progresso("Lendo a página 1…")
                pipeline.cancelar(pid, 5)
                assert cancelado()
                leituras.append(1)
                progresso("Lendo a página 2…")
                leituras.append(2)
            pipeline.analise.salvar_pacote = ocr
            try:
                assert pedir(5).result(30) == cancelado and leituras == [1]
            finally:
                pipeline.analise.salvar_pacote = salvar
            # Erro do tribunal: a mensagem vai para a pessoa, sem detalhe técnico.
            for erro, codigo, trecho in ((sistemas.ErroSistema("O login do Projudi foi recusado."), 400, "recusado"),
                                         (TimeoutError(), 504, "demorou demais"), (KeyError("x"), 500, "Falha inesperada")):
                def falhar(*_args, **_opcoes):
                    raise erro
                falso.executar = falhar
                r = c.post(url + "/coletar", json={"modo": "gerar", "pedido": 6})
                assert r.status_code == codigo and trecho in r.json()["detail"], (r.status_code, r.text)
            db.executar("UPDATE processos SET status='protocolando' WHERE id=?", (pid,))
            assert c.post(url + "/coletar", json={"modo": "gerar", "pedido": 7}).status_code == 409
            assert c.post(url + "/coletar", json={"modo": "analisar", "pedido": 7}).status_code == 422
            assert c.post("/api/robo/processos/999/coletar", json={"modo": "gerar", "pedido": 7}).status_code == 404
    finally:
        sistemas.navegador = original
    return pid


def testar_listas_e_prazo(pid, usuario_id):
    outro = "0002222-33.2026.8.16.0001"
    pipeline.gravar_lista("projudi", [{"numero": NUM, "intimacoes": [{"evento": "Despacho"}]},
                                      {"numero": outro, "intimacoes": [{"evento": "Decisão"}]}], [], "ok")
    # Leitura incompleta: quem não apareceu continua na lista.
    pipeline.gravar_lista("projudi", [{"numero": outro, "intimacoes": [{"evento": "Decisão"}]}], ["lidas 1 de 2"], "1",
                          marcar_ausentes=False)
    assert pipeline.carregar(pid)["presente"] == 1
    pipeline.gravar_lista("projudi", [{"numero": outro, "intimacoes": [{"evento": "Decisão"}]}], [], "1")
    assert pipeline.carregar(pid)["presente"] == 0
    db.executar("UPDATE processos SET bloqueado_por=NULL, status='concluido' WHERE id=?", (pid,))   # livre e fora da Mesa
    assert NUM not in {i["numero"] for i in telas.listar_fila("projudi")}
    # Intimação aberta pelo app e protocolo que falhou depois: o prazo corre. A fila reproduz o tribunal (no Projudi, o
    # processo aparece em Aguardando cumprimento); fora da lista do tribunal, a intimação já foi cumprida e não há aviso.
    r = pipeline.carregar(pid)
    db.executar("INSERT INTO protocolos_projudi(processo_id, assinatura, versao, usuario_id, titular, digital, tipo, estado, "
                "ciencia, mensagem, atualizado_em) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                (pid, r["assinatura"], 1, usuario_id, "T", "d", "manifestacao", "falhou", 1, "Falhou.", db.agora()))
    assert NUM not in {i["numero"] for i in telas.listar_fila("projudi")}
    assert not telas.detalhe(pid)["prazo_correndo"]
    assert telas.estado_listas()["projudi"]["total"] == 1
    pipeline.gravar_lista("projudi", [{"numero": NUM, "intimacoes": [{"evento": "Despacho", "situacao": "cumprimento"}]},
                                      {"numero": outro, "intimacoes": [{"evento": "Decisão"}]}], [], "ok")
    item = next(i for i in telas.listar_fila("projudi") if i["id"] == pid)
    assert item["prazo_correndo"] and telas.estado_listas()["projudi"]["total"] == 2


def testar_resultado_malformado(pid):
    res = {"providencia": ["Pedir RENAJUD"], "regra_sugerida": ["a", "b"], "riscos": "Um risco", "prazo": "amanhã",
           "calculo": "não se aplica", "mensagem_cliente": None, "gerar_peca": False}
    normal = pipeline.normalizar_resultado(dict(res))
    assert normal["providencia"] == "Pedir RENAJUD" and normal["regra_sugerida"] == "a; b"
    assert normal["riscos"] == ["Um risco"] and normal["prazo"] == {} and normal["calculo"] == {}
    # Mesmo um resultado antigo malformado no banco não derruba a lista da equipe.
    db.executar("UPDATE processos SET resultado=? WHERE id=?", (json.dumps(res), pid))
    item = next(i for i in telas.listar_fila("projudi") if i["id"] == pid)
    assert item["resumo"]["providencia"] == "" and item["resumo"]["tem_regra_sugerida"] is False


def testar_conferencia_e_config():
    assert numero_conferido("086400512720261120085729") == "086400512720261120085729"
    assert numero_conferido("Operação realizada com sucesso. Protocolo: 123") == "123"
    assert numero_conferido("Protocolo nº 0864005127") == "0864005127"
    assert numero_conferido("0001234-56.2024.8.16.0021") is None and numero_conferido("sem confirmação") is None
    assert sistemas.RE_RECUSA.search("CPF/CNPJ ou senha inválidos.")
    assert sistemas.RE_RECUSA.search("Login ou senha incorretos.")
    assert sistemas.RE_RECUSA.search("Nome de usuário ou senha inválidos.")
    db.cfg_gravar("max_docs", "1,5")                         # valor inválido gravado por versão antiga
    assert db.cfg_int("max_docs", 20, 5, 40) == 20
    db.cfg_gravar("max_docs", "99")
    assert db.cfg_int("max_docs", 20, 5, 40) == 40


def testar_documentos_projudi(pid):
    pasta = TRABALHO / "projudi_teste"
    analise.salvar_pacote({"sistema": "projudi", "numero": NUM, "intimacoes": [], "eventos": [],
                           "documentos": [{"ref": "mov. 1.1", "rotulo": "Petição", "texto": "Texto da petição.",
                                           "motivo": "peça-chave"}]}, pasta)
    db.executar("UPDATE processos SET pasta=? WHERE id=?", (str(pasta), pid))
    doc = telas.detalhe(pid)["coleta"]["documentos"][0]
    assert doc["arquivo"], doc
    assert "Texto da petição." in (pasta / "documentos" / doc["arquivo"]).read_text(encoding="utf-8")
    # Vídeo juntado aos autos: não é gravado como se fosse texto, e vai marcado como sem texto.
    salvo = analise.salvar_pacote({"sistema": "projudi", "numero": NUM, "intimacoes": [], "eventos": [], "documentos": [
        {"ref": "mov. 1.4", "rotulo": "Vídeo", "mime": "video/mp4", "texto": "\x00\x00\x00 ftypisom\x00lixo"}]}, pasta)
    video = salvo["documentos"][0]
    assert video["sem_texto"] and video["caracteres"] == 0, video
    assert (pasta / "documentos" / video["txt"]).read_text(encoding="utf-8") == ""
    assert "ftypisom" not in (pasta / "pacote.md").read_text(encoding="utf-8")
    # Uma nova coleta começa apagando o pacote antigo: um estado parcial não parece coleta válida.
    (pasta / "documentos" / "extra.txt").write_text("x", encoding="utf-8")
    try:
        analise.salvar_pacote({"documentos": [{"ref": "mov. 2.1", "rotulo": "X", "texto": "y"}]}, pasta,
                              progresso=lambda t: (_ for _ in ()).throw(RuntimeError("parou")))
    except RuntimeError:
        pass
    assert not (pasta / "pacote.json").exists() and not (pasta / "pacote.md").exists()


def testar_fila_do_navegador():
    nav = sistemas.Navegador("projudi")
    ordem, liberar = [], threading.Event()
    nav._bloquear = lambda: liberar.wait(10)
    nav._coletar = lambda *a, **k: ordem.append("coletar")
    nav._protocolar = lambda *a, **k: ordem.append("protocolar")
    nav._listar = lambda *a, **k: ordem.append("listar")
    mensagens = []
    nav._avisar = lambda: nav._progresso("etapa")
    nav.agendar("bloquear")
    c = nav.agendar("coletar", {})
    p = nav.agendar("protocolar", 1)
    try:
        nav.executar("listar", timeout=0.3)           # ninguém espera mais: o pedido sai da fila
        raise AssertionError("deveria esgotar o tempo")
    except TimeoutError:
        pass
    liberar.set()
    c.result(10)
    p.result(10)
    nav.executar("avisar", progresso=mensagens.append, timeout=10)
    time.sleep(0.2)
    assert ordem == ["protocolar", "coletar"], ordem      # protocolo passa à frente da coleta; a lista expirou
    assert mensagens == ["etapa"] and nav.ao_progresso is None


def main_teste():
    db.iniciar()
    c = apoio.cliente()
    pid = testar_cancelamento(c)
    testar_listas_e_prazo(pid, c.usuario)
    testar_resultado_malformado(pid)
    testar_conferencia_e_config()
    testar_documentos_projudi(pid)
    testar_fila_do_navegador()
    print("Revisão: cancelamento, prazo correndo, lista incompleta, resultado malformado, conferência, "
          "documentos do Projudi e fila do navegador verificados.")


if __name__ == "__main__":
    main_teste()
