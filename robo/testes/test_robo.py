"""API interna do robô: token, usuário, credenciais, documentos com o timbrado, páginas em imagem e a partida.

Uso: bash testes/rodar.sh test_robo
"""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import base64
import json
import os
import threading
from concurrent.futures import ThreadPoolExecutor

import psycopg
from fastapi.testclient import TestClient
from pypdf import PdfWriter

from app import certificado, cripto, db, gerador, main, pipeline, sistemas
from app.config import SAIDA, SISTEMAS, TRABALHO

PECA = """@ENDERECAMENTO: AO JUÍZO DO 1º JUIZADO ESPECIAL CÍVEL DE CASCAVEL
@AUTOS: 0001234-56.2024.8.16.0021
@TITULO: MANIFESTAÇÃO
O Exequente requer a intimação do Executado para pagamento.
@DATA: 1 de dezembro de 2026
"""


def testar_acesso():
    c, adm, fora = apoio.cliente(), apoio.cliente("Adm", admin=True), apoio.estranho()
    assert fora.get("/api/robo/saude").json() == {"ok": True}
    for caminho in ("/api/robo/estado", "/api/robo/config", "/api/processos/1", "/", "/docs"):
        assert fora.get(caminho).status_code == 401, caminho
        assert fora.get(caminho, headers={"X-Robo-Token": apoio.TOKEN + "x"}).status_code == 401
    # Com o token, mas sem usuário, com um que não existe ou sem ser administrador.
    token = {"X-Robo-Token": apoio.TOKEN}
    url = "/api/fila/projudi/protocolos/previa"
    for uid, codigo in (("", 400), ("x", 400), ("-1", 400), ("999999", 403), (str(c.usuario), 200)):
        assert fora.post(url, json={"ids": [1]}, headers={**token, "X-Usuario-Id": uid}).status_code == codigo, uid
    assert c.put("/api/config/segredos", json={}).status_code == 403
    assert adm.put("/api/config/segredos", json={}).is_success
    # O que era das telas não existe mais no robô.
    for metodo, caminho in (("POST", "/api/login"), ("POST", "/api/processar"), ("GET", "/api/regras"), ("GET", "/api/usuarios"),
                            ("POST", "/api/zip"), ("GET", "/api/novidades")):
        assert TestClient(main.app).request(metodo, caminho, headers=token).status_code == 404, caminho
    r = c.post(url, json={"ids": []})
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)
    return c, adm


def testar_partida():
    """A partida recusa o que deixaria o robô aberto ou sem abrir as credenciais, e resolve o que ficou no meio."""
    for nome, valor in (("VIAJUD_TOKEN", ""), ("VIAJUD_CHAVE", "curta")):
        guardado = os.environ[nome]
        os.environ[nome] = valor
        try:
            with TestClient(main.app):
                raise AssertionError(f"iniciou sem {nome}")
        except RuntimeError as e:
            assert nome in str(e), e
        finally:
            os.environ[nome] = guardado
    uid = apoio.criar_agente("Partida")
    pid = db.executar("INSERT INTO processos(sistema, numero, status) VALUES('projudi', 'partida', 'protocolando')")[0]
    for assinatura, estado in (("a", "preparando"), ("b", "enviando")):
        db.executar("INSERT INTO protocolos_projudi(processo_id, assinatura, versao, usuario_id, titular, digital, tipo, estado, "
                    "mensagem, atualizado_em) VALUES(?,?,1,?,'T','d','manifestacao',?,'',?)", (pid, assinatura, uid, estado, db.agora()))
    outro = db.executar("INSERT INTO processos(sistema, numero, status) VALUES('projudi', 'fila', 'na_fila')")[0]
    with TestClient(main.app) as c:
        assert c.get("/api/robo/saude").is_success
        estados = {r["assinatura"]: r["estado"] for r in db.todos("SELECT assinatura, estado FROM protocolos_projudi")}
        assert estados == {"a": "falhou", "b": "incerto"}, estados
        assert pipeline.carregar(pid)["status"] == "concluido"
        assert pipeline.carregar(outro)["status"] == "na_fila"            # a situação do processamento é do app
        # Um segundo robô no mesmo banco não passa da partida.
        with psycopg.connect(os.environ["VIAJUD_DB_DSN"], autocommit=True) as con:
            assert con.execute("SELECT pg_try_advisory_lock(%s)", (db.TRAVA_ROBO,)).fetchone()[0] is False
    db.executar("DELETE FROM protocolos_projudi")


def testar_parada():
    """O ato que está no tribunal termina antes de o robô parar; o resto não segura a parada."""
    class Nav:
        estado = {"tarefa": "protocolar"}
    sistemas._NAV["projudi"] = Nav
    try:
        espera = threading.Thread(target=main._aguardar_atos)
        espera.start()
        espera.join(1)
        assert espera.is_alive()
        Nav.estado = {"tarefa": "coletar"}
        espera.join(5)
        assert not espera.is_alive()
    finally:
        del sistemas._NAV["projudi"]


