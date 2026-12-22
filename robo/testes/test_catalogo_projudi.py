"""Contrato de segurança do catálogo e dos autos recursais. Não fala com tribunal."""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import json
import sys
import time
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import protocolo, projudi_protocolo as portal


def recusar(fn):
    try:
        fn()
    except (protocolo.ErroProtocolo, portal.ErroPortal):
        return
    raise AssertionError("aceitou condição que deveria ser bloqueada")


atos = [{"origem_ato": "recurso", "situacao": "cumprimento"}]
alvo = {"url": portal.ORIGEM+portal.AUTOS_2G+"?_tj=abc123", "intimacoes": atos,
        "numero": "8801234-56.2026.8.16.0001"}
assert portal.caminho_autos(alvo) == portal.AUTOS_2G
recusar(lambda: portal.caminho_autos({**alvo, "url": alvo["url"]+"&actionType=ver"}))
recusar(lambda: portal.caminho_autos({**alvo, "url": portal.ORIGEM+'/projudi/processo/intimacao.do?_tj=abc123'}))
recusar(lambda: portal.caminho_autos({**alvo, "intimacoes": [*atos, {}]}))
recusar(lambda: portal.cumprir_prazo(None, alvo, {"codigo": "123", "nome": "A"}, None, None, None, ja_lida=False))
recusar(lambda: portal.renunciar_prazo(None, alvo, atos[0], 1, None))
p = {"id": 1, "versao": 2, "assinatura": "A", "dados": json.dumps({"intimacoes": atos})}
u = {"id": 1}
now = time.monotonic()
with patch.dict(protocolo._CATALOGOS, {"t": (now+10,1,1,"A",2,{"123":"MANIFESTAÇÃO"}),
                                    "vencido": (now-1,1,1,"A",2,{"123":"MANIFESTAÇÃO"})}):
    d = {"catalogo_token":"t", "tipo":"123"}
    assert json.loads(protocolo._tipo_confirmado(p,u,d)) == {"codigo":"123", "chave":"123", "nome":"MANIFESTAÇÃO"}
    recusar(lambda: protocolo._tipo_confirmado(p,{"id":2},d))
    recusar(lambda: protocolo._tipo_confirmado({**p,"versao":3},u,d))
    recusar(lambda: protocolo._tipo_confirmado(p,u,{**d,"tipo":"456"}))
    recusar(lambda: protocolo._tipo_confirmado(p,u,{**d,"catalogo_token":"vencido"}))
    recusar(lambda: protocolo._tipo_confirmado({**p,"dados":json.dumps({"intimacoes":[{"situacao":"ciencia"}]})},u,d))
with patch.dict(protocolo._CATALOGOS, {"a": (now+20,1,1,"A",2,{"13161":"MATÉRIA DE FATO", "13161:2":"PETIÇÃO - MATÉRIA DE FATO"})}):
    assert json.loads(protocolo._tipo_confirmado(p,u,{"catalogo_token":"a", "tipo":"13161:2"})) == {
        "codigo":"13161", "chave":"13161:2", "nome":"PETIÇÃO - MATÉRIA DE FATO"}
# Intimação aberta pelo app: guardada em «Aguardando ciência» e lida agora em «Aguardando cumprimento», em que o Projudi
# deixa vazio o último dia para ciência. A conferência usa a mesma mescla da lista e reconhece a peça.
from app import pipeline
guardada = {"situacao": "ciencia", "destino": "Advogado", "parte_juizo": "Parte 1", "linhas": ["Parte 1"],
            "evento": "Despacho", "data_envio": "14/12/2026", "ultimo_dia_ciencia": "24/12/2026",
            "inicio_prazo": "", "final_prazo": ""}
na_mesa = {**guardada, "situacao": "cumprimento", "ultimo_dia_ciencia": "", "inicio_prazo": "21/01/2027",
           "final_prazo": "10/02/2027"}
gravada = pipeline.mesclar_intimacoes([na_mesa], [guardada], "projudi")
lido = {"id": 2, "numero": "0001234-56.2024.8.16.0021", "dados": json.dumps({"intimacoes": gravada}),
        "assinatura": pipeline.assinatura(gravada, "projudi")}
assert pipeline.assinatura([na_mesa], "projudi") != lido["assinatura"]      # a comparação crua recusava
assert protocolo._assinatura_na_mesa([na_mesa], lido) == lido["assinatura"]
assert protocolo._assinatura_na_mesa([{**na_mesa, "evento": "Sentença"}], lido) != lido["assinatura"]


class Nav:
    def __init__(self, intimacoes):
        self.intimacoes = intimacoes
    def _preparar_protocolo(self):
        pass
    def _comando(self, msg):
        lidas = msg["opcoes"]["jaLidas"]
        itens = [{"numero": lido["numero"], "url": portal.ORIGEM + portal.AUTOS_1G, "paginaMesa": {"acao": "x"},
                  "intimacoes": self.intimacoes}] if lidas else []
        return {"processos": itens}
with patch.object(pipeline, "opcoes_lista", return_value={}):
    assert protocolo._localizar_lidas(Nav([na_mesa]), {**lido, "dados": json.dumps({"intimacoes": [{**gravada[0]}]})})
    recusar(lambda: protocolo._localizar_lidas(Nav([{**na_mesa, "evento": "Outro ato"}]), lido))
# A sugestão do movimento é da IA, no app: o robô devolve o catálogo lido e o token, sem escolher um tipo padrão.
apoio.cadastrar_acessos()
usuario = {"id": apoio.criar_agente("Equipe"), "admin": False}
pid = protocolo.db.executar("INSERT INTO processos(sistema, numero, dados, assinatura, assinatura_gerada, status, versao, arquivos) "
                            "VALUES('projudi', '1', ?, 'A', 'A', 'concluido', 1, '[]')",
                            (json.dumps({"intimacoes": [na_mesa]}),))[0]
tipos = {"13048": "PETIÇÃO - MANIFESTAÇÃO DA PARTE", "13045": "PETIÇÃO - CONTESTAÇÃO"}


class Catalogo:
    def executar(self, comando, processo, timeout):
        assert comando == "catalogo_movimentos" and processo["id"] == pid
        return tipos


with patch.object(protocolo, "documentos", return_value=[]), patch.object(protocolo.sistemas, "navegador", return_value=Catalogo()):
    lido = protocolo.catalogo(pid, usuario)
assert lido["tipos"] == tipos and lido["sugestao"] == "" and lido["token"] in protocolo._CATALOGOS
print('Catálogo: só opção real, processo, usuário, assinatura, versão e tempo corretos; recurso sem ciência permanece bloqueado.')
