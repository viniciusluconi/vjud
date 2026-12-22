"""Protocolo em lote pela lista, com banco temporário e Projudi simulado."""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
from test_protocolo_projudi import Tribunal, aguardar, certificado_teste, db, gerar, pipeline, protocolo, sistemas

LOTE = "/api/fila/projudi/protocolos"


def main_teste():
    db.iniciar()
    apoio.cadastrar_acessos()
    admin, equipe = apoio.cliente("Adm", admin=True), apoio.cliente("Equipe")
    casos = [Tribunal(f"000000{n}-11.2025.8.16.0001") for n in range(1, 5)]
    for n, caso in enumerate(casos, 1):
        caso.recibo = f"08640051272026112000000{n}"
        caso.exibir_atribuicao = False
    assert not sistemas.Navegador._perfil_advogado({"atribuicao": "Gerente de escritório", "mesa_advogado": True})
    assert not sistemas.Navegador._perfil_advogado({"atribuicao": ""})
    nav = sistemas.navegador("projudi")
    nav._simular = lambda: casos[0].iniciar(nav, *casos[1:])
    nav.executar("simular")
    try:
        lista = nav.executar("listar", {})
        pipeline.gravar_lista("projudi", lista["processos"], [], "ok")
        ids = [db.um("SELECT id FROM processos WHERE numero=?", (c.numero,))["id"] for c in casos]
        for n, pid in enumerate(ids[:3]):
            gerar(pid, com_calculo=n == 0)
        db.executar("UPDATE processos SET resultado=? WHERE id=?",
                    (db.json_texto({"peca": "Requer o cancelamento da audiência."}), ids[1]))
        eid = db.executar("INSERT INTO processos(sistema,numero,presente) VALUES('eproc',?,1)", (casos[0].numero,))[0]
        assert apoio.estranho().post(LOTE + "/previa", json={"ids": ids}).status_code == 401
        previa = equipe.post(LOTE + "/previa", json={"ids": [*ids, eid, ids[0]]}).json()
        assert [i["id"] for i in previa["itens"]] == [*ids, eid] and previa["certificado"] is None
        assert "Projudi" in previa["itens"][-1]["motivo"] and "peça pronta" in previa["itens"][-2]["motivo"]

        cert, _ = certificado_teste()
        admin.put("/api/config/certificado", json=cert).raise_for_status()
        previa = equipe.post(LOTE + "/previa", json={"ids": ids}).json()
        prontos = [i for i in previa["itens"] if "motivo" not in i]
        assert [i["id"] for i in prontos] == ids[:3] and sum(len(i["arquivos"]) for i in prontos) == 4
        assert [i["tipo"] for i in prontos[:2]] == ["alvara", "cancelamento_audiencia"]
        assert db.um("SELECT COUNT(*) AS n FROM protocolos_projudi")["n"] == 0
        # O tipo e a urgência são escolhidos na confirmação; a versão do terceiro muda antes do envio.
        pedido = {"digital": previa["certificado"]["digital"],
                  "itens": [{"id": i["id"], "versao": i["versao"], "assinatura": i["assinatura"], "tipo": tipo, "urgente": urgente}
                            for i, tipo, urgente in zip(prontos, ("alvara", "manifestacao", "alvara"), (False, True, False))]}
        casos[1].lidas_parciais = {1}
        db.executar("UPDATE processos SET versao=versao+1 WHERE id=?", (ids[2],))
        assert equipe.post(LOTE, json={**pedido, "itens": pedido["itens"] * 2}).status_code == 400
        resposta = equipe.post(LOTE, json=pedido)
        assert resposta.status_code == 202
        resultado = resposta.json()
        assert resultado["enfileirados"] == ids[:2] and [i["id"] for i in resultado["recusados"]] == ids[2:3]
        assert "A intimação ou a versão da peça mudou" in resultado["recusados"][0]["motivo"]
        for pid, caso in zip(ids[:2], casos):
            d = aguardar(equipe, f"/api/processos/{pid}")
            assert d["protocolo"] == caso.recibo, (d.get("mensagem"), d.get("protocolos"))
            assert caso.aberturas == caso.conclusoes == 1
        assert casos[0].tipos == [protocolo.TIPOS["alvara"]] * 2
        assert casos[1].tipos == [protocolo.TIPOS["manifestacao"]]
        assert casos[0].urgencias == ["0"] and casos[1].urgencias == ["1"]
        assert all(c.selecoes == [["1", "2"]] for c in casos[:2])
        assert not any(c.aberturas or c.conclusoes for c in casos[2:])
        fila = {i["id"] for i in equipe.get("/api/fila?sistema=projudi").json()["itens"]}
        for pid in ids[:2]:
            # Intimação cumprida (petição protocolada) sai da lista, com todas as linhas do processo.
            assert pid not in fila
        repetido = equipe.post(LOTE, json=pedido).json()
        assert not repetido["enfileirados"] and len(repetido["recusados"]) == 3
        assert db.um("SELECT COUNT(*) AS n FROM protocolos_projudi")["n"] == 2
    finally:
        nav.executar("sair")
    print("Lote Projudi: seleção, confirmação, alteração de versão, tipos, PDFs e recibos por processo verificados.")


if __name__ == "__main__":
    main_teste()
