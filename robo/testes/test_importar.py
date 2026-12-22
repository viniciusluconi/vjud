"""Importação de uma instalação do Viajud antigo (SQLite) para o Postgres, com os arquivos e as credenciais.

Uso: bash testes/rodar.sh test_importar
"""
import apoio  # antes de app: banco e ambiente do teste
import contextlib
import io
import json
import sqlite3
from pathlib import Path
from tempfile import TemporaryDirectory

from cryptography.fernet import Fernet

import importar_sqlite
from app import anexos_protocolo, certificado, cripto, db, pipeline, protocolo, renuncia
from app.config import DADOS, PERFIS, SAIDA
from test_protocolo_projudi import certificado_teste

# As tabelas da última versão do Viajud em SQLite (app/db.py: ESQUEMA e COLUNAS_NOVAS).
ESQUEMA = """
CREATE TABLE usuarios (id INTEGER PRIMARY KEY, nome TEXT, login TEXT, senha_hash TEXT, admin INTEGER, ativo INTEGER);
CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT);
CREATE TABLE processos (id INTEGER PRIMARY KEY, sistema TEXT, numero TEXT, dados TEXT, assinatura TEXT, assinatura_gerada TEXT,
  presente INTEGER DEFAULT 1, arquivado INTEGER DEFAULT 0, visto_em TEXT, atualizado_em TEXT, status TEXT DEFAULT 'nova', mensagem TEXT,
  bloqueado_por INTEGER, bloqueado_em TEXT, orientacao TEXT, resultado TEXT, arquivos TEXT, pasta TEXT, versao INTEGER DEFAULT 0);
CREATE TABLE versoes (id INTEGER PRIMARY KEY, processo_id INTEGER, versao INTEGER, usuario_id INTEGER, adendo TEXT, resultado TEXT,
  arquivos TEXT, criado_em TEXT);
CREATE TABLE regras (id INTEGER PRIMARY KEY, texto TEXT, escopo TEXT, ativo INTEGER, usuario_id INTEGER, origem TEXT, criado_em TEXT);
CREATE TABLE indices (serie TEXT, competencia TEXT, valor REAL, fonte TEXT);
CREATE TABLE listas (sistema TEXT PRIMARY KEY, atualizado_em TEXT, mensagem TEXT, avisos TEXT);
CREATE TABLE certificado_projudi (id INTEGER PRIMARY KEY, segredo TEXT, titular TEXT, validade TEXT, digital TEXT);
CREATE TABLE protocolos_projudi (id INTEGER PRIMARY KEY, processo_id INTEGER, assinatura TEXT, versao INTEGER, usuario_id INTEGER,
  titular TEXT, digital TEXT, tipo TEXT, estado TEXT, ciencia INTEGER DEFAULT 0, recibo TEXT, mensagem TEXT, atualizado_em TEXT,
  urgente INTEGER DEFAULT 0, anexos TEXT DEFAULT '[]');
CREATE TABLE protocolos_eproc (id INTEGER PRIMARY KEY, processo_id INTEGER, assinatura TEXT, versao INTEGER, usuario_id INTEGER,
  evento TEXT, prazos TEXT, documentos TEXT, pasta TEXT, estado TEXT, recibo TEXT, mensagem TEXT, atualizado_em TEXT,
  ciencia INTEGER DEFAULT 0, renuncia INTEGER DEFAULT 0, status_analise TEXT, parados TEXT);
CREATE TABLE renuncias_projudi (id INTEGER PRIMARY KEY, processo_id INTEGER, chave TEXT, assinatura TEXT, versao INTEGER, ato TEXT,
  usuario_id INTEGER, estado TEXT, ciencia INTEGER DEFAULT 0, recibo TEXT, mensagem TEXT, status_analise TEXT DEFAULT 'sem_peca',
  atualizado_em TEXT);
CREATE TABLE consultas_tribunal (id INTEGER PRIMARY KEY, usuario_id INTEGER, processo_id INTEGER, sistema TEXT, numero TEXT, tipo TEXT,
  estado TEXT, mensagem TEXT, criado_em TEXT, concluido_em TEXT);
CREATE TABLE intimacoes_recebidas (id INTEGER PRIMARY KEY, processo_id INTEGER, sistema TEXT, chave TEXT, inicial INTEGER,
  recebida_em TEXT);
"""
QUANDO = "2026-11-30 13:45:10"
ATO = {"evento": "Despacho", "data_envio": "28/11/2026", "parte_juizo": "Parte", "situacao": "ciencia"}


