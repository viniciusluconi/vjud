"""Traz os dados de uma instalação do Viajud antigo (SQLite) para o libredesk. Roda uma vez, com o Viajud antigo e o robô
parados, no mesmo ambiente do robô (VIAJUD_DB_DSN, VIAJUD_CHAVE e VIAJUD_DADOS).

    python importar_sqlite.py --dados /var/lib/viajud --usuario vinicius=vinicius@escritorio.adv.br --padrao admin@... --simular

O Viajud antigo precisa estar na última versão (ela já ajustou as assinaturas e as chaves das intimações). Os processos
conservam o id. Tudo entra numa transação só: ou vem tudo, ou o banco fica como estava.
"""
import argparse
import json
import re
import shutil
import sqlite3
import sys
from collections import Counter
from decimal import Decimal
from pathlib import Path, PurePosixPath

from cryptography.fernet import Fernet, InvalidToken

from app import cripto, db
from app.config import DADOS

PASTAS = ("trabalho", "saida", "protocolos-eproc", "anexos-protocolo", "perfis")
EM_ENVIO = ("preparando", "enviando")
EM_ANDAMENTO = ("na_fila", "coletando", "analisando", "calculando", "corrigindo", "gerando", "protocolando")
# Só o que o app e o robô ainda leem. As opções da IA, das notificações da Apple e do login antigo ficam para trás.
OPCOES = {"max_docs", "max_chars_documento", "max_chars_pacote", "coleta_modo", "ocr_ativo", "ocr_max_paginas", "projudi_sociedade",
          "indice_padrao", "metodo_correcao", "demonstrativo_modo", "tentativas_gerador", "analises_simultaneas", "pesquisa_web",
          "lista_auto_min", "lista_auto_inicio", "lista_auto_fim", "consultas_hora", "indices_atualizados_em", "navegador_ua",
          "juizos_eproc", "projudi_2g_atos_confirmados"}
_SISTEMA = r"(?:projudi|eproc(?:_[a-z0-9]+)*?)"
SEGREDO = re.compile(_SISTEMA + r"_(?:usuario|senha|totp)")
DO_SISTEMA = re.compile(_SISTEMA + r"_(?:url_login|url_inicio|ultimo_login|renovar_sessao|login_suspenso)")
# tabela: (colunas, colunas JSON, colunas de instante)
TABELAS = {
    "processos": ("id sistema numero dados assinatura assinatura_gerada presente visto_em atualizado_em status mensagem bloqueado_por "
                  "bloqueado_em orientacao resultado arquivos pasta versao", "dados resultado arquivos",
                  "visto_em atualizado_em bloqueado_em"),
    "versoes": ("id processo_id versao usuario_id adendo resultado arquivos criado_em", "resultado arquivos", "criado_em"),
    "regras": ("id texto escopo ativo usuario_id origem criado_em", "", "criado_em"),
    "protocolos_projudi": ("id processo_id assinatura versao usuario_id titular digital tipo urgente anexos estado ciencia recibo "
                           "mensagem atualizado_em", "", "atualizado_em"),
    "protocolos_eproc": ("id processo_id assinatura versao usuario_id evento prazos documentos pasta estado ciencia renuncia "
                         "status_analise parados recibo mensagem atualizado_em", "", "atualizado_em"),
    "renuncias_projudi": ("id processo_id chave assinatura versao ato usuario_id estado ciencia recibo mensagem status_analise "
                          "atualizado_em", "ato", "atualizado_em"),
    "consultas_tribunal": ("id usuario_id processo_id sistema numero tipo estado mensagem criado_em concluido_em", "",
                           "criado_em concluido_em"),
    "intimacoes_recebidas": ("id processo_id sistema chave inicial recebida_em", "", "recebida_em"),
}
OBRIGATORIOS = {"atualizado_em": set(TABELAS) - {"processos"}, "criado_em": {"consultas_tribunal"}, "recebida_em": {"intimacoes_recebidas"}}


class Recusado(Exception):
    pass


