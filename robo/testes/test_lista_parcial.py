"""Leitura da lista que não chega ao fim: a Mesa do Projudi com várias páginas, repetida, sem a quantidade ou em outra aba,
e o que o aplicativo guarda dela. Uma intimação que não foi lida nunca sai da lista por isso.

bash testes/rodar.sh test_lista_parcial
"""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
from urllib.parse import parse_qs, urlsplit

from app import horario
from test_protocolo_projudi import Tribunal, db, pipeline, sistemas

A, B = "0001111-11.2026.8.16.0021", "0002222-22.2026.8.16.0021"
PENDENTE, ABERTA = "ciencia", "cumprimento"


def numeros(n, inicio=1):
    return [f"{i:07d}-55.2026.8.16.0021" for i in range(inicio, inicio + n)]


class Mesa(Tribunal):
    """A aba Intimações com as páginas de verdade: até 100 linhas em cada uma."""

    def __init__(self):
        super().__init__()
        self.listas = {}                   # (lidas, destino) -> números dos processos
        self.modo = "normal"
        self.paginas = []

    def responder(self, route, casos):
        req = route.request
        if req.method != "POST" or not urlsplit(req.url).path.endswith("/mesaAdvogado.do"):
            return super().responder(route, casos)
        dados = {k: v[0] for k, v in parse_qs(req.post_data).items()}
        todos = self.listas.get((dados["lidas"] == "true", dados["destinoIntimacao"]), [])
        pagina = int(dados["pageNumber"])
        self.paginas.append(pagina)
        inicio = 0 if self.modo == "repetida" else (pagina - 1) * 100
        # O endereço dos autos muda a cada consulta, como no Projudi.
        caminho = "/projudi/novidade.do" if self.modo == "irreconhecivel" else "/projudi/processo.do"
        linhas = "".join(f'<tr><td><a href="{caminho}?_tj={len(self.paginas)}{n[:7]}">{n}</a><br>Parte</td><td>Despacho</td>'
                         '<td>01/12/2026 11/12/2026</td><td></td></tr>' for n in todos[inicio:inicio + 100])
        filtro = "" if self.modo == "outra_aba" else '<input name="lidas">'
        rodape = f"<p>{len(todos)} registro(s) encontrado(s)</p>" if self.modo in ("normal", "repetida") else ""
        if self.modo == "sem_registros" and not todos:
            rodape = "<p>Nenhum registro encontrado.</p>"
        route.fulfill(content_type="text/html; charset=utf-8",
                      body=f'<form name="mesaAdvogadoForm" action="/projudi/usuario/mesaAdvogado.do">{filtro}</form>'
                           f"{rodape}<table>{linhas}</table>")


def testar_paginas():
    mesa = Mesa()
    nav = sistemas.navegador("projudi")
    nav._simular = lambda: mesa.iniciar(nav)
    nav.executar("simular")

    def ler(modo="normal"):
        mesa.modo, mesa.paginas = modo, []
        r = nav.executar("listar", pipeline.opcoes_lista("projudi"))
        return {p["numero"] for p in r["processos"]}, r
    try:
        # A Sociedade repete as cem primeiras do Advogado: as cinquenta seguintes, só dela, também entram.
        mesa.listas = {(False, "1"): numeros(100), (False, "2"): numeros(150)}
        lidos, r = ler()
        assert lidos == set(numeros(150)) and not r["incompleta"] and not r["avisos"], (len(lidos), r["avisos"])

        # A página 2 veio igual à 1: faltam cinquenta, e a leitura diz isso.
        mesa.listas = {(True, "1"): numeros(150)}
        lidos, r = ler("repetida")
        assert len(lidos) == 100 and r["incompleta"] and r["nao_lidas"] == [ABERTA], r["avisos"]
        assert r["avisos"] == ["Projudi (Advogado, aguardando cumprimento): carregadas 100 de 150 intimações."], r["avisos"]

        # Sem a quantidade na página, as seguintes são lidas até a que não vem cheia.
        lidos, r = ler("sem_quantidade")
        assert lidos == set(numeros(150)) and not r["incompleta"], (len(lidos), r["avisos"])
        assert {(s["situacao"], s["destino"]) for s in r["sem_quantidade"]} == {
            (PENDENTE, "Advogado"), (PENDENTE, "Sociedade de advogados"), (ABERTA, "Sociedade de advogados")}, r["sem_quantidade"]
        # "Nenhum registro encontrado" e "0 registro(s)" são listas vazias mesmo.
        for modo in ("sem_registros", "normal"):
            lidos, r = ler(modo)
            assert len(lidos) == 150 and not r["incompleta"] and not r["sem_quantidade"], r

        # Linhas com número de processo que o Viajud não reconhece: não é lista vazia.
        mesa.listas = {(False, "1"): numeros(2)}
        lidos, r = ler("irreconhecivel")
        assert not lidos and r["incompleta"] and r["nao_lidas"] == [PENDENTE], r
        assert "sem a quantidade" in r["avisos"][0], r["avisos"]

        # A Mesa aberta em outra aba, sem o filtro das intimações, também não é.
        mesa.listas, mesa.modo = {}, "outra_aba"
        nav._ler = lambda: nav._comando({"cmd": "listar", "opcoes": pipeline.opcoes_lista("projudi")})
        try:
            nav.executar("ler")
        except sistemas.ErroSistema as e:
            assert "não devolveu a Mesa" in str(e), e
        else:
            raise AssertionError("A Mesa em outra aba virou lista vazia.")
    finally:
        nav.executar("sair")


