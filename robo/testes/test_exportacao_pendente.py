"""Projudi: a exportação que ficou na lista de tarefas e o download recusado pelo tribunal.

O caso de 22/12/2026: o Projudi concluiu a exportação, o firewall do tribunal recusou o download e o descarte (403), e a
exportação ficou na lista. Com ela lá, o tribunal não registra outra do mesmo processo, e toda tentativa seguinte falhava com
"não registrou a exportação". O firewall recusa, desde 17/12/2026, o pedido que leva o cookie que ele gravou no navegador; a
página do Projudi pede o arquivo sem cookies.
"""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from test_exportacao import (NUM_PJ, PJ_CERTIDAO, PJ_PAGINAS, PJ_PDF, URL_PJ, montar_pdf, preparar, projudi_simulado,
                             responder_projudi, rodape_pj, servico_de_exportacao, tarefa_pj)

CERTIDAO = (["CERTIDÃO DO OFICIAL"], rodape_pj("4.1", "JUNTADA DE CERTIDÃO", "Certidão", 11))
COMPLETO = montar_pdf([*PJ_PAGINAS[:-3], CERTIDAO, *PJ_PAGINAS[-2:]])
ANTERIOR_AO_ULTIMO = montar_pdf(PJ_PAGINAS[:-2])
SO_A_CAPA = montar_pdf([(["CAPA"], [])])
TODOS = {"mov. 1.1", "mov. 1.2", "mov. 1.3", "mov. 2.1", "mov. 3.1", "mov. 4.1", "mov. 5.1"}


def testar_pendente(nav, estado, dados):
    from app import db, pipeline, sistemas
    import telas
    for k, v in {"max_docs": "40", "coleta_modo": "exportacao", "exportacao_intervalo_ms": "50"}.items():
        db.cfg_gravar(k, v)
    pipeline.gravar_lista("projudi", [{"numero": NUM_PJ, "url": URL_PJ, "intimacoes": [{"evento": "Ato ordinatório"}]}], [], "t")
    cliente, pid = apoio.cliente("Equipe"), telas.listar_fila("projudi")[0]["id"]
    baixados, descartados = servico_de_exportacao(nav, estado, COMPLETO)
    processo = {"numero": NUM_PJ, "url": URL_PJ, "intimacoes": []}
    opcoes = {"destino": str(dados / "exportacao"), "intervaloExportacaoMs": 50, "limiteRegistroMs": 300}
    sistemas.ESPERAS_DOWNLOAD_S = (0, 0, 0)

    def rodada(pedidos, baixou, descartou):
        """Uma coleta que tem de dar certo pela exportação: quantas ela pediu, o que baixou e o que descartou."""
        antes = estado["pedidos"]
        baixados.clear()
        descartados.clear()
        d = apoio.coletar(cliente, pid)
        assert d["status"] == "coletado" and d["coleta"]["origem"] == "exportacao", (d["mensagem"], d["coleta"])
        assert {x["ref"] for x in d["coleta"]["documentos"]} == TODOS
        assert (estado["pedidos"] - antes, baixados, descartados) == (pedidos, baixou, descartou)
        assert [t["id"] for t in estado["tarefas"]] == ["10"], "sobrou exportação na lista, ou saiu a de outro processo"

    def falha():
        try:
            nav.executar("exportar", processo, opcoes)
        except sistemas.ErroExportacaoTribunal as exc:
            return exc
        raise AssertionError("A exportação sem arquivo não virou erro.")

    def proxima():
        return str(estado["ultimo_id"] + 1)

    # Recusado logo depois de concluída: insiste, com o endereço da consulta mais recente.
    n = proxima()
    estado["recusas"][n] = 2
    rodada(1, [n, n, n], [n])

    # Recusado até o fim: a exportação continua na lista (dá para baixar pelo próprio Projudi)…
    n = proxima()
    estado["recusas"][n] = 4
    exc = falha()
    assert isinstance(exc, sistemas.ErroDownloadRecusado) and "não entregou o arquivo (erro 403)" in str(exc)
    assert [t["id"] for t in estado["tarefas"]] == ["10", n]
    rodada(0, [n], [n])                      # …e a tentativa seguinte a aproveita, sem pedir outra.

    antiga = tarefa_pj(estado, "0")          # ainda em andamento (o robô parou no meio): espera por ela
    rodada(0, [antiga], [antiga])

    antiga = tarefa_pj(estado, "1")          # continua recusada: descarta e pede outra
    estado["recusas"][antiga] = 99
    n = proxima()
    rodada(1, [antiga, antiga, n], [antiga, n])

    antiga = tarefa_pj(estado, "1")          # anterior ao último documento do processo: pede outra
    estado["pdfs"][antiga] = ANTERIOR_AO_ULTIMO
    n = proxima()
    rodada(1, [antiga, n], [antiga, n])

    antiga = tarefa_pj(estado, "1")          # o que falta no meio (mov. 4.1) é erro do tribunal: lê à parte, sem pedir outra
    estado["pdfs"][antiga] = PJ_PDF
    rodada(0, [antiga], [antiga])

    antiga = tarefa_pj(estado, "1")          # só a capa, pedida por alguém no Projudi
    estado["pdfs"][antiga] = SO_A_CAPA
    n = proxima()
    rodada(1, [antiga, n], [antiga, n])

    antiga = tarefa_pj(estado, "2")          # a geração falhou: sai da lista antes do pedido
    n = proxima()
    rodada(1, [n], [antiga, n])

    antiga = tarefa_pj(estado, "1")          # recusada, e o tribunal não a tira da lista: diz o que fazer
    estado["recusas"][antiga] = 99
    estado["presas"].add(antiga)
    exc = falha()
    assert "já existe outra deste processo" in str(exc) and "Descartar" in str(exc), exc


