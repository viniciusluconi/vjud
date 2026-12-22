"""Banco Postgres do libredesk, esquema `viajud`. As tabelas são do app em Go (schema.sql e migrações); aqui só o uso.

O SQL do Viajud nasceu no SQLite e continua escrito do mesmo jeito: `?` nos parâmetros, linhas lidas pelo nome ou pela
posição, instantes como texto 'AAAA-MM-DD HH:MM:SS' em UTC e JSON como texto. A tradução fica toda neste módulo.

`BEGIN IMMEDIATE` abre o trecho "ler, conferir e gravar": vira a trava `pg_advisory_xact_lock(7605176)`, a mesma que o
app em Go pega antes de mudar a reserva, a situação ou o protocolo de um processo. Ela vale até o fim da transação.
"""
import atexit
import json
import os
import re
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone

import psycopg
from psycopg import IntegrityError  # noqa: F401 - quem grava confere por db.IntegrityError
from psycopg.types.string import TextLoader
from psycopg_pool import ConnectionPool

TRAVA_PROCESSOS = 7605176
TRAVA_ROBO = 7605177
ESPERA_S = 30                          # conexão e travas, como o timeout do SQLite
TABELAS = ("config", "processos", "listas", "certificado_projudi", "protocolos_projudi", "protocolos_eproc",
           "renuncias_projudi", "consultas_tribunal", "intimacoes_recebidas", "usuarios")
# Tabelas com id gerado: o INSERT devolve o id novo, como o lastrowid do SQLite.
_COM_ID = ("processos", "versoes", "regras", "protocolos_projudi", "protocolos_eproc", "renuncias_projudi",
           "consultas_tribunal", "intimacoes_recebidas")
_INSERT_COM_ID = re.compile(r"\s*INSERT\s+INTO\s+(?:%s)\b(?!.*\bRETURNING\b)" % "|".join(_COM_ID), re.I | re.S)
_PEDACOS = re.compile(r"'(?:[^']|'')*'|\?|%")

# As conexões do processo são uma de cada vez, como eram no SQLite: os trechos que leem e gravam sem BEGIN IMMEDIATE
# continuam sem se cruzar dentro do robô.
_TRAVA = threading.RLock()
_TRAVA_POOL = threading.Lock()
_pool = None
_guarda = None                         # conexão que segura a trava do robô enquanto ele roda


class Linha(tuple):
    """Linha do resultado: por nome (r["id"]), por posição (r[0]) e dict(r), como sqlite3.Row."""

    def __new__(cls, valores, nomes):
        linha = super().__new__(cls, valores)
        linha._nomes = nomes
        return linha

    def keys(self):
        return list(self._nomes)

    def __getitem__(self, chave):
        if isinstance(chave, str):
            try:
                chave = self._nomes[chave]
            except KeyError:
                raise IndexError(f"Coluna inexistente: {chave}") from None
        return super().__getitem__(chave)


def _linhas(cursor):
    nomes = {}
    for i, coluna in enumerate(cursor.description or ()):
        nomes.setdefault(coluna.name, i)
    return lambda valores: Linha(valores, nomes)


class _Instante(TextLoader):
    """TIMESTAMPTZ (a sessão está em UTC) como 'AAAA-MM-DD HH:MM:SS'."""

    def load(self, dado):
        return super().load(dado)[:19]


def _traduzir(sql):
    """`?` do SQLite → `%s` do psycopg, fora dos textos entre aspas; o % literal é dobrado."""
    if sql.strip().upper() == "BEGIN IMMEDIATE":
        return f"SELECT pg_advisory_xact_lock({TRAVA_PROCESSOS})"

    def trocar(m):
        achado = m[0]
        return "%s" if achado == "?" else achado.replace("%", "%%")
    return _PEDACOS.sub(trocar, sql)


def _parametros(params):
    # O Postgres não guarda o caractere nulo; um texto do tribunal com ele não pode impedir um registro.
    return tuple(p.replace("\x00", "") if isinstance(p, str) else p for p in params)


class Conexao:
    """A conexão como o código a usa: execute, executemany e linhas por nome."""

    def __init__(self, con):
        self._con = con

    def execute(self, sql, params=()):
        return self._con.execute(_traduzir(sql), _parametros(params))

    def executemany(self, sql, lista):
        cursor = self._con.cursor()
        cursor.executemany(_traduzir(sql), [_parametros(p) for p in lista])
        return cursor