# ------------------------------------------------------------------ gravação
def ato(evento, situacao, destino="Advogado", **datas):
    return {"evento": evento, "data_envio": "01/12/2026", "parte_juizo": "Parte 1", "destino": destino, "situacao": situacao,
            **{"ultimo_dia_ciencia": "", "inicio_prazo": "", "final_prazo": "", **datas}}


def limpar():
    for tabela in ("intimacoes_recebidas", "renuncias_projudi", "protocolos_projudi", "processos", "listas"):
        db.executar(f"DELETE FROM {tabela}")


def gravar(lidos, **opcoes):
    """`lidos`: {número: [atos]}."""
    return pipeline.gravar_lista("projudi", [{"numero": n, "url": "u", "intimacoes": i} for n, i in lidos.items()], [], "ok",
                                 **opcoes)


def lista():
    return db.um("SELECT atualizado_em, mensagem, avisos, tentativa_em, falhas FROM listas WHERE sistema='projudi'")


def na_lista():
    return {r["numero"]: sorted(i["evento"] for i in db.json_carregar(r["dados"])["intimacoes"]) for r in
            db.todos("SELECT numero, dados FROM processos WHERE sistema='projudi' AND presente=1")}


def testar_parcial():
    limpar()
    gravar({A: [ato("Sentença", PENDENTE), ato("Despacho", ABERTA)], B: [ato("Decisão", ABERTA)]})
    db.executar("UPDATE listas SET atualizado_em='2026-12-01 10:00:00'")
    # Só faltou parte da lista de ciência: a pendente fica, e o processo que não apareceu também.
    gravar({A: []}, marcar_ausentes=False, nao_lidas=(PENDENTE,))
    assert na_lista() == {A: ["Sentença"], B: ["Decisão"]}, na_lista()
    r = lista()
    assert (r["atualizado_em"], r["mensagem"], r["falhas"]) == ("2026-12-01 10:00:00", "parcial", 1), dict(r)
    assert r["tentativa_em"] > r["atualizado_em"]
    # Faltou a de cumprimento: a pendente que sumiu pode ter sido aberta e estar nela.
    gravar({A: []}, marcar_ausentes=False, nao_lidas=(ABERTA,))
    assert na_lista()[A] == ["Sentença"] and lista()["falhas"] == 2
    # Completa, a lista volta a ser exatamente a do tribunal.
    gravar({B: [ato("Decisão", ABERTA)]})
    assert na_lista() == {B: ["Decisão"]}
    assert lista()["falhas"] == 0 and lista()["mensagem"] == "ok" and lista()["atualizado_em"] > "2026-12-01 10:00:00"


def testar_primeira_incompleta():
    """O que já estava no tribunal na primeira leitura não é novidade; o que ela deixou de ler e aparece depois é."""
    limpar()
    assert gravar({A: [ato("Sentença", PENDENTE)]}, marcar_ausentes=False, nao_lidas=(ABERTA,)) == []
    assert [i["numero"] for i in gravar({A: [ato("Sentença", PENDENTE)], B: [ato("Decisão", ABERTA)]})] == [B]
    iniciais = {r["numero"]: r["inicial"] for r in db.todos(
        "SELECT p.numero, r.inicial FROM intimacoes_recebidas r JOIN processos p ON p.id=r.processo_id")}
    assert iniciais == {A: 1, B: 0}, iniciais
    # Primeira leitura completa: nada a avisar.
    limpar()
    assert gravar({A: [ato("Sentença", PENDENTE)]}) == []


