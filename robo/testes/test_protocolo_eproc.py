"""Peticionamento via aplicativo e eproc simulados, sem conexão de rede com o tribunal."""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import hashlib
import io
import json
import os
import re
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright
from pypdf import PdfWriter

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
TEMP = TemporaryDirectory()
os.environ["VIAJUD_DADOS"] = TEMP.name
from app import db, eproc, pipeline, sistemas
from app.config import SAIDA, TRABALHO

PROXY = {"server": "http://127.0.0.1:9"}
ORIGEM = "https://eproc1g.tjpr.jus.br"
DIA = "12/11/2026 16:14:15"
FORM = """
<form id="frmProcessoLista" action="?acao=protocolar&caso=CASO" method="post">
<table id="tbInfoProcesso"><tr><td>Número do processo</td><td>NUMERO</td></tr></table>
<input type="hidden" id="hdnTxtNumProcesso" value="NUMERO"><input type="hidden" id="hdnEvento">
<input type="hidden" id="hdnEventoPrazoObrigatorio" value="N"><input type="hidden" id="hdnDocumentoProibido" value="N">
<input type="hidden" id="hdnNumDocumentos" value="0"><input type="hidden" id="prazoFinal" name="prazos">
<input type="hidden" id="documentosFinais" name="documentos">
<input id="txtEvento" name="evento"><button type="button" id="lblListarEvento">Listar Todos</button><div id="divInfraAjaxtxtEvento"></div>
<div id="divExibeLoading" hidden></div><div id="prazos"></div>
<button type="button" id="lblAdicionarDocumento">Adicionar mais Documentos</button><div id="documentos"></div>
<button type="button" id="btnEnviarArquivos">Confirmar seleção de documentos</button>
<table id="tbDocumentosCadastradas"><tr><th>Seq</th><th>Formato</th><th>Nome Documento</th><th>Tamanho</th><th>Tipo Documento</th>
<th>Sigilo</th></tr></table><button type="submit">Peticionar</button>
<button type="button" onclick="alert('Inesperado')">Assinar com Certificado Digital</button></form>
<script>
const el=id=>document.getElementById(id);
let qtd=0;
function menu(campo,opcoes,selecionar){
  const div=el('divInfraAjax'+campo); div.replaceChildren(); div.hidden=false;
  for(const op of opcoes){
    const b=document.createElement('button');b.type='button';b.textContent=op;
    b.onclick=()=>{el(campo).value=op;div.hidden=true;selecionar(op);};div.append(b);
  }
}
el('lblListarEvento').onclick=()=>menu('txtEvento',['PETIÇÃO','PETIÇÃO - JUNTADA DE DOCUMENTO','EMBARGOS DE DECLARAÇÃO'],async evento=>{
  el('hdnEvento').value='3';el('divExibeLoading').hidden=false;
  await fetch('?acao_ajax=preparar_movimentacao&caso=CASO',{method:'POST'});
  el('prazos').innerHTML=evento!=='PETIÇÃO - JUNTADA DE DOCUMENTO'?`<fieldset id="fldPrazo">
  <label><input type="checkbox" name="selPrazo[]" value="6" checked>Intimação (DIA) - Ref. Evento 6 - Parte</label>
  <label><input type="checkbox" name="selPrazo[]" value="2" checked>Intimação (01/01/2026 11:10:00) - Ref. Evento 2 - Outra parte</label></fieldset>`:'';
  el('divExibeLoading').hidden=true;
});
function adicionar(){
  const i=++qtd;const g=document.createElement('fieldset');g.id='fldInfDocumento'+i;
  g.innerHTML=`<input type="file"><input type="hidden" id="fleArquivo_${i}"><input id="txtTipo_${i}">
    <button type="button" id="lblListarTipo_${i}">Listar todos</button><div id="divInfraAjaxtxtTipo_${i}"></div>
    <input type="hidden" id="selTipoArquivo_${i}">
    <select id="selIdSigilo_${i}"><option value="0">Sem Sigilo (Nível 0)</option><option value="1">Segredo de Justiça (Nível 1)</option></select>
    <input id="txtObservacao_${i}">`;
  el('documentos').append(g);
  g.querySelector('[type=file]').onchange=e=>el('fleArquivo_'+i).value=e.target.files[0].name;
  el('lblListarTipo_'+i).onclick=()=>menu('txtTipo_'+i,[...(el('txtEvento').value==='EMBARGOS DE DECLARAÇÃO'?['EMBARGOS DE DECLARAÇÃO']:[]),'PETIÇÃO','CÁLCULOS','COMPROVANTES','CONTRATO SOCIAL','OUTROS'],
    op=>el('selTipoArquivo_'+i).value=({'EMBARGOS DE DECLARAÇÃO':'46','PETIÇÃO':'3','CÁLCULOS':'4','COMPROVANTES':'5','CONTRATO SOCIAL':'6','OUTROS':'11'})[op]);
}
adicionar();el('lblAdicionarDocumento').onclick=adicionar;
function inserir(d) {
  const tr=el('tbDocumentosCadastradas').insertRow();
  tr.id=d.id;
  for(const txt of [1,'PDF','',d.bytes+' bytes',d.tipo,d.sigilo,'','','','']) tr.insertCell().textContent=txt;
  const a=document.createElement('a'); a.href='?acao=acessar_documento&caso=CASO&doc='+d.id;
  a.textContent=d.nome.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('_',' ');
  const vinculo=document.createElement('b');vinculo.textContent='associado ao processo '+(d.processo || 'NUMERO');
  tr.cells[2].append(a,vinculo);
  for(const [id,val] of [['hdnDoc',d.id],['hdnTipoArquivo_'+d.id,d.tipo],['hdnSigiloArquivo_'+d.id,d.sigilo],['hdnObsArquivo_'+d.id,d.obs||'']]){
    const h=document.createElement('input'); h.type='hidden';h.id=id;h.value=val;
    if(id==='hdnDoc') h.name=id;
    tr.append(h);
  }
  const remover=document.createElement('a');remover.className='btnExcluirDocumento';remover.textContent='Excluir Documento';
  remover.href='#';remover.onclick=async ev=>{
    ev.preventDefault();
    if(!confirm('Confirma exclusão do Documento "'+a.textContent+'"?')) return;
    const r=await fetch('?acao_ajax=excluir_documento_anexo&caso=CASO',{method:'POST',body:d.id});
    if(r.ok){tr.remove();el('hdnNumDocumentos').value=document.querySelectorAll('[name=hdnDoc]').length;}
  };
  tr.cells[9].append(remover);el('hdnNumDocumentos').value=document.querySelectorAll('[name=hdnDoc]').length;
}
for(const d of PENDENTES) inserir(d);
el('btnEnviarArquivos').onclick=async()=>{
  for(let i=1;i<=qtd;i++){
    const file=el('fldInfDocumento'+i).querySelector('[type=file]').files[0];
    const t=el('selTipoArquivo_'+i).value,s=el('selIdSigilo_'+i).value;
    const o=encodeURIComponent(el('txtObservacao_'+i).value);
    const r=await fetch('?acao=teste_upload&caso=CASO&tipo='+t+'&sigilo='+s+'&obs='+o+'&nome='+encodeURIComponent(file.name),{method:'POST',body:file});
    inserir(await r.json());
  }
};
el('frmProcessoLista').onsubmit=()=>{
  el('documentosFinais').value=[...document.querySelectorAll('[name=hdnDoc]')].map(e=>e.value).join(',');
  el('prazoFinal').value=[...document.querySelectorAll('[name="selPrazo[]"]:checked')].map(c=>c.value).join(',');
};
</script>
"""