def inserir(con, tabela, **valores):
    con.execute(f"INSERT INTO {tabela}({','.join(valores)}) VALUES({','.join('?' * len(valores))})", tuple(valores.values()))


def instalacao_antiga(pasta):
    """Uma instalação em `pasta`, gravada como se tivesse rodado em /var/lib/viajud."""
    fernet = Fernet(Fernet.generate_key())
    chave = Fernet.generate_key()
    fernet = Fernet(chave)
    cifrar = lambda t: fernet.encrypt(t.encode()).decode()  # noqa: E731
    (pasta / "chave.key").write_bytes(chave)
    con = sqlite3.connect(pasta / "viajud.db")
    con.executescript(ESQUEMA)
    for uid, login in ((1, "Vini"), (2, "erico"), (3, "antiga")):
        inserir(con, "usuarios", id=uid, nome=login, login=login, senha_hash="x")
    for k, v in {"projudi_usuario": cifrar("12345678900"), "projudi_senha": cifrar("senha é esta "), "eproc_tjpr_2g_totp": cifrar("JBSW"),
                 "eproc_senha": "gAAAA-ilegivel", "claude_token": cifrar("nao vem"), "openai_api_key": cifrar("nao vem"),
                 "apns_key_id": "nao vem", "provedor_ia": "claude", "max_docs": "15", "chat_consultas_hora": "12",
                 "eproc_tjsc_url_login": "https://eproc1g.tjsc.jus.br/eproc/", "projudi_login_suspenso": '{"mensagem": "x"}',
                 "juizos_eproc": '{"eproc|CAS17VJ01": "Juízo"}'}.items():
        inserir(con, "config", chave=k, valor=v)
    ass = pipeline.assinatura([ATO], "projudi")
    dados = '{"url": "u", "intimacoes": [' + db.json_texto(ATO) + '], "capa": {}}'
    inserir(con, "processos", id=7, sistema="projudi", numero="0000007-11.2026.8.16.0001", dados=dados, assinatura=ass,
            assinatura_gerada=ass, presente=1, arquivado=1, visto_em=QUANDO, atualizado_em=QUANDO, status="concluido", mensagem="Peça gerada.",
            bloqueado_por=1, bloqueado_em=QUANDO, orientacao="Pedir RENAJUD", resultado='{"providencia": "x", "_calculo": NaN}',
            arquivos='[{"tipo": "peca_pdf", "nome": "Peça.pdf", "caminho": "2026-11-30/Peça.pdf"}]',
            pasta="/var/lib/viajud/trabalho/projudi_0000007", versao=2)
    inserir(con, "processos", id=12, sistema="eproc", numero="0000012-11.2026.8.16.0001", status="na_fila", bloqueado_por=3,
            bloqueado_em=QUANDO, resultado="{quebrado", dados=json.dumps({"intimacoes": [], "cadastro": {"usuario_id": 2, "em": QUANDO}}))
    inserir(con, "versoes", id=3, processo_id=7, versao=1, usuario_id=2, adendo="", resultado="{}", arquivos="[]", criado_em=QUANDO)
    inserir(con, "versoes", id=4, processo_id=99, versao=1, usuario_id=2, criado_em=QUANDO)
    inserir(con, "regras", id=5, texto="Regra", escopo="Geral", ativo=0, usuario_id=3, criado_em=QUANDO)
    inserir(con, "indices", serie="ipca15", competencia="2026-10", valor=0.00005, fonte="IBGE")
    inserir(con, "listas", sistema="projudi", atualizado_em=QUANDO, mensagem="1 processo(s)", avisos="[]")
    inserir(con, "protocolos_projudi", id=9, processo_id=7, assinatura="velha", versao=1, usuario_id=1, titular="T", digital="d",
            tipo="manifestacao", estado="cumprido", ciencia=1, recibo="0864", mensagem="Intimação cumprida.", atualizado_em=QUANDO)
    inserir(con, "protocolos_eproc", id=4, processo_id=12, assinatura="a", versao=1, usuario_id=77, evento="PETIÇÃO", prazos="[]",
            documentos="[]", pasta="tmpx", estado="incerto", mensagem="?", atualizado_em=QUANDO)
    inserir(con, "renuncias_projudi", id=2, processo_id=7, chave=renuncia.chave(ATO), assinatura="velha", versao=1, ato=db.json_texto(ATO),
            usuario_id=2, estado="falhou", mensagem="Falhou.", atualizado_em=QUANDO)
    inserir(con, "consultas_tribunal", id=1, usuario_id=2, processo_id=99, sistema="eproc", numero="1", tipo="cadastro", estado="ok",
            criado_em=QUANDO)
    inserir(con, "intimacoes_recebidas", id=30, processo_id=7, sistema="projudi", chave="k", inicial=0, recebida_em=QUANDO)
    corpo, cert = certificado_teste()
    inserir(con, "certificado_projudi", id=1, segredo=cifrar(json.dumps([corpo["arquivo"], corpo["senha"]])), titular="Advocacia Teste",
            validade="2027-01-01T00:00:00+00:00", digital="abc")
    con.commit()
    for caminho, conteudo in {"trabalho/projudi_0000007/pacote.json": json.dumps({"intimacoes": [ATO]}), "trabalho/projudi_0000007/pacote.md": "x",
                              "saida/2026-11-30/Peça.pdf": "%PDF-1.4", "protocolos-eproc/tmpx/Peça.pdf": "%PDF-1.4",
                              "perfis/projudi/Default/Cookies": "c", "perfis/projudi.sessao": cifrar('{"cookies": []}'),
                              f"anexos-protocolo/{'a' * 32}.pdf": "%PDF-1.4",
                              f"anexos-protocolo/{'a' * 32}.json": json.dumps({"processo_id": 7, "usuario_id": 2, "nome": "n.pdf", "sha256": "s"})
                              }.items():
        (pasta / caminho).parent.mkdir(parents=True, exist_ok=True)
        (pasta / caminho).write_text(conteudo, encoding="utf-8")
    (pasta / "perfis/projudi/SingletonLock").symlink_to("servidor-antigo-123")
    return con


