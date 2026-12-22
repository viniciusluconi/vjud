"""Cadastro de processo pelo número (página Processos), de ponta a ponta: servidor real (uvicorn), fila do navegador e
o eproc simulado no Chromium. Confere: pesquisa rápida sem baixar documentos, processo criado fora da lista, registro da
pesquisa, limite por hora, login suspenso, número não encontrado e a recusa no Projudi.

Uso: bash testes/rodar.sh test_consulta_tribunal
"""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import os
import socket
import sys
import threading
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
NUMERO = "0001234-56.2024.8.16.0021"
FORA = "0005555-11.2025.8.16.0001"


def porta_livre():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def pagina_processo(numero, eventos):
    linhas = "".join(f"<tr><td>{seq}</td><td>{data}</td><td>{desc}</td><td>Juízo</td>"
                     f'<td><a href="?acao=acessar_documento&doc=D{seq}">DESPADEC{seq}</a></td></tr>'
                     for seq, data, desc in eventos)
    return (f"<title>{numero}</title><table><tr><th>Evento</th><th>Data</th><th>Descrição</th><th>Usuário</th>"
            f"<th>Documentos</th></tr>{linhas}</table>")


PESQUISA = ('<form action="controlador.php?acao=processo_pesquisa_rapida" method="post">'
            '<input name="txtNumProcessoPesquisaRapida" placeholder="Nº de processo"></form>')