def pdf(largura):
    f = io.BytesIO()
    w = PdfWriter()
    w.add_blank_page(width=largura, height=300)
    w.write(f)
    return f.getvalue()


def criar_caso(n, com_calculo=False, juntada=False, pendente=False, abriu_sozinho=False):
    numero = f"{n:07d}-11.2026.8.16.0001"
    prazo = {"juizo": "CAS15VJ01", "evento": "Intimação", "data_envio": DIA, "inicio_prazo": "", "final_prazo": ""}
    if abriu_sozinho:        # DJEN: o prazo abriu depois da coleta, e os autos coletados ainda dizem "AGUARD. ABERTURA"
        prazo.update(inicio_prazo="24/11/2026 00:00:00", final_prazo="15/12/2026 23:59:59", situacao="cumprimento")
    if pendente:
        prazo.update(inicio_prazo="Aguarda publicação no DJEN", situacao="ciencia")
    url = f"{ORIGEM}/eproc/controlador.php?acao=processo_selecionar&caso={n}"
    origem = {"numero": numero, "url": url, "intimacoes": [prazo]}
    pasta = TRABALHO / str(n)
    pasta.mkdir()
    status = "Status:AGUARD. ABERTURA" if pendente or abriu_sozinho else "Status:ABERTO"
    pac = {"numero": numero, "intimacoes": [prazo], "eventos": [{"seq": 6, "data": DIA, "descricao": f"Intimação {status}"}]}
    (pasta / "pacote.json").write_text(json.dumps(pac))
    saida = SAIDA / str(n)
    saida.mkdir()
    arquivos = []
    for i, nome in enumerate(["Peça.pdf", "Cálculo.pdf"] if com_calculo else ["Peça.pdf"]):
        (saida / nome).write_bytes(pdf(100+n+i))
        arquivos.append({"nome": nome, "tipo": ("peca_pdf", "calculo_pdf")[i], "caminho": f"{n}/{nome}"})
    ass = pipeline.assinatura([prazo], "eproc")
    resultado = {"providencia": "Juntada de documentos" if juntada else "Manifestação sobre nomeação",
                 "documentos_anexar": ["Contrato social"] if juntada else []}
    pid = db.executar("""INSERT INTO processos(sistema,numero,arquivos,resultado,dados,assinatura,assinatura_gerada,
       pasta,status,versao) VALUES('eproc',?,?,?,?,?,?,?,'concluido',1)""",
       (numero, db.json_texto(arquivos), db.json_texto(resultado), db.json_texto(origem), ass, ass, str(pasta)))[0]
    return {"pid": pid, "origem": origem, "uploads": [], "envios": [], "perder": False, "estranho": False,
            "pendentes": {}, "pdfs": {}, "publicados": [], "removidos": [], "pendente": pendente, "aberto": False}