def importar(pasta, *argumentos):
    saida = io.StringIO()
    with contextlib.redirect_stdout(saida), contextlib.redirect_stderr(saida):
        codigo = importar_sqlite.main(["--dados", str(pasta), *argumentos])
    return codigo, saida.getvalue()


def main_teste():
    db.iniciar()
    vini, erico, geral = (apoio.criar_agente(n, f"{n}@escritorio.test") for n in ("vini", "erico", "geral"))
    with TemporaryDirectory() as tmp:
        pasta = Path(tmp)
        antigo = instalacao_antiga(pasta)
        pares = ("--usuario", "vini=VINI@escritorio.test", "--usuario", "erico=erico@escritorio.test")
        padrao = ("--padrao", "geral@escritorio.test")
        vazio = lambda: not db.todos("SELECT id FROM processos") and not db.todos("SELECT chave FROM config")  # noqa: E731
        # Recusas: nada é gravado.
        for argumentos, motivo in (((), "vini"), (pares, "antiga"), ((*pares, "--padrao", "x@y.test"), "x@y.test"),
                                   (("--usuario", "joao=vini@escritorio.test", *padrao), "joao"), (("--usuario", "vini"), "login=email")):
            codigo, texto = importar(pasta, *argumentos)
            assert codigo == 1 and motivo.casefold() in texto.casefold() and vazio(), (argumentos, texto)
        antigo.execute("UPDATE protocolos_eproc SET estado='enviando'")
        antigo.commit()
        codigo, texto = importar(pasta, *pares, *padrao)
        assert codigo == 1 and "em andamento" in texto and vazio(), texto
        antigo.execute("UPDATE protocolos_eproc SET estado='incerto'")
        antigo.commit()
        codigo, texto = importar(pasta, *pares, *padrao, "--simular")
        assert codigo == 0 and "nada foi gravado" in texto and vazio() and not (SAIDA / "2026-11-30").exists(), texto

        codigo, texto = importar(pasta, *pares, *padrao)
        assert codigo == 0 and "eproc_senha: não abriu" in texto and "resultado: JSON ilegível" in texto, texto

        p = pipeline.carregar(7)
        assert (p["status"], p["versao"], p["bloqueado_por"], p["bloqueado_em"], p["orientacao"]) == ("concluido", 2, vini, QUANDO, "Pedir RENAJUD")
        assert p["pasta"] == str(DADOS / "trabalho" / "projudi_0000007") and json.loads(p["resultado"]) == {"providencia": "x", "_calculo": None}
        assert p["dados"].startswith('{"url": "u", "intimacoes": [{"evento"')            # a ordem dos campos fica
        # A coleta e a assinatura continuam valendo, e a peça continua podendo ser protocolada.
        assert pipeline.coleta_confere(p) and pipeline.assinatura_coletada(7) == p["assinatura"] == p["assinatura_gerada"]
        assert [d.name for d in protocolo.documentos(p)] == ["Peça.pdf"]
        q = pipeline.carregar(12)
        assert (q["status"], q["bloqueado_por"], q["bloqueado_em"], q["resultado"], q["pasta"]) == ("erro", None, None, None, None)
        assert json.loads(q["dados"])["cadastro"]["usuario_id"] == erico
        assert [(v["id"], v["usuario_id"]) for v in db.todos("SELECT * FROM versoes")] == [(3, erico)]
        assert db.um("SELECT ativo, usuario_id FROM regras WHERE id=5") == {"ativo": 0, "usuario_id": geral}
        assert db.um("SELECT valor FROM indices")["valor"] == "0.00005"
        assert db.um("SELECT atualizado_em, tentativa_em, falhas FROM listas") == {"atualizado_em": QUANDO, "tentativa_em": QUANDO, "falhas": 0}
        r = db.um("SELECT * FROM protocolos_projudi")
        assert (r["id"], r["recibo"], r["usuario_id"], r["ciencia"], r["anexos"]) == (9, "0864", vini, 1, "[]")
        r = db.um("SELECT * FROM protocolos_eproc")
        assert (r["estado"], r["usuario_id"], r["pasta"]) == ("incerto", geral, "tmpx") and (DADOS / "protocolos-eproc/tmpx/Peça.pdf").is_file()
        r = db.um("SELECT * FROM renuncias_projudi")
        assert r["chave"] == renuncia.chave(json.loads(r["ato"])) and r["usuario_id"] == erico
        assert db.um("SELECT processo_id FROM consultas_tribunal")["processo_id"] is None
        assert db.um("SELECT avisada_em, inicial, prazo FROM intimacoes_recebidas")["avisada_em"]        # ninguém é avisado de novo
        # Credenciais e certificado abrem com a chave do libredesk; o que era só da IA ficou para trás.
        assert cripto.segredo_ler("projudi_senha") == "senha é esta " and cripto.segredo_ler("eproc_tjpr_2g_totp") == "JBSW"
        chaves = {r["chave"] for r in db.todos("SELECT chave FROM config")}
        assert chaves == {"projudi_usuario", "projudi_senha", "eproc_tjpr_2g_totp", "max_docs", "consultas_hora", "eproc_tjsc_url_login",
                          "projudi_login_suspenso", "juizos_eproc"}, chaves
        assert db.cfg_ler("consultas_hora") == "12"
        assert certificado.info()["titular"] == "Advocacia Teste"
        assert json.loads(cripto.decifrar(db.um("SELECT segredo FROM certificado_projudi")["segredo"]))[1] == " senha de teste! "
        assert cripto.decifrar((PERFIS / "projudi.sessao").read_text()) == '{"cookies": []}'
        assert (PERFIS / "projudi/Default/Cookies").is_file() and not (PERFIS / "projudi/SingletonLock").is_symlink()
        assert json.loads((anexos_protocolo.PASTA / f"{'a' * 32}.json").read_text())["usuario_id"] == erico
        # Os próximos ids seguem os importados.
        assert db.executar("INSERT INTO processos(sistema, numero) VALUES('eproc', 'novo')")[0] == 13
        assert db.executar("INSERT INTO regras(texto) VALUES('nova')")[0] == 6
        codigo, texto = importar(pasta, *pares, *padrao)
        assert codigo == 1 and "já tem dados" in texto, texto
        antigo.close()
    print("Importação: recusas, simulação, usuários, processos, credenciais, arquivos e sequências verificados.")


if __name__ == "__main__":
    main_teste()
