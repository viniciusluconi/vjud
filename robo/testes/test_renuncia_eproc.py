"""Renúncia ao prazo no eproc (evento "Renúncia ao Prazo", sem documentos), com aplicativo e eproc simulados."""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import json
import os
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
TEMP = TemporaryDirectory()
os.environ["VIAJUD_DADOS"] = TEMP.name
from app import db, eproc, pipeline, sistemas
from app.config import SAIDA, TRABALHO

PROXY = {"server": "http://127.0.0.1:9"}
ORIGEM = "https://eproc1g.tjpr.jus.br"
DIA = "12/11/2026 16:14:15"
# Formulário Movimentar/Peticionar: o evento de renúncia proíbe documentos e lista o prazo do evento 6.
FORM = """
<form id="frmProcessoLista" action="?acao=protocolar&caso=CASO" method="post">
<table id="tbInfoProcesso"><tr><td>Número do processo</td><td>NUMERO</td></tr></table>
<input type="hidden" id="hdnTxtNumProcesso" value="NUMERO"><input type="hidden" id="hdnEvento">
<input type="hidden" id="hdnEventoPrazoObrigatorio" value="N"><input type="hidden" id="hdnDocumentoProibido" value="N">
<input type="hidden" id="hdnNumDocumentos" value="0"><input type="hidden" id="prazoFinal" name="prazos">
<input type="hidden" id="documentosFinais" name="documentos">
<input id="txtEvento" name="evento"><button type="button" id="lblListarEvento">Listar Todos</button><div id="divInfraAjaxtxtEvento"></div>
<div id="divExibeLoading" hidden></div><div id="prazos"></div>
<table id="tbDocumentosCadastradas"><tr><th>Seq</th></tr>PENDENTES</table><button type="submit">Peticionar</button></form>
<script>
const el=id=>document.getElementById(id);
el('lblListarEvento').onclick=()=>{
  const div=el('divInfraAjaxtxtEvento'); div.replaceChildren(); div.hidden=false;
  for(const op of EVENTOS){
    const b=document.createElement('button');b.type='button';b.textContent=op;
    b.onclick=async()=>{
      el('txtEvento').value=op;div.hidden=true;el('hdnEvento').value='77';
      el('hdnDocumentoProibido').value=/RENÚNCIA/.test(op)?'S':'N';
      await fetch('?acao_ajax=preparar_movimentacao&caso=CASO',{method:'POST'});
      el('prazos').innerHTML=PRAZO;
    };
    div.append(b);
  }
};
function excluirDocumento(link,nome){
  if(!confirm('Confirma exclusão do Documento "'+nome+'"?')) return false;
  const tr=link.closest('tr'), id=tr.querySelector('[name=hdnDoc]').value;
  fetch('?acao_ajax=excluir_documento_anexo&caso=CASO&doc='+id,{method:'POST'}).then(()=>{
    tr.remove(); el('hdnNumDocumentos').value=document.querySelectorAll('[name=hdnDoc]').length;
  });
  return false;
}
el('frmProcessoLista').onsubmit=()=>{
  if(el('hdnDocumentoProibido').value==='S' && document.querySelector('[name=hdnDoc]')){
    alert('Não é possível anexar documentos a esse tipo de evento.'); return false;
  }
  if(!confirm('Confirma a movimentação do processo NUMERO?')) return false;
  el('documentosFinais').value=[...document.querySelectorAll('[name=hdnDoc]')].map(e=>e.value).join(',');
  el('prazoFinal').value=[...document.querySelectorAll('[name="selPrazo[]"]:checked')].map(c=>c.value).join(',');
};
</script>
"""
def linha_pdf(doc, nome):
    return (f'<tr><td><input type="hidden" name="hdnDoc" value="{doc}">1</td><td>PDF</td>'
            f'<td><a href="?acao=acessar_documento&doc={doc}">{nome}</a></td><td>172781 bytes</td><td>INIC</td><td>Sem Sigilo</td>'
            f"<td>16/12/2026 14:09:46</td><td><a href='#' class='btnExcluirDocumento' "
            f"onclick='return excluirDocumento(this,\"{nome}\")'>x</a></td></tr>")