URL_PENDENTES = f"{ORIGEM}/eproc/controlador.php?acao=citacao_intimacao_pendente_listar&hash=abc"
ESTRANHO = "0000099-11.2026.8.16.0001"     # outro processo da lista de pendentes, já marcado: não pode ser aberto
# Como a página real do TJPR (23/11/2026): a barra com "Abrir Prazo" aparece no alto e no fim da lista (mesmo id), as
# caixas atualizam #hdnInfraItensSelecionados e o botão envia o formulário para preparar_processo_citado, sem confirmação.
PAGINA_PENDENTES = """<h1>Processos pendentes de citação/intimação</h1>
<form id="frmCompetenciaLista" method="post" action="?acao=citacao_intimacao_pendente_listar&hash=abc">
<input type="hidden" id="hdnInfraItensSelecionados" name="hdnInfraItensSelecionados" value="">BOTAO
<table class="infraTable"><tr><th><input type="checkbox" id="chkTudo" CHECAR_TUDO></th><th>Processo</th><th>Evento</th>
<th>Data de envio</th><th>Início do prazo</th></tr>LINHAS</table>BOTAO</form>
<script>
const atualizar=()=>{document.getElementById('hdnInfraItensSelecionados').value=[...document.querySelectorAll('.infraCheckbox')]
  .filter(c=>c.checked).map(c=>c.value).join(',');};
document.querySelectorAll('.infraCheckbox').forEach(c=>c.onclick=atualizar);
document.getElementById('chkTudo').onclick=e=>{document.querySelectorAll('.infraCheckbox').forEach(c=>{c.checked=e.target.checked;});atualizar();};
atualizar();
function acaoAbrirPrazo(){
  if(document.getElementById('hdnInfraItensSelecionados').value==''){alert('Marque algum processo para realizar esta operação.');return false;}
  const f=document.getElementById('frmCompetenciaLista');f.action='?acao=preparar_processo_citado&hash=abc';f.submit();
}
</script>"""
BOTAO_ABRIR = '<button type="button" id="btnAbrirPrazo" value="Abrir Prazo" onclick="acaoAbrirPrazo();">Abrir Prazo</button>'


def linha_pendente(valor, numero, marcada=False):
    return (f'<tr><td><input class="infraCheckbox" type="checkbox" name="chkInfraItem{valor}" value="{valor}|x{valor}"'
            f'{" checked" if marcada else ""}></td>'
            f'<td><a href="?acao=processo_selecionar&caso={valor}">{numero}</a></td><td>Intimação</td><td>{DIA}</td>'
            '<td>Aguarda publicação no DJEN</td></tr>')


def preparar_pdf(c, id_doc, nome, conteudo, tipo="3", sigilo="0"):
    d = {"id": id_doc, "nome": nome, "tipo": tipo, "sigilo": sigilo, "bytes": len(conteudo)}
    c["pendentes"][id_doc] = d
    c["pdfs"][id_doc] = conteudo
    return d