def testar_banco():
    """O que o código espera do banco, como era no SQLite."""
    linha = db.executar("INSERT INTO consultas_tribunal(usuario_id, sistema, numero, tipo, estado, criado_em) VALUES(?,?,?,?,?,?)",
                        (apoio.criar_agente("X"), "eproc", "100% certo?", "cadastro", "na_fila", "2026-12-01 10:00:00"))
    assert linha[0] and linha[1] == 1
    r = db.um("SELECT id, criado_em, concluido_em, numero FROM consultas_tribunal WHERE numero LIKE '100%' AND numero=?", ("100% certo?",))
    assert r == {"id": linha[0], "criado_em": "2026-12-01 10:00:00", "concluido_em": None, "numero": "100% certo?"}
    with db.conexao() as con:
        r = con.execute("SELECT id, numero FROM consultas_tribunal").fetchone()
        assert r["id"] == r[0] == linha[0] and dict(r) == {"id": linha[0], "numero": "100% certo?"} and r.keys() == ["id", "numero"]
    # JSON como texto, com os campos na ordem em que foram gravados.
    pid = db.executar("INSERT INTO processos(sistema, numero, dados) VALUES('eproc', 'json', ?)", ('{"z": 1, "a": {"y": "é", "b": 2}}',))[0]
    assert db.um("SELECT dados FROM processos WHERE id=?", (pid,))["dados"] == '{"z": 1, "a": {"y": "é", "b": 2}}'
    db.executar("UPDATE processos SET mensagem=? WHERE id=?", ("com\x00nulo", pid))
    assert pipeline.carregar(pid)["mensagem"] == "comnulo"
    # A exceção desfaz o trecho inteiro.
    try:
        with db.conexao() as con:
            con.execute("UPDATE processos SET mensagem='x' WHERE id=?", (pid,))
            con.execute("INSERT INTO processos(sistema, numero) VALUES('eproc', 'json')")
    except db.IntegrityError:
        pass
    assert pipeline.carregar(pid)["mensagem"] == "comnulo"
    # BEGIN IMMEDIATE espera a trava que o app em Go segura.
    with psycopg.connect(os.environ["VIAJUD_DB_DSN"]) as go:
        go.execute("SELECT pg_advisory_xact_lock(7605176)")
        entrou = threading.Event()

        def reservar():
            with db.conexao() as con:
                con.execute("BEGIN IMMEDIATE")
                entrou.set()
        t = threading.Thread(target=reservar)
        t.start()
        assert not entrou.wait(0.5)
        go.commit()
        assert entrou.wait(10)
        t.join()


def testar_segredos(c, adm):
    assert cripto.decifrar(cripto.cifrar("sênha")) == "sênha" and cripto.cifrar("") == "" == cripto.decifrar("")
    assert cripto.decifrar(cripto.cifrar("enc:abc")) == "enc:abc"
    for ruim in ("enc:!!", "enc:AAAA", "sem prefixo", cripto.cifrar("x")[:-6] + "AAAA=="):
        assert cripto.decifrar(ruim) == ""
    assert adm.post("/api/config/segredos", json={"projudi_totp": "!!!"}).status_code == 400
    corpo = {"projudi_usuario": "123", "projudi_senha": "x ", "projudi_totp": "JBSWY3DPEHPK3PXP", "claude_token": "nao"}
    assert adm.put("/api/config/segredos", json=corpo).is_success
    cfg = c.get("/api/robo/config").json()
    assert cfg["segredos"]["projudi_totp"] and "JBSWY" not in str(cfg) and "claude_token" not in cfg["segredos"]
    assert set(cfg) == {"config", "segredos", "sistemas", "certificado", "soffice"} and list(cfg["sistemas"]) == list(SISTEMAS)
    assert cripto.segredo_ler("projudi_senha") == "x " and db.cfg_ler("projudi_senha").startswith("enc:")
    assert db.cfg_ler("claude_token") is None
    assert adm.put("/api/config/segredos", json={"limpar": ["projudi_totp"]}).is_success
    assert not c.get("/api/robo/config").json()["segredos"]["projudi_totp"]