PRAZO = '<label><input type="checkbox" name="selPrazo[]" value="6">Intimação (DIA) - Ref. Evento 6 - Parte</label>'
EVENTOS = ["PETIÇÃO", "CIÊNCIA, COM RENÚNCIA AO PRAZO", "RENÚNCIA AO PRAZO"]
URL_PENDENTES = f"{ORIGEM}/eproc/controlador.php?acao=citacao_intimacao_pendente_listar&hash=abc"
PAGINA_PENDENTES = """<h1>Processos pendentes de citação/intimação</h1>
<form id="frmCompetenciaLista" method="post" action="?acao=citacao_intimacao_pendente_listar&hash=abc">
<input type="hidden" id="hdnInfraItensSelecionados" name="hdnInfraItensSelecionados" value="">BOTAO
<table class="infraTable"><tr><th><input type="checkbox" id="chkTudo"></th><th>Processo</th><th>Evento</th>
<th>Data de envio</th><th>Início do prazo</th></tr>LINHAS</table></form>
<script>
const atualizar=()=>{document.getElementById('hdnInfraItensSelecionados').value=[...document.querySelectorAll('.infraCheckbox')]
  .filter(c=>c.checked).map(c=>c.value).join(',');};
document.querySelectorAll('.infraCheckbox').forEach(c=>c.onclick=atualizar);
function acaoAbrirPrazo(){
  const f=document.getElementById('frmCompetenciaLista');f.action='?acao=preparar_processo_citado&hash=abc';f.submit();
}
</script>"""
BOTAO_ABRIR = '<button type="button" id="btnAbrirPrazo" value="Abrir Prazo" onclick="acaoAbrirPrazo();">Abrir Prazo</button>'
SEM_PECA = {"gerar_peca": False, "depende_do_cliente": False, "motivo_sem_peca": "Apenas ciência da decisão."}


def criar_caso(n, status="sem_peca", resultado=SEM_PECA, pendente=False):
    numero = f"{n:07d}-11.2026.8.16.0001"
    prazo = {"evento": "Intimação", "data_envio": DIA, "inicio_prazo": "", "final_prazo": ""}
    if pendente:
        prazo.update(inicio_prazo="Aguarda publicação no DJEN", situacao="ciencia")
    url = f"{ORIGEM}/eproc/controlador.php?acao=processo_selecionar&caso={n}"
    origem = {"numero": numero, "url": url, "intimacoes": [prazo]}
    pasta = TRABALHO / str(n)
    pasta.mkdir()
    situacao = "Status:AGUARD. ABERTURA" if pendente else "Status:ABERTO"
    pac = {"numero": numero, "intimacoes": [prazo], "eventos": [{"seq": 6, "data": DIA, "descricao": f"Intimação {situacao}"}]}
    (pasta / "pacote.json").write_text(json.dumps(pac))
    (pasta / "pacote.md").write_text("autos")
    arquivos = []
    if status == "concluido":
        (SAIDA / str(n)).mkdir()
        (SAIDA / str(n) / "Peça.pdf").write_bytes(b"%PDF-1.4 teste")
        arquivos = [{"nome": "Peça.pdf", "tipo": "peca_pdf", "caminho": f"{n}/Peça.pdf"}]
    ass = pipeline.assinatura([prazo], "eproc")
    pid = db.executar("""INSERT INTO processos(sistema,numero,arquivos,resultado,dados,assinatura,assinatura_gerada,
       pasta,status,versao,presente) VALUES('eproc',?,?,?,?,?,?,?,?,1,1)""",
       (numero, db.json_texto(arquivos), db.json_texto(resultado), db.json_texto(origem), ass, ass, str(pasta), status))[0]
    return {"pid": pid, "origem": origem, "envios": [], "perder": False, "pendente": pendente, "aberto": False,
            "pdfs": {}, "excluidos": []}


