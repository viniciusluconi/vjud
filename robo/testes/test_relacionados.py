import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import base64
import json
import sys
from pathlib import Path
from unittest.mock import patch, Mock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import relacionados as r, sistemas

proc={'numero':'1234567-80.2026.8.16.0000','sistema':'projudi','dados':json.dumps({'url':'fixture','intimacoes':[{'origem_ato':'recurso'}]})}
orig='2234567-81.2025.8.16.0001'
indice={'numero':orig,'indice':[{'id':'20.1','rotulo':'Sentença'}]}
pdf=b'%PDF-fixture'
arq={'numero':orig,'doc':{'id':'20.1','rotulo':'Sentença'},'arquivo':{'b64':base64.b64encode(pdf).decode()}}
nav=Mock(); nav.executar.side_effect=[indice,arq]
with patch.object(r.sistemas,'navegador',return_value=nav), patch.object(r.analise,'ler_pdf',return_value=('O conteúdo do PDF fictício. '*20,1)):
    assert r.indice(proc)=={**indice,'aviso':''}
    res=r.documento(proc,orig,'20.1')
    assert res['texto'].startswith('O conteúdo do PDF') and res['paginas']==1 and not res['sem_texto'] and not res['aviso']
    assert res['arquivo']['tipo']=='documento_relacionado_pdf' and (r.SAIDA/res['arquivo']['caminho']).read_bytes()==pdf
    assert 'mov 20.1' in res['arquivo']['nome'] and nav.executar.call_count==2
# Escaneado: o PDF fica guardado, mas o aviso diz que não há texto em que se apoiar.
nav=Mock(); nav.executar.return_value=arq
with patch.object(r.sistemas,'navegador',return_value=nav), patch.object(r.analise,'ler_pdf',return_value=('',2)):
    res=r.documento(proc,orig,'20.1')
    assert res['sem_texto'] and res['arquivo'] and not res['texto'] and 'mov. 20.1 · Sentença' in res['aviso']
# Outro documento, outro processo, ou o que não é PDF: nada é guardado.
for troca in ({'doc':{'id':'21.1'}},{'numero':'9999999-81.2025.8.16.0001'},{'arquivo':{'b64':base64.b64encode(b'<html>').decode()}},{'arquivo':{'b64':'!'}}):
    nav=Mock(); nav.executar.return_value={**arq,**troca}
    with patch.object(r.sistemas,'navegador',return_value=nav):
        res=r.documento(proc,orig,'20.1')
        assert res['arquivo'] is None and res['aviso'],troca
# O movimento e o número são conferidos antes de ir ao tribunal; fora do recurso do Projudi não há consulta.
nav=Mock()
with patch.object(r.sistemas,'navegador',return_value=nav):
    for numero,mov in ((orig,'20'),(orig,'20.1;x'),('123','20.1'),(proc['numero'],'20.1')):
        assert r.documento(proc,numero,mov)['arquivo'] is None
    assert r.indice({**proc,'sistema':'eproc'})=={'numero':'','indice':[],'aviso':''}
    assert nav.executar.call_count==0
nav=Mock(); nav.executar.side_effect=RuntimeError()
with patch.object(r.sistemas,'navegador',return_value=nav):
    assert 'somente leitura' in r.indice(proc)['aviso']
# Testa a mesma função de guarda aplicada às requisições do Chromium.
class Fake:
    sistema='projudi'; guarda_relacionados=True; guarda=True
    def _proibido(self,url):return sistemas.PROIBIDO_PROJUDI.search(url.split('?')[0]) is not None
    bloqueios=[]
for route,method,allowed in [('/projudi/processo.do','GET',True),('/projudi/processo/navegarProcesso.do','GET',True),('/projudi/arquivo.do','GET',True),('/projudi/processo/intimacao.do','GET',False),('/projudi/processo/peticionar.do','GET',False),('/projudi/processo.do','POST',False),('/projudi/processo/renunciar.do','GET',False)]:
    fluxo=Mock(); req=Mock(url='https://projudi.tjpr.jus.br'+route,method=method,resource_type='document')
    cls=next(c for c in vars(sistemas).values() if isinstance(c,type) and '_rota' in c.__dict__)
    cls._rota(Fake(),fluxo,req)
    assert fluxo.continue_.called is allowed and fluxo.abort.called is not allowed,route
from types import SimpleNamespace
fake=Fake(); fake.quadros_indice_relacionado={}
url='https://projudi.tjpr.jus.br/projudi/processo/navegarProcesso.do'
pai=SimpleNamespace(url=url); fr=SimpleNamespace(name='menumov',url=url,parent_frame=pai)
for quadro, dados, extra, permitido in [(fr,'dummy=null','',True),(fr,'dummy=null','',False),
        (SimpleNamespace(name='outro',url=url,parent_frame=pai),'dummy=null','',False),
        (SimpleNamespace(name='menumov',url=url,parent_frame=pai),'dummy=null&acao=escrever','',False),
        (SimpleNamespace(name='menumov',url=url,parent_frame=pai),'dummy=null','&actionType=abrir',False)]:
    fluxo=Mock(); req=Mock(url='https://projudi.tjpr.jus.br/projudi/ajaxUtils.do?_tj='+'a'*736+extra,
                           method='POST', resource_type='xhr',post_data=dados,frame=quadro)
    cls._rota(fake,fluxo,req)
    assert fluxo.continue_.called is permitido and fluxo.abort.called is not permitido
print('Consulta relacionada: PDF identificado e guardado, pedido fora do formato recusado e escrita/ciência bloqueadas.')