def testar_download(nav, destino):
    """O pedido do arquivo, num servidor de verdade: o que é recusa (vale insistir), o que é erro e o que é o PDF. Como o
    firewall do tribunal, ele recusa o pedido com o cookie que está no navegador, tanto do download como do descarte."""
    from app import sistemas
    pedidos = []
    bloqueio = b"<HTML><TITLE>ERROR: The request could not be satisfied</TITLE>Request blocked.</HTML>"

    class Servico(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            pedidos.append((self.path, self.headers.get("Cookie"), self.headers.get("Origin"), self.headers.get("Referer")))
            codigo = int(self.path.split("/")[1])
            corpo = b"" if codigo != 200 else PJ_CERTIDAO if self.path.endswith("pdf") else b"<html>Aguarde</html>"
            if self.headers.get("Cookie"):
                codigo, corpo = 403, bloqueio
            self.send_response(codigo)
            self.send_header("Content-Length", str(len(corpo)))
            self.end_headers()
            self.wfile.write(corpo)

    del nav._baixar_exportacao, nav._descartar_exportacao        # voltam a ser os do robô
    servico = ThreadingHTTPServer(("127.0.0.1", 0), Servico)
    Thread(target=servico.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{servico.server_port}/"
    nav._gravar_cookie = lambda: nav.ctx.add_cookies([{"name": "aws-waf-token", "value": "x", "url": base}])
    nav.executar("gravar_cookie")
    try:
        nav.executar("baixar_exportacao", base + "200/pdf", destino)
        assert destino.read_bytes() == PJ_CERTIDAO
        destino.unlink()
        nav.executar("descartar_exportacao", base + "200/remover")
        for caminho, recusado in (("403/x", True), ("503/x", True), ("404/x", False), ("200/html", False)):
            try:
                nav.executar("baixar_exportacao", base + caminho, destino)
            except sistemas.ErroExportacaoTribunal as exc:
                assert isinstance(exc, sistemas.ErroDownloadRecusado) is recusado, (caminho, exc)
            else:
                raise AssertionError(f"{caminho} aceito como arquivo da exportação.")
            assert not destino.exists()
        assert [p[0] for p in pedidos] == ["/200/pdf", "/200/remover", "/403/x", "/503/x", "/404/x", "/200/html"]
        assert {p[1:] for p in pedidos} == {(None, "https://projudi.tjpr.jus.br", "https://projudi.tjpr.jus.br/")}
    finally:
        servico.shutdown()


def main():
    from app import db, sistemas
    db.iniciar()
    inesperadas, estado = [], projudi_simulado()
    nav = sistemas.navegador("projudi")
    preparar(nav, "https://projudi.tjpr.jus.br/projudi/usuario/mesaAdvogado.do", responder_projudi(estado, inesperadas), b"")
    try:
        with TemporaryDirectory() as dados:
            testar_pendente(nav, estado, Path(dados))
            testar_download(nav, Path(dados) / "download" / "a.pdf")
    finally:
        nav.executar("sair")
    assert not inesperadas, inesperadas
    print("Projudi: exportação pendente aproveitada ou trocada, download recusado e mensagens verificados.")


if __name__ == "__main__":
    main()