def principal():
    db.iniciar()
    apoio.cadastrar_acessos()
    cliente = apoio.cliente("Equipe", admin=True)
    casos = {
        "1": criar_caso(1),                                                    # sem peça, prazo aberto
        "2": criar_caso(2, "concluido", {"gerar_peca": True, "depende_do_cliente": True}),   # peça pronta, pendência
        "3": criar_caso(3, pendente=True),                                     # intimação pendente: abre e renuncia
        "4": criar_caso(4, pendente=True),                                     # DJEN: nada é renunciado
        "5": criar_caso(5),                                                    # PDF pendente na seleção
        "6": criar_caso(6),                                                    # resposta perdida: conferir
        "7": criar_caso(7, "nova", {}),                                        # sem análise
        "8": criar_caso(8),                                                    # eproc sem o evento de renúncia
        "9": criar_caso(9, pendente=True),                                     # DJEN e o prazo fora do formulário
    }
    casos["5"]["pdfs"] = {"900": "1-Inicial.pdf", "901": "2-Procuração.pdf"}
    lista = {"nao_apto": False, "aberturas": []}
    nav = sistemas.navegador("eproc")

    def tribunal(route):
        req = route.request
        u = urlsplit(req.url)
        assert u.netloc == sistemas.HOSTS["eproc"]
        q = parse_qs(u.query)
        if q.get("acao") == ["citacao_intimacao_pendente_listar"]:
            linhas = "".join(
                f'<tr><td><input class="infraCheckbox" type="checkbox" name="chkInfraItem{n}" value="{n}|x{n}"></td>'
                f'<td><a href="?acao=processo_selecionar&caso={n}">{c["origem"]["numero"]}</a></td><td>Intimação</td>'
                f'<td>{DIA}</td><td>Aguarda publicação no DJEN</td></tr>'
                for n, c in casos.items() if c["pendente"] and not c["aberto"])
            html = PAGINA_PENDENTES.replace("LINHAS", linhas).replace("BOTAO", BOTAO_ABRIR)
            return route.fulfill(content_type="text/html; charset=utf-8", body=html)
        if q.get("acao") == ["preparar_processo_citado"]:
            campos = parse_qs(req.post_data or "")
            marcados = [v.split("|")[0] for v in campos["hdnInfraItensSelecionados"][0].split(",")]
            lista["aberturas"].append(marcados)
            if lista["nao_apto"]:
                return route.fulfill(content_type="text/html; charset=utf-8",
                                     body="<h1>Erro</h1><p>Nenhum prazo apto para abertura nos processos selecionados.</p>")
            for n in marcados:
                casos[n]["aberto"] = True
            return route.fulfill(content_type="text/html; charset=utf-8",
                                 body="<h1>Movimentação Processual em Bloco</h1><p>Movimentação realizada com sucesso.</p>")
        caso_id = q["caso"][0]
        c = casos[caso_id]
        acao = (q.get("acao") or q["acao_ajax"])[0]
        numero = c["origem"]["numero"]
        if acao == "excluir_documento_anexo":
            c["excluidos"].append(q["doc"][0])
            del c["pdfs"][q["doc"][0]]
            return route.fulfill(body="ok")
        if acao == "preparar_movimentacao":
            return route.fulfill(body="<resultado/>")
        if acao == "processo_movimento_consultar":
            eventos = ["PETIÇÃO"] if caso_id == "8" else EVENTOS
            prazo = "" if caso_id == "9" else PRAZO.replace("DIA", DIA)      # 9: o prazo não aberto não aparece
            html = (FORM.replace("CASO", caso_id).replace("NUMERO", numero)
                    .replace("PENDENTES", "".join(linha_pdf(d, nome) for d, nome in c["pdfs"].items()))
                    .replace("PRAZO", json.dumps(prazo)).replace("EVENTOS", json.dumps(eventos)))
        elif acao in ("processo_selecionar", "protocolar"):
            if acao == "protocolar":
                assert req.method == "POST"
                c["envios"].append(parse_qs(req.post_data, keep_blank_values=True))
            evento = ""
            if c["envios"] and not c["perder"]:
                nome = c["envios"][-1]["evento"][0]
                evento = f'<tr id="trEvento9"><td>9</td><td></td><td>{nome} - Refer. ao Evento: 6</td></tr>'
            html = (f'<span id="txtNumProcesso">{numero}</span><table id="tblEventos">{evento}'
                    '<tr id="trEvento6"><td>6</td><td></td><td>Intimação</td></tr></table>'
                    f'<a href="?acao=processo_movimento_consultar&caso={caso_id}">Movimentar/Peticionar</a>')
        else:
            raise AssertionError(acao)
        route.fulfill(content_type="text/html; charset=utf-8", body=html)

    def abrir():
        nav.pw = sync_playwright().start()
        nav.browser_teste = nav.pw.chromium.launch(proxy=PROXY)
        nav.ctx = nav.browser_teste.new_context()
        nav.ctx.route("**/*", tribunal)
        nav.page = nav.ctx.new_page()
    nav._simular = abrir

    def listado(c):
        if not c["pendente"] or not c["aberto"]:
            return c["origem"]
        aberto = {"situacao": "cumprimento", "inicio_prazo": "24/11/2026 00:00:00", "final_prazo": "15/12/2026 23:59:59"}
        return {**c["origem"], "intimacoes": [{**a, **aberto} for a in c["origem"]["intimacoes"]]}
    nav._listar = lambda opcoes=None: {"processos": [listado(c) for c in casos.values()], "pendentes_url": URL_PENDENTES}
    nav.executar("simular")

    def aguardar(n):
        fim = time.monotonic() + 25
        r = None
        while time.monotonic() < fim:
            r = db.um("SELECT * FROM protocolos_eproc WHERE processo_id=?", (n,))
            if r and r["estado"] not in ("preparando", "enviando"):
                return r
            time.sleep(.03)
        raise AssertionError(r and r["mensagem"])

    def previa(n):
        return cliente.post(f"/api/processos/{n}/eproc/renuncia/previa", json={}).json()

    def renunciar(n, **extra):
        p = previa(n)
        corpo = {"versao": p["versao"], "assinatura": p["assinatura"], "confirmar": True, **extra}
        return cliente.post(f"/api/processos/{n}/eproc/renunciar", json=corpo)

    def processo(n):
        return cliente.get(f"/api/processos/{n}").json()

    try:
        assert apoio.estranho().post("/api/processos/1/eproc/renuncia/previa", json={}).status_code == 401
        # Sem análise concluída: nada a renunciar.
        assert "análise concluída" in previa(7)["motivo"]
        assert not processo(7)["renuncia_eproc"]["pode"]
        assert processo(1)["renuncia_eproc"] == {"pode": True, "motivo": "", "atual": False}
        p1 = previa(1)
        assert p1["prazos"] == [{"seq": 6, "ato": "Intimação", "data": DIA, "fim": "", "pendente": False}], p1
        assert not p1["abrir"] and not p1["conferir_cliente"] and not p1["tem_peca"]
        assert p1["justificativa"] == "Apenas ciência da decisão."
        corpo = {"versao": p1["versao"], "assinatura": p1["assinatura"], "confirmar": True}
        assert cliente.post("/api/processos/1/eproc/renunciar", json={**corpo, "versao": 9}).status_code == 409
        assert cliente.post("/api/processos/1/eproc/renunciar", json={**corpo, "confirmar": False}).status_code == 409
        assert cliente.post("/api/processos/1/eproc/renunciar", json={**corpo, "extra": 1}).status_code == 422
        assert not casos["1"]["envios"]

        assert cliente.post("/api/processos/1/eproc/renunciar", json=corpo).status_code == 202
        r = aguardar(1)
        assert r["estado"] == "cumprido" and r["recibo"] == "Evento 9" and r["renuncia"] == 1, r["mensagem"]
        assert r["evento"] == "RENÚNCIA AO PRAZO" and r["documentos"] == "[]"
        [envio] = casos["1"]["envios"]
        assert envio["evento"] == ["RENÚNCIA AO PRAZO"] and envio["prazos"] == ["6"] and envio["documentos"] == [""]
        d = processo(1)
        assert d["status"] == "sem_peca" and d["protocolo"] == "Evento 9" and d["renuncia_eproc"]["atual"]
        # Renunciado: sai da lista na hora; o histórico guarda o evento e os prazos renunciados.
        assert 1 not in {i["id"] for i in cliente.get("/api/fila?sistema=eproc").json()["itens"]}
        assert [a["seq"] for a in d["protocolos"][0]["prazos"]] == [6]
        assert processo(2)["renuncia_eproc"]["pode"]           # peça pronta também pode ser renunciada
        assert cliente.post("/api/processos/1/eproc/renunciar", json=corpo).status_code == 409

        # Pendência do cliente: exige a confirmação expressa. Depois da renúncia, a peça não pode mais ser protocolada.
        p2 = previa(2)
        assert p2["conferir_cliente"] and p2["depende_do_cliente"] and p2["tem_peca"]
        assert renunciar(2).status_code == 409 and not casos["2"]["envios"]
        assert renunciar(2, confirmar_pendencia_cliente=True).status_code == 202
        assert aguardar(2)["recibo"] == "Evento 9"
        assert processo(2)["status"] == "concluido"
        motivo = cliente.post("/api/fila/eproc/protocolos/previa", json={"ids": [2]}).json()["itens"][0]["motivo"]
        assert "Já existe protocolo" in motivo

        # Intimação pendente: abre o prazo deste processo e depois renuncia.
        p3 = previa(3)
        assert p3["abrir"] and p3["prazos"][0]["pendente"]
        assert renunciar(3).status_code == 202
        r = aguardar(3)
        assert r["estado"] == "cumprido" and r["ciencia"] == 1 and r["recibo"] == "Evento 9", r["mensagem"]
        assert lista["aberturas"] == [["3"]] and casos["3"]["envios"][0]["prazos"] == ["6"]

        # DJEN: o eproc não deixa abrir; a renúncia vai por "Ciência, com Renúncia ao Prazo", com o prazo marcado.
        lista["nao_apto"] = True
        assert renunciar(4).status_code == 202
        r = aguardar(4)
        assert r["estado"] == "cumprido" and not r["ciencia"] and r["recibo"] == "Evento 9", r["mensagem"]
        assert r["evento"] == "CIÊNCIA, COM RENÚNCIA AO PRAZO" and processo(4)["status"] == "sem_peca"
        [envio] = casos["4"]["envios"]
        assert envio["evento"] == ["CIÊNCIA, COM RENÚNCIA AO PRAZO"] and envio["prazos"] == ["6"] and envio["documentos"] == [""]
        # DJEN sem o prazo no formulário: nada é enviado, a página fica no diagnóstico e dá para tentar de novo.
        assert renunciar(9).status_code == 202
        r = aguardar(9)
        assert r["estado"] == "falhou" and not r["ciencia"] and "DJEN" in r["mensagem"], r["mensagem"]
        assert not casos["9"]["envios"] and processo(9)["status"] == "sem_peca" and processo(9)["renuncia_eproc"]["pode"]
        from app.config import DIAGNOSTICO
        assert list(DIAGNOSTICO.glob("eproc_*_renuncia.html"))

        # PDFs parados na seleção do eproc: nada é enviado nem excluído, e a próxima confirmação mostra quais são.
        assert previa(5)["parados"] == [] and renunciar(5, retirar=["900"]).status_code == 409
        assert renunciar(5).status_code == 202
        r = aguardar(5)
        assert r["estado"] == "falhou" and "“1-Inicial.pdf”; “2-Procuração.pdf”" in r["mensagem"], r["mensagem"]
        assert not casos["5"]["envios"] and not casos["5"]["excluidos"]
        parados = previa(5)["parados"]
        assert parados == [{"id": d, "nome": nome, "tamanho": "172781 bytes", "enviado": "16/12/2026 14:09:46", "processo": ""}
                           for d, nome in casos["5"]["pdfs"].items()], parados
        # Só vale autorizar a lista inteira que foi mostrada.
        assert renunciar(5, retirar=["900"]).status_code == 409 and renunciar(5, retirar=["900", "999"]).status_code == 409
        # Entrou outro PDF depois da conferência: nenhum é excluído, e a lista nova espera outra confirmação.
        casos["5"]["pdfs"]["902"] = "Petição nova.pdf"
        assert renunciar(5, retirar=["900", "901"]).status_code == 202
        r = aguardar(5)
        assert r["estado"] == "falhou" and "Petição nova.pdf" in r["mensagem"], r["mensagem"]
        assert not casos["5"]["excluidos"] and not casos["5"]["envios"] and len(previa(5)["parados"]) == 3
        # Sem marcar a exclusão, a nova tentativa também não exclui nada.
        assert renunciar(5).status_code == 202
        assert aguardar(5)["estado"] == "falhou" and not casos["5"]["excluidos"] and len(previa(5)["parados"]) == 3
        # Autorizada a lista inteira, os PDFs saem antes da renúncia. Um que o usuário já excluiu no eproc não atrapalha.
        del casos["5"]["pdfs"]["902"]
        assert renunciar(5, retirar=[d["id"] for d in previa(5)["parados"]]).status_code == 202
        r = aguardar(5)
        assert r["estado"] == "cumprido" and r["recibo"] == "Evento 9" and not r["parados"], r["mensagem"]
        assert "2 PDFs parados foram retirados da seleção do eproc: “1-Inicial.pdf”; “2-Procuração.pdf”." in r["mensagem"], r["mensagem"]
        assert casos["5"]["excluidos"] == ["900", "901"] and casos["5"]["envios"][0]["documentos"] == [""]

        # O eproc não oferece o evento de renúncia (só "Ciência, com renúncia" não serve): nada é enviado.
        assert renunciar(8).status_code == 202
        r = aguardar(8)
        assert r["estado"] == "falhou" and "evento de renúncia" in r["mensagem"] and not casos["8"]["envios"]

        # Resposta perdida depois do envio: incerto, com a conferência pelo número do evento.
        casos["6"]["perder"] = True
        assert renunciar(6).status_code == 202
        r = aguardar(6)
        assert r["estado"] == "incerto" and r["mensagem"].startswith(eproc.INCERTO_RENUNCIA), r["mensagem"]
        assert processo(6)["tem_protocolo_incerto"] and not processo(6)["renuncia_eproc"]["pode"]
        conferir = f'/api/processos/6/protocolos/{r["id"]}/conferir'
        assert cliente.post(conferir, json={"confirmacao": "abc"}).status_code == 400
        assert cliente.post(conferir, json={"confirmacao": "Evento 9"}).is_success
        assert processo(6)["protocolo"] == "Evento 9"
        assert not {1, 2, 3, 4, 5, 6} & {i["id"] for i in cliente.get("/api/fila?sistema=eproc").json()["itens"]}
        print("OK: renúncia ao prazo no eproc, pendência do cliente, abertura, DJEN (ciência com renúncia), PDFs parados, "
              "evento ausente e conferência.")
    finally:
        nav.executar("sair")


if __name__ == "__main__":
    principal()