def principal():
    db.iniciar()
    apoio.cadastrar_acessos()
    cliente = apoio.cliente("Equipe", admin=True)
    casos = {str(n): criar_caso(n, n in (1,6,15), n == 2, 10 <= n <= 12, n == 13) for n in range(1, 20)}
    lista_pendentes = {"botao": True, "aberturas": [], "nao_apto": False}
    preparar_pdf(casos["6"], "900", "Peça.pdf", pdf(106))
    preparar_pdf(casos["15"], "901", "Peça.pdf", pdf(115), tipo="5")      # de uma tentativa anterior, com outro tipo
    preparar_pdf(casos["15"], "902", "Cálculo.pdf", pdf(116), tipo="4")
    for n in (7,8,9):
        nome = "Peça.pdf" if n == 9 else "Petição_antiga_v1.pdf"
        antigo = SAIDA / str(n) / "anterior" / nome
        antigo.parent.mkdir()
        antigo.write_bytes(pdf(140))
        arq = {"nome": nome, "tipo":"peca_pdf", "caminho": antigo.relative_to(SAIDA).as_posix()}
        db.executar("INSERT INTO versoes(processo_id,versao,arquivos) VALUES(?,1,?)", (n, db.json_texto([arq])))
        db.executar("UPDATE processos SET versao=2 WHERE id=?", (n,))
        preparar_pdf(casos[str(n)], "901", nome, pdf(141) if n == 8 else pdf(140))
    nav = sistemas.navegador("eproc")

    def tribunal(route):
        req = route.request
        u = urlsplit(req.url)
        assert u.netloc == sistemas.HOSTS["eproc"]
        q = parse_qs(u.query)
        if q.get("acao") == ["citacao_intimacao_pendente_listar"]:
            assert req.method == "GET"
            linhas = [linha_pendente(n, c["origem"]["numero"]) for n, c in casos.items() if c["pendente"] and not c["aberto"]]
            linhas.append(linha_pendente("99", ESTRANHO, marcada=True))
            botao = BOTAO_ABRIR if lista_pendentes["botao"] else ''
            html = PAGINA_PENDENTES.replace("LINHAS", "".join(linhas)).replace("BOTAO", botao).replace("CHECAR_TUDO", "checked")
            return route.fulfill(content_type="text/html; charset=utf-8", body=html)
        if q.get("acao") == ["preparar_processo_citado"]:
            assert req.method == "POST"
            campos = parse_qs(req.post_data or "")
            marcados = [v.split("|")[0] for v in campos["hdnInfraItensSelecionados"][0].split(",")]
            assert sorted(marcados) == sorted(v.split("|")[0] for k, vs in campos.items() if k.startswith("chkInfraItem") for v in vs)
            lista_pendentes["aberturas"].append(marcados)
            if lista_pendentes["nao_apto"]:      # resposta real do TJPR para intimação pelo DJEN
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
        if acao == "preparar_movimentacao":
            return route.fulfill(body="<resultado/>")
        if acao == "teste_upload":
            c["uploads"].append((req.post_data_buffer, q["tipo"][0], q["sigilo"][0]))
            c.setdefault("obs", []).append(q.get("obs", [""])[0])
            d = preparar_pdf(c, str(111 + len(c["uploads"])), q["nome"][0], req.post_data_buffer, q["tipo"][0], q["sigilo"][0])
            d["obs"] = q.get("obs", [""])[0]            # como no eproc: a descrição volta na linha do PDF
            return route.fulfill(json=d)
        if acao == "acessar_documento":
            assert req.method == "GET"
            return route.fulfill(content_type="application/pdf", body=c["pdfs"][q["doc"][0]])
        if acao == "excluir_documento_anexo":
            assert req.method == "POST" and (caso_id, req.post_data) in (("19","112"), ("7","901"), ("9","901"), ("15","901"), ("15","902"))
            c["removidos"].append(c["pendentes"].pop(req.post_data))
            return route.fulfill(body="ok")
        if acao == "processo_movimento_consultar":
            html = FORM.replace("CASO", caso_id).replace("NUMERO", numero).replace("DIA", DIA).replace("PENDENTES", json.dumps(list(c["pendentes"].values())))
            if c.get("sem_prazo"):          # o formulário não lista o prazo ainda não aberto
                html = re.sub(r'<label><input type="checkbox" name="selPrazo\[\]" value="6".*?</label>', '', html)
            if c.get("pergunta"):           # validação do eproc antes do envio, com um aviso que o app não conhece
                html = html.replace("el('frmProcessoLista').onsubmit=()=>{", "el('frmProcessoLista').onsubmit=()=>{ if(!confirm('Há audiência designada. Deseja continuar?')) return false;")
            if c["estranho"]:
                html = html.replace('<table id="tbDocumentosCadastradas">', '<table id="tbDocumentosCadastradas"><tr><td><input name="hdnDoc" value="999"></td></tr>')
        elif acao in ("processo_selecionar", "protocolar"):
            if acao == "protocolar":
                assert req.method == "POST"
                c["envios"].append(parse_qs(req.post_data, keep_blank_values=True))
                if c.get("recusa"):         # o eproc recebe o formulário, não efetiva o ato e mantém os PDFs na seleção
                    c["envios"].pop()
                    return route.fulfill(content_type="text/html; charset=utf-8", body=c["recusa"])
                c["publicados"] = c["envios"][-1]["documentos"][0].split(",")
                assert c["publicados"] == list(c["pendentes"])
                c["pendentes"].clear()
                if caso_id == "5":
                    c["pdfs"]["800"] = c["pdfs"][c["publicados"][0]]
                    c["publicados"] = ["800"]
            evento = ""
            if c["envios"] and not c["perder"]:
                docs = "".join(f'<a href="?acao=acessar_documento&caso={caso_id}&doc={id_doc}">DOC</a>' for id_doc in c["publicados"])
                seq = 8 + len(c["envios"])
                evento = f'<tr id="trEvento{seq}"><td>{seq}</td><td></td><td>PETIÇÃO</td><td></td><td>{docs}</td></tr>'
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
        if not c["pendente"]:
            return c["origem"]
        situacao = {"situacao": "cumprimento", "inicio_prazo": "24/11/2026 00:00:00", "final_prazo": "15/12/2026 23:59:59",
                    "juizo": "CAS15VJ01 - outra grafia"} \
            if c["aberto"] else {}
        return {**c["origem"], "intimacoes": [{**a, **situacao} for a in c["origem"]["intimacoes"]]}
    nav._listar = lambda opcoes=None: {"processos": [listado(c) for c in casos.values()], "pendentes_url": URL_PENDENTES}
    nav.executar("simular")

    def aguardar(n):
        fim = time.monotonic() + 25
        while time.monotonic() < fim:
            r = db.um("SELECT * FROM protocolos_eproc WHERE processo_id=? ORDER BY id DESC", (n,))
            if r and r["estado"] not in ("preparando", "enviando"):
                return r
            time.sleep(.03)
        raise AssertionError(r and r["mensagem"])

    url_previa = "/api/fila/eproc/protocolos/previa"
    def previa(n):
        return cliente.post(url_previa, json={"ids": [n]}).json()["itens"][0]
    def pedido(item):
        return {"confirmar": True, "assinatura": item["assinatura"], "versao": item["versao"], "evento": item["evento"],
                "prazos": [6], "anexos": [], "gerados": [{k: a[k] for k in ("nome", "sha256", "tipo")} | {"sigilo":"Padrão do eproc"} for a in item["gerados"]]}
    def enviar(n, dados, *anexos):
        return cliente.post(f"/api/processos/{n}/eproc/protocolar", files=[
            ("pedido", (None, json.dumps(dados))), *(("anexos", (nome, conteudo, "application/pdf")) for nome, conteudo in anexos)])

    try:
        assert apoio.estranho().post(url_previa, json={"ids":[1]}).status_code == 401
        p1 = pedido(previa(1))
        assert enviar(1, {**p1, "versao": 0}).status_code == 409
        assert enviar(1, {**p1, "evento": "RENÚNCIA AO PRAZO"}).status_code == 409
        assert enviar(1, {**p1, "prazos":[5]}).status_code == 409
        assert enviar(1, {**p1, "confirmar":False}).status_code == 409
        errado = {**p1, "gerados": [dict(d, sha256="0"*64) for d in p1["gerados"]]}
        assert enviar(1, errado).status_code == 409
        assert enviar(2, pedido(previa(2))).status_code == 409
        # A peça e o cálculo encerram o prazo; a juntada, com um PDF do computador, deixa o prazo em aberto.
        i2 = previa(2)
        assert i2["evento"] == "PETIÇÃO - JUNTADA DE DOCUMENTO" and len(p1["gerados"]) == 2 and len(i2["gerados"]) == 1
        p2 = {**pedido(i2), "prazos": [], "conferencia_anexos": "incluidos",
              "anexos": [{"nome": "Contrato.pdf", "tipo": "OUTROS", "sigilo": "Segredo de Justiça (Nível 1)",
                          "observacao": "Contrato social da empresa"}]}
        contrato = ("Contrato.pdf", pdf(222))
        assert enviar(2, p2).status_code == 409                                    # o PDF anunciado não veio
        for campo, valor in (("tipo", "CONTRATO SOCIAL"), ("observacao", "")):     # do computador: OUTROS, com descrição
            assert enviar(2, {**p2, "anexos": [{**p2["anexos"][0], campo: valor}]}, contrato).status_code == 409
        assert not any(c["uploads"] or c["envios"] for c in casos.values())
        assert enviar(1, p1).status_code == 202 and enviar(2, p2, contrato).status_code == 202
        for n in (1,2):
            r = aguardar(n)
            assert r["estado"] == "cumprido" and r["recibo"] == "Evento 9", (n,r["mensagem"])
            d = cliente.get(f"/api/processos/{n}").json()
            assert d["protocolo"] == "Evento 9" and d["protocolos"][0]["documentos"][0]["nome"] == "Peça.pdf"
        assert casos["1"]["envios"][0]["prazos"] == ["6"]
        assert casos["2"]["envios"][0]["prazos"] == [""]
        assert casos["2"]["envios"][0]["evento"] == ["PETIÇÃO - JUNTADA DE DOCUMENTO"]
        assert casos["1"]["uploads"] == [(pdf(101),"3","0"),(pdf(102),"4","0")]
        assert casos["2"]["uploads"] == [(pdf(102),"3","0"),(pdf(222),"11","1")]
        assert casos["2"]["obs"] == ["", "Contrato social da empresa"]
        assert enviar(1,p1).status_code == 409
        # Petição protocolada: o processo sai da lista (o histórico fica na página do processo).
        assert not {1, 2} & {i["id"] for i in cliente.get("/api/fila?sistema=eproc").json()["itens"]}
        antigo = pedido(previa(7))
        assert enviar(7, antigo).status_code == 202 and aguardar(7)["estado"] == "falhou"
        # Sem autorizar a troca do PDF da versão anterior, nada muda; com a troca marcada, ele sai e a peça atual entra.
        url = "/api/processos/7/eproc/opcoes"
        [doc] = cliente.post(url, json={k: antigo[k] for k in ("evento", "assinatura", "versao")}).json()["pendentes"]
        assert doc["versao"] == 1
        assert not casos["7"]["envios"] and not casos["7"]["removidos"] and not casos["7"]["uploads"]
        assert enviar(7, {**pedido(previa(7)), "substituir": [{k: doc[k] for k in ("id", "sha256", "nome", "versao")}]}).status_code == 202
        assert aguardar(7)["recibo"] == "Evento 9"
        assert casos["7"]["publicados"] == ["112"] and [d["id"] for d in casos["7"]["removidos"]] == ["901"]
        assert not lista_pendentes["aberturas"] and not casos["10"]["envios"]
        p3 = pedido(previa(3))
        casos["3"]["perder"] = True
        assert enviar(3,p3).status_code == 202
        r = aguardar(3)
        assert r["estado"] == "incerto" and not r["recibo"]
        assert enviar(3,p3).status_code == 409 and len(casos["3"]["envios"]) == 1
        conferir = f'/api/processos/3/protocolos/{r["id"]}/conferir'
        assert cliente.post(conferir,json={"confirmacao":"abc"}).status_code == 400
        assert cliente.post(conferir,json={"confirmacao":"Evento 11"}).is_success
        assert cliente.get("/api/processos/3").json()["protocolo"] == "Evento 11"
        casos["4"]["estranho"] = True
        assert enviar(4,pedido(previa(4))).status_code == 202
        assert aguardar(4)["estado"] == "falhou" and not casos["4"]["uploads"] and not casos["4"]["envios"]
        p5 = pedido(previa(5))
        assert cliente.post("/api/processos/5/protocolar", json=p5).status_code == 202
        assert aguardar(5)["recibo"] == "Evento 9"
        assert enviar(6,pedido(previa(6))).status_code == 202 and aguardar(6)["recibo"] == "Evento 9"
        assert casos["6"]["uploads"] == [(pdf(107),"4","0")] and casos["6"]["publicados"] == ["900","112"]
        # A consulta do evento (só leitura) abre o processo pelo link guardado, sem reler as listas do tribunal.
        listagens = []
        listar_original = nav._listar
        import inspect
        # Só as leituras pedidas pela consulta (a atualização automática da fila também lê, em paralelo).
        nav._listar = lambda opcoes=None: (listagens.append(1) if any(f.function == "consultar_opcoes" for f in inspect.stack())
                                           else None, listar_original(opcoes))[1]
        for n in (8,9):
            plano = pedido(previa(n))
            url = f"/api/processos/{n}/eproc/opcoes"
            campos = {k:plano[k] for k in ("evento","assinatura","versao")}
            [doc] = cliente.post(url, json=campos).json()["pendentes"]
            assert not listagens, "a consulta releu as listas do tribunal"
            if n == 9:
                # Link guardado que não abre mais (sessão nova): relê as listas e consulta pelo link novo.
                dados = json.loads(db.um("SELECT dados FROM processos WHERE id=9")["dados"])
                db.executar("UPDATE processos SET dados=? WHERE id=9",
                            (json.dumps({**dados, "url": dados["url"].replace("caso=9", "caso=8")}),))
                [doc] = cliente.post(url, json=campos).json()["pendentes"]
                assert listagens == [1]
                db.executar("UPDATE processos SET dados=? WHERE id=9", (json.dumps(dados),))
                listagens.clear()
            if n == 8:
                assert doc["versao"] is None
                assert enviar(n,{**plano,"substituir":[{**doc,"versao":1}]}).status_code == 409
                doc.update(sha256=hashlib.sha256(pdf(140)).hexdigest(),versao=1)
            else:
                assert doc["versao"] == 1
            assert enviar(n,{**plano,"substituir":[doc]}).status_code == 202
            r = aguardar(n)
            if n == 8:
                assert r["estado"] == "falhou" and not casos["8"]["uploads"] and not casos["8"]["removidos"] and not casos["8"]["envios"]
            else:
                assert r["recibo"] == "Evento 9" and casos["9"]["publicados"] == ["112"] and len(casos["9"]["removidos"]) == 1
        # Intimação pendente: "Abrir Prazo" só deste processo (desmarca as demais) e depois a petição.
        item = previa(10)
        assert item["abrir"] and item["prazos"] == [{"seq": 6, "ato": "Intimação", "data": DIA, "fim": "", "pendente": True}], item
        assert enviar(10, pedido(item)).status_code == 202
        r = aguardar(10)
        assert r["estado"] == "cumprido" and r["recibo"] == "Evento 9" and r["ciencia"] == 1, r["mensagem"]
        assert lista_pendentes["aberturas"] == [["10"]] and not casos["11"]["aberto"]
        assert casos["10"]["envios"][0]["prazos"] == ["6"]
        p10 = pipeline.carregar(casos["10"]["pid"])
        assert [a["situacao"] for a in json.loads(p10["dados"])["intimacoes"]] == ["cumprimento"]
        assert p10["assinatura"] == item["assinatura"]
        # Sem "Abrir Prazo" (ex.: intimação pelo DJEN): nada é aberto nem protocolado, e a página fica no diagnóstico.
        lista_pendentes["botao"] = False
        assert enviar(11, pedido(previa(11))).status_code == 202
        r = aguardar(11)
        assert r["estado"] == "falhou" and "Abrir Prazo" in r["mensagem"] and not r["ciencia"], r["mensagem"]
        assert not casos["11"]["envios"] and not casos["11"]["uploads"] and len(lista_pendentes["aberturas"]) == 1
        from app.config import DIAGNOSTICO
        assert list(DIAGNOSTICO.glob("eproc_*_pendentes.html"))
        # "Nenhum prazo apto para abertura" (DJEN): protocola sem abrir; o prazo fora do formulário fica sem encerrar.
        lista_pendentes.update(botao=True, nao_apto=True)
        casos["12"]["sem_prazo"] = True
        assert enviar(12, pedido(previa(12))).status_code == 202
        r = aguardar(12)
        assert r["estado"] == "cumprido" and r["recibo"] == "Evento 9" and not r["ciencia"], r["mensagem"]
        assert "não permitiu abrir o prazo" in r["mensagem"] and lista_pendentes["aberturas"][-1] == ["12"]
        assert not casos["12"]["aberto"] and casos["12"]["envios"][0]["prazos"] == [""]
        assert json.loads(pipeline.carregar(casos["12"]["pid"])["dados"])["intimacoes"][0]["situacao"] == "ciencia"
        # O registro não diz que encerrou o prazo que o formulário não mostrou.
        assert r["prazos"] == "[]" and "evento 6, que continua sem encerrar" in r["mensagem"], (r["prazos"], r["mensagem"])
        # A leitura seguinte ainda traz a intimação: cabe outra petição, de uma versão nova, e a primeira fica no histórico.
        assert "Já existe protocolo" in previa(12)["motivo"]
        db.executar("INSERT INTO listas(sistema, atualizado_em) VALUES('eproc', '2099-01-01 00:00:00')")
        assert "já foi protocolada (Evento 9)" in previa(12)["motivo"]
        db.executar("UPDATE processos SET versao=2 WHERE id=12")
        casos["12"].update(aberto=True, sem_prazo=False)
        item = previa(12)
        assert item["ja_protocolada"] == "Evento 9" and not previa(13).get("ja_protocolada"), item
        assert enviar(12, pedido(item)).status_code == 202
        segunda = aguardar(12)
        assert segunda["recibo"] == "Evento 10" and casos["12"]["envios"][1]["prazos"] == ["6"], segunda["mensagem"]
        primeira = db.um("SELECT * FROM protocolos_eproc WHERE id=?", (r["id"],))
        assert primeira["recibo"] == "Evento 9" and primeira["versao"] == 1 and segunda["versao"] == 2
        assert primeira["assinatura"] != segunda["assinatura"] == item["assinatura"]
        assert all(list((eproc.PASTA / p["pasta"]).glob("*.pdf")) for p in (primeira, segunda))
        db.executar("DELETE FROM listas")
        assert [a["seq"] for a in json.loads(aguardar(10)["prazos"])] == [6]
        # Prazo que abriu sozinho depois da coleta: continua identificado, e a petição o encerra.
        item = previa(13)
        assert [(a["seq"], a["pendente"]) for a in item["prazos"]] == [(6, False)] and not item["abrir"], item
        assert enviar(13, pedido(item)).status_code == 202
        r = aguardar(13)
        assert r["estado"] == "cumprido" and casos["13"]["envios"][0]["prazos"] == ["6"], r["mensagem"]
        # Aviso desconhecido no envio: a página não mandou nada, e a petição pode ser tentada de novo (não fica "a conferir").
        casos["14"]["pergunta"] = True
        assert enviar(14, pedido(previa(14))).status_code == 202
        fim = time.monotonic() + 90
        while db.um("SELECT estado FROM protocolos_eproc WHERE processo_id=14")["estado"] in ("preparando", "enviando"):
            assert time.monotonic() < fim
            time.sleep(.2)
        r = aguardar(14)
        assert r["estado"] == "falhou" and "nada foi enviado" in r["mensagem"] and "audiência" in r["mensagem"], r["mensagem"]
        assert not casos["14"]["envios"] and "motivo" not in previa(14)
        # PDF que ficou na seleção com outro tipo: sai (com os seguintes, pela ordem) e é reenviado como confirmado agora.
        assert enviar(15, pedido(previa(15))).status_code == 202
        r = aguardar(15)
        assert r["recibo"] == "Evento 9", r["mensagem"]
        assert [d["id"] for d in casos["15"]["removidos"]] == ["901", "902"]
        assert casos["15"]["uploads"] == [(pdf(115),"3","0"),(pdf(116),"4","0")] and casos["15"]["publicados"] == ["112","113"]
        # O eproc não efetiva o ato: fica "a conferir", com o que ele respondeu (na página ou num aviso) e a página guardada.
        for n, recusa in ((16, '<div id="divInfraExcecao">Evento indisponível para a fase.</div>'),
                          (17, "<script>alert('Evento indisponível para a fase.')</script>")):
            casos[str(n)]["recusa"] = recusa
            assert enviar(n, pedido(previa(n))).status_code == 202
            r = aguardar(n)
            assert r["estado"] == "incerto" and "O eproc respondeu: “Evento indisponível para a fase." in r["mensagem"], r["mensagem"]
        assert len(list(DIAGNOSTICO.glob("eproc_*_protocolo.html"))) >= 1
        # O evento exige um documento com o nome dele: a peça já vem com esse tipo, e a recusa do tribunal não fica "a conferir".
        embargos = "EMBARGOS DE DECLARAÇÃO"
        db.executar("UPDATE processos SET resultado=? WHERE id IN (18,19)", (db.json_texto({"providencia": "Opor embargos de declaração"}),))
        item = previa(18)
        assert item["evento"] == embargos and item["gerados"][0]["tipo"] == embargos, item
        o = cliente.post("/api/processos/18/eproc/opcoes", json={k: item[k] for k in ("evento", "assinatura", "versao")}).json()
        assert o["tipo_peca"] == o["tipo_exigido"] == embargos and embargos in o["tipos"], o
        o = cliente.post("/api/processos/18/eproc/opcoes", json={"evento": "PETIÇÃO", "assinatura": item["assinatura"], "versao": 1}).json()
        assert o["tipo_peca"] == "PETIÇÃO" and not o["tipo_exigido"], o
        assert enviar(18, pedido(item)).status_code == 202
        r = aguardar(18)
        assert r["recibo"] == "Evento 9" and casos["18"]["uploads"] == [(pdf(118), "46", "0")], r["mensagem"]
        # A resposta real do TJPR (22/12/2026): texto oculto, mostrado num aviso só depois que a página abre.
        casos["19"]["recusa"] = ('<form id="frmProcessoLista"></form><textarea id="txaInfraValidacao" style="display:none">O evento '
                                 'selecionado exige a juntada de um documento do tipo :\nEMBARGOS DE DECLARAÇÃO\nVerifique os eventos e '
                                 'documentos selecionados.</textarea><script>setTimeout(()=>alert(txaInfraValidacao.value),300)</script>')
        errado = pedido(previa(19))
        errado["gerados"][0]["tipo"] = "PETIÇÃO"
        assert enviar(19, errado).status_code == 202
        r = aguardar(19)
        assert r["estado"] == "falhou" and "nada foi protocolado" in r["mensagem"] and f"do tipo : {embargos}" in r["mensagem"], r["mensagem"]
        # Corrigido o tipo, a nova tentativa troca o PDF que ficou na seleção e protocola.
        casos["19"].pop("recusa")
        assert enviar(19, pedido(previa(19))).status_code == 202
        r = aguardar(19)
        assert r["recibo"] == "Evento 9" and casos["19"]["uploads"][-1][1] == "46", r["mensagem"]
        # Navegador fechado (robô reiniciado ou ocioso): a consulta reabre a sessão pela leitura das listas.
        nav._listar = lambda opcoes=None: (abrir() if nav._fechado() else None, listar_original(opcoes))[1]
        def fechar():
            nav.page.close()
            nav.browser_teste.close()
            nav.pw.stop()
            nav.pw = nav.ctx = nav.page = None
        nav._fechar_teste = fechar
        nav.executar("fechar_teste")
        casos["4"]["estranho"] = False
        plano = pedido(previa(4))
        r = cliente.post("/api/processos/4/eproc/opcoes", json={k: plano[k] for k in ("evento", "assinatura", "versao")})
        assert r.is_success and r.json()["prazos"] == [6], r.text
        print("OK: protocolo individual e em lote, PDFs pendentes, reutilização, troca autorizada de versão, recibos e conciliação.")
    finally:
        nav.executar("sair")


if __name__ == "__main__":
    principal()
