"""Leitura das listas a pedido do app (POST /api/robo/listas/{sistema}) e o que ela deixa no banco: a última leitura boa, as
falhas seguidas e as intimações recebidas. O horário da leitura automática é do app.

Sem navegador nem tribunal: o navegador é trocado por um falso.
Uso: bash testes/rodar.sh test_atualizacao_manual
"""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import os
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
FALHAS = []


def confere(nome, obtido, esperado):
    if obtido == esperado:
        print(f"ok    {nome}")
    else:
        FALHAS.append(nome)
        print(f"FALHA {nome}: esperado {esperado!r}, obtido {obtido!r}")


def main_teste():
    with TemporaryDirectory() as dados:
        os.environ["VIAJUD_DADOS"] = dados
        from app import db, pipeline, sistemas
        from app.config import SISTEMAS
        db.iniciar()
        c = apoio.cliente()
        lidas = []

        class Nav:
            falha = None

            def __init__(self, sistema):
                self.sistema = sistema

            def executar(self, comando, *args, **opcoes):
                lidas.append((self.sistema, comando))
                if Nav.falha:
                    raise Nav.falha
                return {"processos": [{"numero": "0000001-11.2026.8.16.0001", "url": "", "intimacoes": [
                    {"evento": "Despacho", "data_envio": "01/12/2026", "final_prazo": "10/12/2026"}]}], "avisos": []}

        sistemas.navegador = Nav

        def ler(sistema):
            r = c.post(f"/api/robo/listas/{sistema}")
            fim = time.monotonic() + 20
            while pipeline.ATUALIZANDO.get(sistema) and time.monotonic() < fim:
                time.sleep(0.02)
            return r

        confere("sistema desconhecido: recusado", ler("todas").status_code, 400)
        confere("sem usuário e senha: recusado", ler("projudi").status_code, 400)
        confere("nada lido", lidas, [])
        apoio.cadastrar_acessos()

        # Um tribunal: só ele. A leitura que já está em andamento não começa de novo.
        r = ler("projudi")
        confere("Projudi: só ele", (r.status_code, r.json(), lidas), (200, {"iniciado": True}, [("projudi", "listar")]))
        pipeline.ATUALIZANDO["projudi"] = True
        confere("em andamento", c.post("/api/robo/listas/projudi").json(), {"iniciado": False})
        pipeline.ATUALIZANDO["projudi"] = False

        def lista():
            return db.um("SELECT * FROM listas WHERE sistema='projudi'")
        boa = lista()
        confere("leitura boa", (boa["falhas"], boa["mensagem"], bool(boa["atualizado_em"]), bool(boa["tentativa_em"])),
                (0, "1 processo(s)", True, True))
        db.executar("UPDATE listas SET atualizado_em='2026-01-01 10:00:00', tentativa_em='2026-01-01 10:00:00'")
        # Falhas seguidas: contam, guardam o motivo e a hora da tentativa; a última leitura boa continua sendo a de antes.
        for n, (falha, motivo) in enumerate(((sistemas.ErroSistema("O Projudi está fora do ar."), "O Projudi está fora do ar."),
                                             (TimeoutError(), "demorou demais")), 1):
            Nav.falha = falha
            ler("projudi")
            ruim = lista()
            confere(f"falha {n}", (ruim["falhas"], ruim["mensagem"], ruim["atualizado_em"], motivo in ruim["avisos"],
                                   ruim["tentativa_em"] > "2026-01-01 10:00:00"), (n, "erro", "2026-01-01 10:00:00", True, True))
        Nav.falha = None
        ler("projudi")
        confere("volta a dar certo", (lista()["falhas"], lista()["atualizado_em"] > "2026-01-01 10:00:00"), (0, True))

        # Primeira lista: nada a avisar. Uma intimação nova depois fica esperando o aviso do app, com o prazo do ato.
        antigas = db.todos("SELECT inicial, prazo, avisada_em FROM intimacoes_recebidas")
        confere("da primeira lista", antigas, [{"inicial": 1, "prazo": "10/12/2026", "avisada_em": None}])
        pipeline.gravar_lista("projudi", [{"numero": "0000001-11.2026.8.16.0001", "intimacoes": [
            {"evento": "Sentença", "data_envio": "02/12/2026", "final_prazo": "20/12/2026"}]}], [], "ok")
        novas = db.todos("SELECT prazo, avisada_em FROM intimacoes_recebidas WHERE inicial=0")
        confere("nova", novas, [{"prazo": "20/12/2026", "avisada_em": None}])

        # Estado: na ordem dos sistemas do robô.
        estado = c.get("/api/robo/estado").json()
        confere("ordem dos sistemas", list(estado["sistemas"]), list(SISTEMAS))
        pj = estado["sistemas"]["projudi"]
        confere("estado do Projudi", {k: pj[k] for k in ("nome", "tribunal", "software", "configurado", "suspenso", "atualizando", "fila",
                                                       "segundo_grau", "grupo")},
                {"nome": "Projudi (TJPR)", "tribunal": "TJPR", "software": "projudi", "configurado": True, "suspenso": None,
                 "atualizando": False, "fila": 0, "segundo_grau": False, "grupo": None})

    if FALHAS:
        print(f"\n{len(FALHAS)} falha(s)")
        sys.exit(1)
    print("\nTudo certo.")


if __name__ == "__main__":
    main_teste()