def agora():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def _configurar(con):
    con.row_factory = _linhas
    con.adapters.register_loader("timestamptz", _Instante)
    con.adapters.register_loader("json", TextLoader)
    con.adapters.register_loader("jsonb", TextLoader)
    con.isolation_level = psycopg.IsolationLevel.READ_COMMITTED      # depois da trava, vale o que já foi gravado
    con.prepare_threshold = None      # uma atualização do libredesk pode mudar as tabelas com o robô rodando
    con.execute("SET search_path = viajud, public")
    con.execute("SET TIME ZONE 'UTC'")
    con.execute("SET datestyle = 'ISO'")
    con.execute(f"SET lock_timeout = '{ESPERA_S}s'")
    con.commit()


def _conexoes():
    global _pool
    with _TRAVA_POOL:
        if _pool is None:
            dsn = (os.environ.get("VIAJUD_DB_DSN") or "").strip()
            if not dsn:
                raise RuntimeError("Defina VIAJUD_DB_DSN: o endereço do Postgres do libredesk.")
            # check: a conexão que caiu com um reinício do Postgres é trocada antes do uso.
            _pool = ConnectionPool(dsn, min_size=1, max_size=8, timeout=ESPERA_S, configure=_configurar,
                                   check=ConnectionPool.check_connection, name="viajud-robo", open=True)
        return _pool


@atexit.register
def fechar():
    global _pool, _guarda
    with _TRAVA_POOL:
        if _pool is not None:
            _pool.close()
            _pool = None
        if _guarda is not None:
            _guarda.close()
            _guarda = None


@contextmanager
def conexao():
    with _TRAVA:
        with _conexoes().connection() as con:          # grava no fim; desfaz tudo se houver exceção
            yield Conexao(con)


def exclusivo(espera_s=60):
    """Só um robô por banco: dois abririam a mesma conta no tribunal, e a partida de um daria por interrompido o protocolo
    que o outro está fazendo. A trava é da sessão e cai com o processo; numa atualização, espera o anterior sair."""
    global _guarda
    if _guarda is not None and not _guarda.closed:
        return
    con = psycopg.connect(os.environ["VIAJUD_DB_DSN"], autocommit=True, connect_timeout=ESPERA_S)
    for opcao, valor in (("tcp_keepalives_idle", 30), ("tcp_keepalives_interval", 10), ("tcp_keepalives_count", 3)):
        con.execute(f"SET {opcao} = {valor}")
    limite = time.monotonic() + espera_s
    while not con.execute(f"SELECT pg_try_advisory_lock({TRAVA_ROBO})").fetchone()[0]:
        if time.monotonic() >= limite:
            con.close()
            raise RuntimeError("Outro robô já está usando este banco. Pare-o antes de iniciar este.")
        time.sleep(1)
    _guarda = con


def iniciar():
    """Confere que o esquema está lá. Quem cria e atualiza as tabelas é o app em Go."""
    with conexao() as con:
        faltam = [t for t in TABELAS if con.execute("SELECT to_regclass(?) AS t", (f"viajud.{t}",)).fetchone()["t"] is None]
    if faltam:
        raise RuntimeError("O banco não tem as tabelas do Viajud (" + ", ".join(faltam) + "). Instale ou atualize o libredesk "
                           "(--install ou --upgrade) antes de iniciar o robô.")


def um(sql, params=()):
    with conexao() as con:
        r = con.execute(sql, params).fetchone()
        return dict(r) if r else None


def todos(sql, params=()):
    with conexao() as con:
        return [dict(r) for r in con.execute(sql, params).fetchall()]


def executar(sql, params=()):
    """Executa um comando. Devolve (id da linha criada ou None, linhas alteradas)."""
    with conexao() as con:
        if _INSERT_COM_ID.match(sql):
            cur = con.execute(sql + " RETURNING id", params)
            r = cur.fetchone()
            return (r["id"] if r else None), cur.rowcount
        cur = con.execute(sql, params)
        return None, cur.rowcount


def json_carregar(texto, padrao=None):
    if not texto:
        return padrao
    try:
        return json.loads(texto)
    except Exception:
        return padrao


def json_texto(obj):
    return json.dumps(obj, ensure_ascii=False)


# --------------------------------------------------------------- configurações
def cfg_ler(chave, padrao=None):
    r = um("SELECT valor FROM config WHERE chave=?", (chave,))
    return r["valor"] if r else padrao


def cfg_int(chave, padrao, minimo, maximo):
    """Número inteiro da configuração, tolerante a valor inválido gravado (cai no padrão e respeita a faixa)."""
    try:
        valor = int(str(cfg_ler(chave, padrao)).strip())
    except (TypeError, ValueError):
        valor = padrao
    return max(minimo, min(maximo, valor))


def cfg_gravar(chave, valor):
    cfg_gravar_varios({chave: valor})


def cfg_gravar_varios(valores):
    with conexao() as c:
        c.executemany("INSERT INTO config(chave, valor) VALUES(?, ?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor",
                      valores.items())