class Importador:
    def __init__(self, origem, usuarios, padrao):
        self.origem = Path(origem).resolve()
        self.avisos = Counter()
        self.pedidos, self.padrao = usuarios, padrao
        banco, chave = self.origem / "viajud.db", self.origem / "chave.key"
        for arquivo in (banco, chave):
            if not arquivo.is_file():
                raise Recusado(f"Não encontrei {arquivo}.")
        self.fernet = Fernet(chave.read_bytes().strip())
        self.antigo = sqlite3.connect(f"{banco.as_uri()}?mode=ro", uri=True)
        self.antigo.row_factory = sqlite3.Row

    def linhas(self, tabela):
        return [dict(r) for r in self.antigo.execute(f"SELECT * FROM {tabela}")]

    # ------------------------------------------------------------ conferência
    def conferir(self, con):
        presos = [f"{r['n']} em {t}" for t in ("protocolos_projudi", "protocolos_eproc", "renuncias_projudi")
                  for r in self.antigo.execute(f"SELECT COUNT(*) AS n FROM {t} WHERE estado IN ('preparando','enviando')") if r["n"]]
        if presos:
            raise Recusado("Há protocolo ou renúncia em andamento no Viajud antigo (" + ", ".join(presos) + "). Espere terminar; se o "
                           "servidor já parou, inicie-o uma vez para ele dar o resultado e pare-o de novo.")
        for tabela in TABELAS:
            if con.execute(f"SELECT 1 FROM {tabela} LIMIT 1").fetchone():
                raise Recusado(f"viajud.{tabela} já tem dados: a importação só entra num Viajud vazio.")

    def agentes(self, con):
        def agente(email):
            r = con.execute("SELECT id FROM users WHERE type='agent' AND deleted_at IS NULL AND lower(email)=lower(?)", (email,)).fetchone()
            if not r:
                raise Recusado(f"Não há agente do libredesk com o e-mail {email}.")
            return r["id"]
        antigos = {u["login"].casefold(): u for u in self.linhas("usuarios")}
        self.mapa = {}
        for login, email in self.pedidos.items():
            u = antigos.get(login.casefold())
            if not u:
                raise Recusado(f"O Viajud antigo não tem o usuário {login}. Usuários: {', '.join(sorted(antigos)) or 'nenhum'}.")
            self.mapa[u["id"]] = agente(email)
        self.id_padrao = agente(self.padrao) if self.padrao else None
        sobra = sorted(u["login"] for u in antigos.values() if u["id"] not in self.mapa)
        if sobra and not self.id_padrao:
            raise Recusado("Diga o agente de cada usuário (--usuario login=email) ou um para os demais (--padrao): " + ", ".join(sobra))
        if sobra:
            print(f"Registros de {', '.join(sobra)} ficam com {self.padrao}.")

    def usuario(self, antigo, exigir=True):
        """O agente de um usuário antigo. Sem correspondência, o padrão; a reserva de um processo (exigir=False) é desfeita."""
        if antigo is None:
            return None
        if antigo in self.mapa:
            return self.mapa[antigo]
        if not exigir:
            return None
        if not self.id_padrao:
            raise Recusado(f"Há registros de um usuário já excluído (id {antigo}). Informe --padrao.")
        return self.id_padrao

    # -------------------------------------------------------------- conversões
    def json(self, texto, onde):
        """O texto como está, se o Postgres o aceitar: a ordem dos campos importa."""
        if texto in (None, ""):
            return None
        trocou = []
        try:
            valor = json.loads(texto, parse_constant=lambda c: trocou.append(c))      # NaN e Infinity não são JSON: null
        except ValueError:
            self.avisos[f"{onde}: JSON ilegível, ficou vazio"] += 1
            return None
        return db.json_texto(valor) if trocou else texto

    def pasta(self, antiga):
        """A pasta dos autos no lugar novo. O caminho gravado é o do servidor antigo, mesmo que --dados seja uma cópia."""
        if not antiga:
            return None
        partes = PurePosixPath(antiga.replace("\\", "/")).parts
        if "trabalho" not in partes:
            self.avisos["processos: pasta dos autos fora de trabalho/, ficou vazia"] += 1
            return None
        i = len(partes) - 1 - partes[::-1].index("trabalho")
        return str(DADOS.joinpath("trabalho", *partes[i + 1:]))

    def recifrar(self, texto):
        return cripto.cifrar(self.fernet.decrypt(texto.encode("ascii")).decode("utf-8"))

    # -------------------------------------------------------------- gravação
    def copiar_tabela(self, con, tabela):
        colunas, dos_json, instantes = (c.split() for c in TABELAS[tabela])
        existentes = {r["name"] for r in self.antigo.execute(f"PRAGMA table_info({tabela})")}
        colunas = [c for c in colunas if c in existentes]
        novas = []
        for r in self.linhas(tabela):
            pid = r["id"] if tabela == "processos" else r.get("processo_id")
            if tabela != "processos" and pid is not None and pid not in self.processos:
                self.avisos[f"{tabela}: registro de processo que não existe mais"] += 1
                if tabela != "consultas_tribunal":
                    continue
                r["processo_id"] = None
            for c in dos_json:
                r[c] = self.json(r[c], f"{tabela}.{c}")
            for c in instantes:
                r[c] = r[c] or (db.agora() if tabela in OBRIGATORIOS.get(c, ()) else None)
            if "usuario_id" in colunas:
                r["usuario_id"] = self.usuario(r["usuario_id"])
            if tabela == "processos":
                self.processos.add(r["id"])
                self.processo(r)
            if tabela == "renuncias_projudi":
                r["ato"] = r["ato"] or "{}"
            novas.append(tuple(r[c] for c in colunas))
        if novas:
            con.executemany(f"INSERT INTO {tabela}({', '.join(colunas)}) VALUES({', '.join('?' * len(colunas))})", novas)
        if tabela == "intimacoes_recebidas":       # ninguém é avisado do que já tinha chegado
            con.execute("UPDATE intimacoes_recebidas SET avisada_em=?", (db.agora(),))
        con.execute(f"SELECT setval(pg_get_serial_sequence('viajud.{tabela}', 'id'), COALESCE((SELECT MAX(id) FROM {tabela}), 1), "
                    f"EXISTS(SELECT 1 FROM {tabela}))")
        return len(novas)

    def processo(self, r):
        r["pasta"] = self.pasta(r["pasta"])
        if r["bloqueado_por"] is not None:
            r["bloqueado_por"] = self.usuario(r["bloqueado_por"], exigir=False)
            r["bloqueado_em"] = r["bloqueado_em"] if r["bloqueado_por"] else None
        if r["status"] in EM_ANDAMENTO:
            r.update(status="erro", mensagem="Interrompido: o servidor foi trocado. Tente de novo.")
        dados = db.json_carregar(r["dados"])
        if isinstance(dados, dict) and isinstance(dados.get("cadastro"), dict) and dados["cadastro"].get("usuario_id"):
            dados["cadastro"]["usuario_id"] = self.usuario(dados["cadastro"]["usuario_id"])
            r["dados"] = db.json_texto(dados)

    def config(self, con):
        valores = {r["chave"]: r["valor"] for r in self.linhas("config")}
        if "consultas_hora" not in valores and valores.get("chat_consultas_hora"):
            valores["consultas_hora"] = valores["chat_consultas_hora"]
        novos = {}
        for chave, valor in valores.items():
            if SEGREDO.fullmatch(chave):
                if not valor:
                    continue
                try:
                    novos[chave] = self.recifrar(valor)
                except (InvalidToken, ValueError):
                    self.avisos[f"{chave}: não abriu com a chave.key; cadastre de novo"] += 1
            elif chave in OPCOES or DO_SISTEMA.fullmatch(chave):
                novos[chave] = valor
        con.executemany("INSERT INTO config(chave, valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor",
                        list(novos.items()))
        return len(novos)

    def outras(self, con):
        indices = [(r["serie"], r["competencia"], format(Decimal(repr(r["valor"])), "f"), r["fonte"]) for r in self.linhas("indices")]
        con.executemany("INSERT INTO indices(serie, competencia, valor, fonte) VALUES(?,?,?,?) ON CONFLICT(serie, competencia) "
                        "DO UPDATE SET valor=excluded.valor, fonte=excluded.fonte", indices)
        listas = [(r["sistema"], r["atualizado_em"] or None, r["mensagem"], self.json(r["avisos"], "listas.avisos"),
                   r["atualizado_em"] or None) for r in self.linhas("listas")]
        con.executemany("INSERT INTO listas(sistema, atualizado_em, mensagem, avisos, tentativa_em) VALUES(?,?,?,?,?) ON CONFLICT(sistema) "
                        "DO UPDATE SET atualizado_em=excluded.atualizado_em, mensagem=excluded.mensagem, avisos=excluded.avisos, "
                        "tentativa_em=excluded.tentativa_em, falhas=0", listas)
        certificados = 0
        for r in self.linhas("certificado_projudi"):
            try:
                segredo = self.recifrar(r["segredo"])
            except (InvalidToken, ValueError):
                self.avisos["certificado: não abriu com a chave.key; cadastre o .pfx de novo"] += 1
                continue
            con.execute("INSERT INTO certificado_projudi(id, segredo, titular, validade, digital) VALUES(1,?,?,?,?) ON CONFLICT(id) DO "
                        "UPDATE SET segredo=excluded.segredo, titular=excluded.titular, validade=excluded.validade, digital=excluded.digital",
                        (segredo, r["titular"], r["validade"], r["digital"]))
            certificados += 1
        return {"indices": len(indices), "listas": len(listas), "certificado": certificados}

    # --------------------------------------------------------------- arquivos
    def copiar_pastas(self):
        if self.origem == DADOS:
            return
        for nome in PASTAS:
            if (self.origem / nome).is_dir():
                print(f"Copiando {nome}/…", flush=True)
                # Singleton*: travas do Chromium que rodava no servidor antigo.
                shutil.copytree(self.origem / nome, DADOS / nome, dirs_exist_ok=True, symlinks=True,
                                ignore=shutil.ignore_patterns("Singleton*") if nome == "perfis" else None)

    def ajustar_arquivos(self):
        """O que está cifrado ou assinado com os dados antigos dentro das pastas: as sessões dos tribunais e o dono dos anexos."""
        for sessao in (DADOS / "perfis").glob("*.sessao"):
            try:
                sessao.write_text(self.recifrar(sessao.read_text(encoding="ascii")), encoding="ascii")
            except (InvalidToken, ValueError):
                sessao.unlink()                          # sem ela, o robô faz um login novo
        for meta in (DADOS / "anexos-protocolo").glob("*.json"):
            dados = json.loads(meta.read_text(encoding="utf-8"))
            dados["usuario_id"] = self.usuario(dados["usuario_id"])
            meta.write_text(json.dumps(dados), encoding="utf-8")

    def rodar(self, simular):
        totais = {}
        self.processos = set()
        try:
            with db.conexao() as con:
                con.execute("BEGIN IMMEDIATE")
                self.conferir(con)
                self.agentes(con)
                totais["config"] = self.config(con)
                for tabela in TABELAS:
                    totais[tabela] = self.copiar_tabela(con, tabela)
                totais.update(self.outras(con))
                if simular:
                    raise _Simulado
                self.copiar_pastas()
        except _Simulado:
            pass
        else:
            self.ajustar_arquivos()
        return totais