def testar_sem_quantidade():
    """A lista vazia que não diz quantas intimações há só tira da tela o que tinha mesmo de sair."""
    limpar()
    vencida = ato("Vencida", ABERTA, final_prazo="02/12/2020")
    outra = ato("Da sociedade", ABERTA, destino="Sociedade de advogados")
    futura = horario.agora().replace(year=horario.agora().year + 1).strftime("%d/%m/%Y")
    corrente = ato("Corrente", ABERTA, final_prazo=futura)
    gravar({A: [corrente, vencida], B: [outra]})
    vazia = [{"situacao": ABERTA, "destino": "Advogado"}]
    for falhas in range(1, pipeline.REPETIR_SEM_QUANTIDADE + 1):
        gravar({}, sem_quantidade=vazia)
        assert set(na_lista()) == {A} and lista()["mensagem"] == "parcial" and lista()["falhas"] == falhas, dict(lista())
    # A mesma resposta por mais de uma hora vale como leitura, mas a intimação continua na lista, com o aviso.
    for _ in range(2):
        gravar({}, sem_quantidade=vazia)
        assert set(na_lista()) == {A} and lista()["mensagem"] == "ok" and lista()["falhas"] == 0, dict(lista())
        assert "não informou a quantidade" in db.json_carregar(lista()["avisos"])[0]
    # Já lida em outra lista, cumprida ou renunciada pelo Viajud: não falta nada.
    gravar({A: [corrente]}, sem_quantidade=[{"situacao": PENDENTE, "destino": "Advogado"}])
    assert na_lista() == {A: ["Corrente"]} and lista()["mensagem"] == "ok" and db.json_carregar(lista()["avisos"]) == []
    p = db.um("SELECT id, assinatura FROM processos WHERE numero=?", (A,))
    usuario = apoio.criar_agente("Equipe")
    db.executar("INSERT INTO protocolos_projudi(processo_id, assinatura, versao, usuario_id, titular, digital, tipo, estado, "
                "ciencia, recibo, mensagem, atualizado_em) VALUES(?,?,1,?,'T','d','manifestacao','cumprido',1,'123456','',?)",
                (p["id"], p["assinatura"], usuario, db.agora()))
    gravar({}, sem_quantidade=vazia)
    assert na_lista() == {} and lista()["mensagem"] == "ok"


def testar_hora_da_mudanca():
    """A hora do processo é a da última mudança nele, e não a da última leitura da lista."""
    limpar()
    def hora():
        return db.um("SELECT atualizado_em FROM processos WHERE numero=?", (A,))["atualizado_em"]
    pendente = ato("Sentença", PENDENTE)
    gravar({A: [pendente]})
    db.executar("UPDATE processos SET atualizado_em='2026-12-01 10:00:00'")
    pipeline.gravar_lista("projudi", [{"numero": A, "url": "outro", "intimacoes": [pendente]}], [], "ok")
    assert hora() == "2026-12-01 10:00:00"
    assert db.json_carregar(db.um("SELECT dados FROM processos")["dados"])["url"] == "outro"
    gravar({A: [{**pendente, "situacao": ABERTA, "final_prazo": "20/12/2026"}]})      # o prazo abriu
    assert hora() > "2026-12-01 10:00:00"
    db.executar("UPDATE processos SET atualizado_em='2026-12-01 10:00:00', presente=0")
    gravar({A: [{**pendente, "situacao": ABERTA, "final_prazo": "20/12/2026"}]})      # voltou à lista
    assert hora() > "2026-12-01 10:00:00"


def main_teste():
    db.iniciar()
    testar_parcial()
    testar_primeira_incompleta()
    testar_sem_quantidade()
    testar_hora_da_mudanca()
    testar_paginas()
    print("Lista parcial: páginas, repetição, falta da quantidade, primeira leitura e hora da mudança verificadas.")


if __name__ == "__main__":
    main_teste()
