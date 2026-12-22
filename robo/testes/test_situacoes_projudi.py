"""Mesa do Projudi nas duas situações (Aguardando ciência e Aguardando cumprimento), com a assinatura estável na ciência.

bash testes/rodar.sh test_situacoes_projudi
"""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
from pathlib import Path

from test_protocolo_projudi import AUTOS, DADOS, Tribunal, db, pipeline, sistemas

OUTRO = "0007777-11.2025.8.16.0021"
ANTIGO = "0005555-22.2025.8.16.0021"


def conferir_assinatura():
    antiga = {"destino": "Advogado", "parte_juizo": "Parte 1", "linhas": ["Parte 1"], "evento": "Despacho",
              "data_envio": "01/11/2026", "ultimo_dia_ciencia": "11/11/2026", "inicio_prazo": "", "final_prazo": ""}
    pendente = {**antiga, "situacao": "ciencia"}
    lida = {**antiga, "situacao": "cumprimento", "inicio_prazo": "12/11/2026", "final_prazo": "26/11/2026"}
    assert pipeline.assinatura([antiga]) == pipeline.assinatura([pendente]) == pipeline.assinatura([lida])
    assert pipeline.assinatura([pendente]) != pipeline.assinatura([{**pendente, "evento": "Sentença"}])
    # eproc: sem `situacao`, as datas do prazo continuam na assinatura.
    eproc = {"evento": "Intimação", "data_envio": "01/11/2026", "inicio_prazo": "02/11/2026", "final_prazo": "20/11/2026"}
    assert pipeline.assinatura([eproc]) != pipeline.assinatura([{**eproc, "final_prazo": "21/11/2026"}])
    # A lista nova traz outra data de "último dia" depois da ciência: vale o registro guardado.
    mescladas = pipeline.mesclar_intimacoes([{**lida, "ultimo_dia_ciencia": ""}], [antiga])
    assert mescladas[0]["situacao"] == "cumprimento" and mescladas[0]["ultimo_dia_ciencia"] == "11/11/2026"
    assert mescladas[0]["final_prazo"] == "26/11/2026"
    assert pipeline.assinatura(mescladas) == pipeline.assinatura([antiga])


def main_teste():
    db.iniciar()
    conferir_assinatura()
    admin = apoio.cliente("Equipe", admin=True)

    # Processo gravado por uma versão anterior (sem `situacao`) e fora da lista: a intimação foi aberta
    # direto no Projudi. Volta como "Aguardando cumprimento", com a mesma assinatura, e aparece na lista.
    ato_antigo = {"destino": "Advogado", "parte_juizo": "Parte 1", "linhas": ["Parte 1"], "evento": "Sentença",
                  "data_envio": "01/11/2026", "ultimo_dia_ciencia": "11/11/2026", "inicio_prazo": "", "final_prazo": ""}
    ass_antiga = pipeline.assinatura([ato_antigo])
    db.executar("INSERT INTO processos(sistema, numero, dados, assinatura, assinatura_gerada, presente, status) "
                "VALUES('projudi', ?, ?, ?, ?, 0, 'concluido')",
                (ANTIGO, db.json_texto({"url": "", "intimacoes": [ato_antigo]}), ass_antiga, ass_antiga))

    tribunal, outro, antigo = Tribunal(), Tribunal(OUTRO), Tribunal(ANTIGO)
    tribunal.lidas_parciais = {2}            # Despacho 1 aguardando ciência; Despacho 2 já aberto
    outro.eventos, outro.lida = ["Decisão"], True
    antigo.eventos, antigo.lida = ["Sentença"], True
    nav = sistemas.navegador("projudi")
    nav._simular = lambda: tribunal.iniciar(nav, outro, antigo)
    nav.executar("simular")

    def atualizar():
        r = nav.executar("listar", pipeline.opcoes_lista("projudi"))
        assert not r["incompleta"] and not r["avisos"], r
        pipeline.gravar_lista("projudi", r["processos"], r["avisos"], "ok", marcar_ausentes=True)
        return {p["numero"]: p for p in admin.get("/api/fila?sistema=projudi").json()["itens"]}

    try:
        # Protocolo e renúncia pedem uma situação só.
        so_pendentes = nav.executar("listar", {"jaLidas": False, "incluirLidas": True})["processos"]
        assert [p["numero"] for p in so_pendentes] == [AUTOS]
        assert [i["situacao"] for i in so_pendentes[0]["intimacoes"]] == ["ciencia"]
        so_lidas = nav.executar("listar", {"jaLidas": True})["processos"]
        assert sorted(p["numero"] for p in so_lidas) == sorted([AUTOS, OUTRO, ANTIGO])

        itens = atualizar()
        situacoes = {i["evento"]: i["situacao"] for i in itens[AUTOS]["intimacoes"]}
        assert situacoes == {"Despacho 1": "ciencia", "Despacho 2": "cumprimento"}, situacoes
        assert [i["situacao"] for i in itens[OUTRO]["intimacoes"]] == ["cumprimento"]
        velho = itens[ANTIGO]
        assert velho["presente"] and not velho["nova_intimacao"] and velho["analise_atual"]
        assert velho["intimacoes"][0]["situacao"] == "cumprimento"

        # A ciência do Despacho 1 não muda a assinatura: a peça gerada continua valendo.
        pid = itens[AUTOS]["id"]
        db.executar("UPDATE processos SET assinatura_gerada=assinatura, status='concluido' WHERE id=?", (pid,))
        antes = pipeline.carregar(pid)["assinatura"]
        tribunal.lida = True
        itens = atualizar()
        assert pipeline.carregar(pid)["assinatura"] == antes
        assert {i["situacao"] for i in itens[AUTOS]["intimacoes"]} == {"cumprimento"}
        assert itens[AUTOS]["analise_atual"] and not itens[AUTOS]["nova_intimacao"]

        # A análise informa a situação à IA.
        from app import analise
        pasta = Path(DADOS.name) / "pacote-teste"
        pasta.mkdir()
        md = analise.montar_pacote_md({"sistema": "projudi", "numero": AUTOS, "intimacoes": itens[AUTOS]["intimacoes"],
                                       "documentos": [], "eventos": []}, pasta)
        assert "situacao: aguardando cumprimento (já aberta, prazo correndo)" in md, md
    finally:
        nav.executar("sair")

    print("Projudi: Aguardando ciência e Aguardando cumprimento, assinatura estável verificados.")


if __name__ == "__main__":
    main_teste()