def main_teste():
    with TemporaryDirectory() as dados:
        os.environ["VIAJUD_DADOS"] = dados
        import httpx
        import uvicorn
        from app import cripto, db, main, pipeline, sistemas
        import telas

        db.iniciar()
        db.cfg_gravar("coleta_modo", "documentos")
        db.cfg_gravar("eproc_url_login", "https://sso.tjpr.jus.br/login-teste")
        cripto.segredo_gravar("eproc_usuario", "usuario-teste")
        cripto.segredo_gravar("eproc_senha", "senha-teste")
        nav = sistemas.navegador("eproc")
        eventos = [(5, "12/11/2026", "Despacho")]
        documentos_abertos = []
        inesperadas = []

        def responder(route):
            req = route.request
            url = urlsplit(req.url)
            qs = parse_qs(url.query)
            acao = qs.get("acao", [""])[0]
            if url.hostname == "sso.tjpr.jus.br" and url.path == "/login-teste":
                corpo = """<form id="kc-form-login" method="post" action="https://eproc1g.tjpr.jus.br/eproc/controlador.php?acao=login_teste">
                    <input name="username"><input type="password" name="password" hidden autocomplete="one-time-code">
                    <input id="password" type="text" hidden oninput="this.form.querySelector('input[type=password]').value=this.value">
                    <input type="submit" value="Entrar"></form>
                    <script>setTimeout(() => document.querySelector('#password').hidden = false, 650)</script>"""
            elif url.hostname != sistemas.HOSTS["eproc"]:
                inesperadas.append(url.hostname)
                return route.abort()
            elif acao == "login_teste":
                corpo = f"""<select id="selInfraUnidades"></select>{PESQUISA}
                    <a href="?acao=citacao_intimacao_prazo_aberto_listar&amp;vence_hoje=1">Vence hoje</a>
                    <script>setTimeout(() => {{
                      const link = document.createElement('a');
                      link.href = '?acao=citacao_intimacao_prazo_aberto_listar';
                      link.textContent = 'Processos com prazo em aberto'; document.body.append(link);
                    }}, 600)</script>"""
            elif acao == "citacao_intimacao_prazo_aberto_listar":
                if "vence_hoje" in qs:
                    return route.fulfill(content_type="text/html", body="<p>Nenhum registro encontrado</p>")
                corpo = f'{PESQUISA}<table><tr><td><a href="?acao=processo_selecionar">{NUMERO}</a></td></tr></table>'
            elif acao == "processo_selecionar":
                corpo = pagina_processo(NUMERO, eventos)
            elif acao == "processo_pesquisa_rapida":
                numero = parse_qs(req.post_data or "").get("txtNumProcessoPesquisaRapida", [""])[0]
                if numero != FORA.replace("-", "").replace(".", ""):
                    inesperadas.append(f"pesquisa {numero}")
                    return route.fulfill(content_type="text/html", body="<p>Nenhum processo encontrado</p>")
                corpo = pagina_processo(FORA, [(1, "01/10/2025", "Distribuição"), (2, "03/10/2025", "Citação")])
            elif acao == "acessar_documento":
                documentos_abertos.append(qs.get("doc", [""])[0])
                corpo = "<article><p>Despacho de teste. Intime-se.</p></article>"
            elif acao == "acessar_documento_implementacao":
                corpo = "<article><p>Despacho de teste. Intime-se.</p></article>"
            else:
                inesperadas.append(acao)
                return route.fulfill(status=404)
            route.fulfill(content_type="text/html; charset=utf-8", body=corpo)

        def simular():
            nav._abrir()
            nav.ctx.route("**/*", responder)

        nav._simular = simular
        porta = porta_livre()
        servidor = uvicorn.Server(uvicorn.Config(main.app, host="127.0.0.1", port=porta, log_level="warning"))
        threading.Thread(target=servidor.run, daemon=True).start()
        t0 = time.time()
        while not servidor.started and time.time() - t0 < 30:
            time.sleep(0.2)
        assert servidor.started, "o servidor não subiu"
        try:
            nav.executar("simular")
            lista = nav.executar("listar")
            pipeline.gravar_lista("eproc", lista["processos"], lista["avisos"], "teste")
            pid = telas.listar_fila("eproc")[0]["id"]
            c = httpx.Client(base_url=f"http://127.0.0.1:{porta}", timeout=600, trust_env=False,
                             headers={"X-Robo-Token": apoio.TOKEN, "X-Usuario-Id": str(apoio.criar_agente("Teste"))})
            def cadastrar(numero, **outros):
                return c.post("/api/processos/cadastrar", json={"numero": numero, **outros})

            # ---- processo que já está no Viajud: devolve o próprio, sem ir ao tribunal
            r = cadastrar(NUMERO)
            assert r.is_success and (r.json()["id"], r.json()["novo"]) == (pid, False), r.text
            assert not db.todos("SELECT * FROM consultas_tribunal")

            # ---- login suspenso: nada roda
            nav.falha_login = {"tipo": "credenciais", "mensagem": "Senha recusada", "desde": time.time(), "ate": None}
            r = cadastrar(FORA)
            assert r.status_code == 409 and "está parado" in r.text and "Senha recusada" in r.text, r.text
            nav.falha_login = None

            # ---- Projudi não tem pesquisa pelo número; número incompleto
            r = cadastrar(FORA, sistema="projudi")
            assert r.status_code == 409 and "Projudi não tem pesquisa" in r.text, r.text
            assert cadastrar("123").status_code == 409
            assert not db.todos("SELECT * FROM consultas_tribunal")

            # ---- pesquisa rápida do cabeçalho: só os andamentos, sem documentos, e o processo fora da lista
            r = cadastrar(FORA)
            assert r.is_success and r.json()["novo"] and r.json()["numero"] == FORA, r.text
            novo = r.json()["id"]
            assert documentos_abertos == [], documentos_abertos
            registro = db.todos("SELECT * FROM consultas_tribunal")
            assert len(registro) == 1 and registro[0]["estado"] == "ok" and registro[0]["processo_id"] == novo, registro
            criado = pipeline.carregar(novo)
            assert not criado["presente"] and criado["status"] == "nova" and pipeline.carregar(pid)["presente"]
            assert "cadastro" in db.json_carregar(criado["dados"])
            assert not cadastrar(FORA).json()["novo"]                 # de novo: o mesmo processo, sem outra pesquisa

            # ---- limite por hora
            db.cfg_gravar("consultas_hora", "1")
            r = cadastrar("0006666-22.2025.8.16.0001")
            assert r.status_code == 409 and "limite de 1 pesquisas por hora" in r.text, r.text
            assert len(db.todos("SELECT * FROM consultas_tribunal")) == 1
            assert not inesperadas, inesperadas
        finally:
            nav.executar("sair")
            servidor.should_exit = True
    print("Cadastro de processo pelo número verificado.")


if __name__ == "__main__":
    main_teste()