def testar_gerar(c):
    def gerar(**dados):
        return c.post("/api/robo/gerar", json={"texto": PECA, "nome": "Petição 0001234-56.2024.8.16.0021", **dados})
    # Duas ao mesmo tempo, com o mesmo nome: cada uma com o seu arquivo.
    with ThreadPoolExecutor(3) as fora:
        prontas = [r.json() for r in fora.map(lambda _: gerar(), range(3))]
    nomes = [a["nome"] for d in prontas for a in d["arquivos"]]
    assert all(d["codigo"] == 0 and d["erro"] == "" for d in prontas), prontas
    assert len(set(nomes)) == len(nomes) and {a["tipo"] for a in prontas[0]["arquivos"]} == {"peca_pdf", "peca_docx"}, nomes
    for d in prontas:
        for a in d["arquivos"]:
            assert (SAIDA / a["caminho"]).read_bytes()[:4] == (b"%PDF" if a["nome"].endswith(".pdf") else b"PK\x03\x04")
    # O demonstrativo: na subpasta, sem o timbrado e com o próprio tipo. O nome não sai da pasta do dia.
    d = gerar(tipo="calculo", subpasta="Cálculos", sem_timbrado=True, nome="../../fora\x00: x").json()
    assert d["arquivos"][0]["tipo"] == "calculo_pdf" and "/Cálculos/" in d["arquivos"][0]["caminho"], d
    assert (SAIDA / d["arquivos"][0]["caminho"]).resolve().is_relative_to(SAIDA)
    assert gerar(subpasta="../../..").json()["arquivos"][0]["caminho"].count("/") == 2
    # Peça com campo pendente: recusada, com o motivo, e sem deixar arquivo.
    antes = sorted(SAIDA.rglob("*"))
    d = gerar(texto=PECA + "Valor de [preencher valor].\n", nome="Recusada").json()
    assert d["codigo"] == 2 and "BLOQUEADO" in d["erro"] and d["arquivos"] == [], d
    assert sorted(SAIDA.rglob("*")) == antes
    # A conversão para PDF falhou, mas o DOCX saiu: a peça vale.
    original = gerador.soffice
    gerador.soffice = lambda: "/bin/false"
    try:
        d = gerar(nome="Sem PDF").json()
        assert d["codigo"] == 0 and [a["tipo"] for a in d["arquivos"]] == ["peca_docx"], d
    finally:
        gerador.soffice = original
    # Falha antes do DOCX: erro, e o nome reservado é liberado.
    timbrado, gerador.TIMBRADO = gerador.TIMBRADO, SAIDA / "nao-existe.txt"
    try:
        r = gerar(nome="Falhou")
        if r.status_code != 200:                 # o gerador pode achar outro timbrado; aí a peça sai
            assert r.status_code == 500 and not list(SAIDA.rglob("Falhou*")), r.text
    finally:
        gerador.TIMBRADO = timbrado


def testar_imagens(c):
    pasta = TRABALHO / "imagens"
    (pasta / "documentos").mkdir(parents=True)
    docs = []
    for evento, paginas, extra in ((3, 30, {"sem_texto": True}), (9, 2, {"ocr": True}), (5, 3, {"sem_texto": True, "integra": False}),
                                   (7, 1, {}), (1, 30, {"sem_texto": True})):
        w = PdfWriter()
        for _ in range(paginas):
            w.add_blank_page(width=200, height=200)
        w.write(str(pasta / "documentos" / f"{evento}.pdf"))
        docs.append({"ref": f"mov. {evento}.1", "evento": evento, "arquivo": f"{evento}.pdf", "integra": True, **extra})
    (pasta / "pacote.json").write_text(json.dumps({"documentos": docs}), encoding="utf-8")
    pid = db.executar("INSERT INTO processos(sistema, numero, pasta) VALUES('projudi', 'imagens', ?)", (str(pasta),))[0]
    url = f"/api/robo/processos/{pid}/imagens"
    vistas = c.post(url, json={"maximo": 100}).json()["imagens"]
    assert [(i["ref"], i["pagina"]) for i in vistas] == [("mov. 9.1", 1), ("mov. 9.1", 2), *(("mov. 3.1", n) for n in range(1, 31)),
                                                         *(("mov. 1.1", n) for n in range(1, 9))]
    assert base64.b64decode(vistas[0]["dados"])[:2] == b"\xff\xd8" and vistas[0]["media_type"] == "image/jpeg"
    assert len(c.post(url, json={"maximo": 1}).json()["imagens"]) == 1 and c.post(url, json={"maximo": 0}).json() == {"imagens": []}
    assert c.get(f"/api/robo/processos/{pid}/assinatura").json() == {"assinatura": None}          # pacote sem intimações
    assert c.get("/api/robo/processos/999999/assinatura").status_code == 404


def main_teste():
    db.iniciar()
    testar_partida()
    testar_parada()
    c, adm = testar_acesso()
    testar_banco()
    testar_segredos(c, adm)
    testar_gerar(c)
    testar_imagens(c)
    assert certificado.info() is None and c.get("/api/robo/estado").json()["certificado"] is None
    print("Robô: acesso, partida, banco, credenciais, peças, imagens e estado verificados.")


if __name__ == "__main__":
    main_teste()