class _Simulado(Exception):
    """Desfaz a transação da simulação."""


def main(argumentos=None):
    ap = argparse.ArgumentParser(description="Importa os dados do Viajud antigo (SQLite) para o libredesk.")
    ap.add_argument("--dados", required=True, help="pasta de dados antiga, com viajud.db e chave.key")
    ap.add_argument("--usuario", action="append", default=[], metavar="LOGIN=EMAIL", help="agente do libredesk de um usuário antigo")
    ap.add_argument("--padrao", metavar="EMAIL", help="agente que fica com os registros dos demais usuários")
    ap.add_argument("--simular", action="store_true", help="confere e conta, sem gravar nada")
    a = ap.parse_args(argumentos)
    try:
        usuarios = {}
        for par in a.usuario:
            login, sinal, email = par.partition("=")
            if not sinal or not login.strip() or not email.strip():
                raise Recusado(f"Use --usuario login=email (recebi {par}).")
            usuarios[login.strip()] = email.strip()
        cripto.conferir()
        db.iniciar()
        db.exclusivo(espera_s=0)                 # o robô precisa estar parado
        importador = Importador(a.dados, usuarios, a.padrao)
        totais = importador.rodar(a.simular)
    except (Recusado, RuntimeError) as e:
        print(e, file=sys.stderr)
        return 1
    for tabela, n in totais.items():
        print(f"{n:>7}  {tabela}")
    for aviso, n in importador.avisos.items():
        print(f"Atenção: {aviso} ({n})")
    print("Simulação: nada foi gravado." if a.simular else f"Importado. Arquivos em {DADOS}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
