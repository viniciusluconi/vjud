"""API interna do robô dos tribunais. Só o app em Go fala com ela, com o token (docs/viajud.md).

Rode com: python -m app (um processo só, em 127.0.0.1:8765)
"""
import asyncio
import hmac
import json
import os
import secrets
import time
import traceback
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Body, Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field, StrictBool
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from . import VERSAO, anexos_protocolo, capa, certificado, consulta_tribunal, cripto, db, eproc, eproc_renuncia, gerador
from . import horario, imagens, pipeline, protocolo, relacionados, renuncia, sistemas
from .config import DIAGNOSTICO, NOME_SISTEMA, ORIGENS_2G, SISTEMAS, SISTEMAS_EPROC, SOFTWARE, TRIBUNAL, eh_eproc

class RespostaJSON(JSONResponse):
    def render(self, content):
        return super().render(horario.horarios_da_resposta(content))


def _token():
    return (os.environ.get("VIAJUD_TOKEN") or "").strip()


@asynccontextmanager
async def _vida(_app):
    if not _token():
        raise RuntimeError("Defina VIAJUD_TOKEN: o token que o app usa para falar com o robô.")
    await run_in_threadpool(_partida)
    yield
    await run_in_threadpool(_aguardar_atos)


def _aguardar_atos(limite_s=100):
    """Ao parar: o protocolo ou a renúncia que está no tribunal chega ao fim antes de o navegador fechar."""
    fim = time.monotonic() + limite_s
    while (time.monotonic() < fim
           and any(nav.estado.get("tarefa") in ("protocolar", "renunciar") for nav in list(sistemas._NAV.values()))):
        time.sleep(0.5)


def _partida():
    horario.configurar_processo()
    cripto.conferir()
    db.iniciar()
    db.exclusivo()
    # O que o robô deixou no meio ao parar: o que não chegou ao tribunal falhou; o que pode ter chegado fica incerto.
    protocolo.recuperar()
    eproc.recuperar()
    renuncia.recuperar()
    try:
        capa.preencher_existentes()          # classe e juízo dos processos coletados antes (uma vez por processo)
    except Exception:  # noqa: BLE001 - só a exibição depende disso
        traceback.print_exc()
    pipeline.iniciar()


app = FastAPI(default_response_class=RespostaJSON, title="Viajud", version=VERSAO, docs_url=None, redoc_url=None,
              openapi_url=None, lifespan=_vida)

SEGREDOS = {f"{s}_{c}" for s in SISTEMAS for c in ("usuario", "senha", "totp")}


def _sistema_da_chave(chave):
    """O sistema de uma chave de configuração ("eproc_tjsc_senha" é do eproc_tjsc, não do "eproc"):
    o prefixo de sistema mais longo que casa."""
    return max((s for s in SISTEMAS if chave.startswith(s + "_")), key=len, default=None)


@app.middleware("http")
async def _seguranca(request: Request, call_next):
    if request.url.path != "/api/robo/saude":
        esperado, recebido = _token(), request.headers.get("x-robo-token") or ""
        if not esperado or not hmac.compare_digest(recebido.encode("utf-8", "replace"), esperado.encode("utf-8")):
            return JSONResponse({"detail": "Requisição recusada."}, status_code=401)
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.exception_handler(RequestValidationError)
async def _corpo_invalido(_request, _erro):
    return JSONResponse({"detail": "Confira os dados enviados."}, status_code=422)


@app.exception_handler(Exception)
async def _falha_inesperada(_request, erro):
    return JSONResponse({"detail": pipeline.mensagem_amigavel(erro)}, status_code=500)


def usuario(request: Request):
    """Quem pediu, informado pelo app (que já conferiu o login e as permissões)."""
    uid = request.headers.get("x-usuario-id") or ""
    if not (uid.isascii() and uid.isdigit() and len(uid) < 19):
        raise HTTPException(400, "O pedido não informa o usuário.")
    u = db.um("SELECT id, nome FROM usuarios WHERE id=?", (int(uid),))
    if not u:
        raise HTTPException(403, "Usuário não encontrado.")
    return {**u, "admin": request.headers.get("x-usuario-admin") == "1"}


def admin(u=Depends(usuario)):
    if not u["admin"]:
        raise HTTPException(403, "Só um administrador pode fazer isso.")
    return u


def _recusa(e):
    raise HTTPException(400, str(e))


IdProcesso = Annotated[int, Field(strict=True, gt=0, le=2**63 - 1)]


# ---------------------------------------------------------------------- robô
@app.get("/api/robo/saude")
def saude():
    return {"ok": True}


@app.get("/api/robo/estado")
def estado():
    return {"sistemas": {s: {"nome": NOME_SISTEMA[s], "tribunal": TRIBUNAL[s], "software": SOFTWARE[s],
                             "segundo_grau": s in ORIGENS_2G, "grupo": ORIGENS_2G.get(s),
                             "configurado": sistemas.configurado(s), "suspenso": sistemas.suspensao(s),
                             "ocupado": sistemas.ocupado(s), "atualizando": pipeline.ATUALIZANDO[s],
                             "fila": pipeline.FILA_COLETA[s].qsize(), "navegador": sistemas.estado(s)} for s in SISTEMAS},
            "soffice": bool(gerador.soffice()), "certificado": certificado.info()}


@app.post("/api/robo/listas/{sistema}")
def atualizar_lista(sistema: str):
    if sistema not in SISTEMAS:
        raise HTTPException(400, "Sistema desconhecido.")
    if not sistemas.configurado(sistema):
        raise HTTPException(400, f"Cadastre o usuário e a senha do {NOME_SISTEMA[sistema]} em Configurações.")
    return {"iniciado": pipeline.atualizar_lista(sistema)}


def _processo(pid):
    r = pipeline.carregar(pid)
    if not r:
        raise HTTPException(404, "Processo não encontrado.")
    return r


class PedidoColeta(BaseModel):
    modo: Literal["gerar", "coletar"] = "gerar"
    pedido: str | int


@app.post("/api/robo/processos/{pid}/coletar")
async def coletar(pid: int, dados: PedidoColeta):
    """Responde só no fim. Enquanto espera a vez e lê os autos, não ocupa uma das threads das outras rotas."""
    await run_in_threadpool(_processo, pid)
    try:
        return await asyncio.wrap_future(await run_in_threadpool(pipeline.coletar, pid, dados.modo, dados.pedido))
    except TimeoutError as e:
        raise HTTPException(504, pipeline.mensagem_amigavel(e)) from None
    except pipeline.Recusado as e:
        raise HTTPException(409, str(e)) from None
    except (sistemas.ErroSistema, RuntimeError) as e:
        raise HTTPException(400, pipeline.mensagem_amigavel(e)) from None
    except Exception as e:  # noqa: BLE001 - o motivo já está no registro do servidor
        raise HTTPException(500, pipeline.mensagem_amigavel(e)) from None


class PedidoCancelamento(BaseModel):
    pedido: str | int


@app.post("/api/robo/processos/{pid}/cancelar")
def cancelar(pid: int, dados: PedidoCancelamento):
    return {"ok": True, "em_andamento": pipeline.cancelar(pid, dados.pedido)}


@app.get("/api/robo/processos/{pid}/assinatura")
def assinatura(pid: int):
    _processo(pid)
    return {"assinatura": pipeline.assinatura_coletada(pid)}


class PedidoDocumento(BaseModel):
    texto: str = Field(min_length=1)
    nome: str
    subpasta: str | None = None
    sem_timbrado: bool = False
    tipo: Literal["peca", "calculo"] = "peca"


@app.post("/api/robo/gerar")
def gerar(dados: PedidoDocumento):
    try:
        return gerador.produzir(**dados.model_dump())
    except RuntimeError as e:
        raise HTTPException(500, str(e)) from None


class PedidoRelacionado(BaseModel):
    numero: str | None = None
    movimento: str | None = None


@app.post("/api/robo/processos/{pid}/relacionado")
def relacionado(pid: int, dados: PedidoRelacionado = Body(default_factory=PedidoRelacionado)):
    r = _processo(pid)
    if dados.movimento:
        return relacionados.documento(r, dados.numero or "", dados.movimento)
    return relacionados.indice(r)


class PedidoImagens(BaseModel):
    maximo: int = imagens.LIMITE_PAGINAS


@app.post("/api/robo/processos/{pid}/imagens")
def paginas_escaneadas(pid: int, dados: PedidoImagens = Body(default_factory=PedidoImagens)):
    _processo(pid)
    try:
        return {"imagens": imagens.escaneadas(pid, dados.maximo)}
    except RuntimeError as e:
        raise HTTPException(500, str(e)) from None


# ----------------------------------------------------------------- processos
@app.post("/api/processos/cadastrar")
def cadastrar_processo(dados: dict = Body(default_factory=dict), u=Depends(usuario)):
    """Cadastra pelo número um processo que não veio da lista de intimações (pesquisa no tribunal, só eproc)."""
    try:
        r, novo = consulta_tribunal.cadastrar(u, str(dados.get("numero") or "")[:40],
                                              str(dados.get("sistema") or "").strip() or None)
    except consulta_tribunal.Erro as e:
        raise HTTPException(409, str(e)) from None
    return {"id": r["id"], "numero": r["numero"], "novo": novo}


@app.post("/api/processos/{pid}/protocolar", status_code=202)
def protocolar(pid: int, dados: dict, u=Depends(usuario)):
    try:
        processo = db.um("SELECT sistema FROM processos WHERE id=?", (pid,))
        if processo and eh_eproc(processo["sistema"]):
            return eproc.iniciar(pid, json.dumps(dados), [], u)
        return protocolo.iniciar(pid, dados, u)
    except protocolo.ErroProtocolo as e:
        raise HTTPException(409, str(e)) from None


@app.post("/api/fila/eproc/protocolos/previa")
def previa_eproc(ids: list[IdProcesso] = Body(embed=True, min_length=1), u=Depends(usuario)):
    return eproc.previa(ids, u)


class ConsultaEvento(BaseModel):
    versao: int
    assinatura: str
    evento: str


@app.post("/api/processos/{pid}/eproc/opcoes")
def consultar_evento_eproc(pid: int, pedido: ConsultaEvento, u=Depends(usuario)):
    try:
        return eproc.opcoes(pid, u, pedido)
    except eproc.Erro as exc:
        raise HTTPException(409, str(exc)) from None


# Renúncia ao prazo no eproc: o evento "Renúncia ao Prazo", sem documentos, encerra todos os prazos do processo.
@app.post("/api/processos/{pid}/eproc/renuncia/previa")
def previa_renuncia_eproc(pid: int, u=Depends(usuario)):
    return eproc_renuncia.previa(pid, u)


@app.post("/api/processos/{pid}/eproc/renunciar", status_code=202)
def renunciar_eproc(pid: int, pedido: eproc_renuncia.Pedido, u=Depends(usuario)):
    try:
        return eproc_renuncia.iniciar(pid, pedido, u)
    except eproc.Erro as exc:
        raise HTTPException(409, str(exc)) from None


@app.post("/api/processos/{pid}/eproc/protocolar", status_code=202)
async def protocolar_eproc(pid: int, request: Request, u=Depends(usuario)):
    async with request.form() as form:
        pedidos = form.getlist("pedido")
        anexos = form.getlist("anexos")
        if (len(pedidos) != 1 or not isinstance(pedidos[0], str)
                or any(not isinstance(a, UploadFile) for a in anexos) or set(form) - {"pedido", "anexos"}):
            raise HTTPException(400, "Confira o pedido de protocolo e os PDFs selecionados.")
        try:
            return await run_in_threadpool(eproc.iniciar, pid, pedidos[0], anexos, u)
        except eproc.Erro as exc:
            raise HTTPException(409, str(exc)) from None


class PedidoProtocolo(BaseModel):
    id: IdProcesso
    versao: int
    assinatura: str
    tipo: str
    catalogo_token: str = ""
    urgente: bool = False
    anexos: list[dict] = Field(default_factory=list, max_length=10)   # [{token, descricao}] (anexos_protocolo)


# Anexo do computador para o protocolo do Projudi: sobe ao ser escolhido; o pedido de protocolo leva o token.
@app.post("/api/processos/{pid}/protocolo/anexos")
async def anexo_protocolo(pid: int, request: Request, u=Depends(usuario)):
    async with request.form() as form:
        arquivo = form.get("arquivo")
        if not hasattr(arquivo, "read"):
            raise HTTPException(400, "Envie o arquivo PDF.")
        conteudo = await arquivo.read(anexos_protocolo.LIMITE_BYTES + 1)
        nome = arquivo.filename
    try:
        return await run_in_threadpool(anexos_protocolo.receber, pid, nome, conteudo, u)
    except anexos_protocolo.ErroAnexo as e:
        raise HTTPException(400, str(e)) from None


@app.post("/api/fila/projudi/protocolos/previa")
def previa_protocolos(ids: list[IdProcesso] = Body(embed=True, min_length=1), u=Depends(usuario)):
    return protocolo.previa_lote(ids, u)


@app.post("/api/fila/projudi/protocolos/catalogo")
def catalogo_protocolo(id: IdProcesso = Body(embed=True), u=Depends(usuario)):
    try:
        return protocolo.catalogo(id, u)
    except protocolo.ErroProtocolo as exc:
        raise HTTPException(409, str(exc)) from None


@app.post("/api/fila/projudi/protocolos", status_code=202)
def protocolar_lote(itens: list[PedidoProtocolo] = Body(min_length=1), digital: str = Body(), u=Depends(usuario)):
    if len({item.id for item in itens}) != len(itens):
        raise HTTPException(400, "Um processo aparece mais de uma vez no lote.")
    enfileirados, recusados = [], []
    for item in itens:
        try:
            if not item.catalogo_token and protocolo.exige_catalogo(item.id):
                raise protocolo.ErroProtocolo("Abra a confirmação atualizada e escolha o movimento do catálogo do Projudi.")
            protocolo.iniciar(item.id, {**item.model_dump(), "digital": digital}, u)
        except protocolo.ErroProtocolo as e:
            recusados.append({"id": item.id, "motivo": str(e)})
        else:
            enfileirados.append(item.id)
    return {"enfileirados": enfileirados, "recusados": recusados}


@app.post("/api/processos/{pid}/protocolos/{prot}/conferir")
def conferir_protocolo(pid: int, prot: int, dados: dict, u=Depends(usuario)):
    try:
        processo = db.um("SELECT sistema FROM processos WHERE id=?", (pid,))
        modulo = eproc if processo and eh_eproc(processo["sistema"]) else protocolo
        modulo.conferir(pid, prot, dados, u)
    except protocolo.ErroProtocolo as e:
        _recusa(e)
    return {"ok": True}


ChaveAto = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]


class AlvoRenuncia(BaseModel):
    id: IdProcesso
    chave: ChaveAto


class PedidoRenuncia(AlvoRenuncia):
    versao: int
    assinatura: str
    confirmar: Literal[True]
    confirmar_pendencia_cliente: StrictBool = False


# Renúncia de prazo no Projudi: uma intimação por pedido. Num processo com várias, cada prazo tem a própria confirmação.
@app.post("/api/fila/projudi/renuncias/previa")
def previa_renuncia(alvo: AlvoRenuncia, u=Depends(usuario)):
    return renuncia.previa(alvo.id, alvo.chave, u)


@app.post("/api/fila/projudi/renuncias", status_code=202)
def renunciar(pedido: PedidoRenuncia, u=Depends(usuario)):
    try:
        renuncia.iniciar(pedido.model_dump(), u)
    except renuncia.ErroRenuncia as e:
        _recusa(e)
    return {"ok": True}


@app.post("/api/processos/{pid}/renuncias/{rid}/conferir")
def conferir_renuncia(pid: int, rid: int, dados: dict, u=Depends(usuario)):
    try:
        renuncia.conferir(pid, rid, dados, u)
    except renuncia.ErroRenuncia as e:
        _recusa(e)
    return {"ok": True}


# --------------------------------------------------------------- configurações
@app.get("/api/robo/config")
def ver_config():
    return {"config": {f"{s}_url_login": db.cfg_ler(f"{s}_url_login", "") or "" for s in SISTEMAS},
            "segredos": {f"{s}_{c}": cripto.segredo_definido(f"{s}_{c}") for s in SISTEMAS for c in ("usuario", "senha", "totp")},
            "sistemas": {s: sistemas.estado(s) for s in SISTEMAS}, "certificado": certificado.info(),
            "soffice": bool(gerador.soffice())}


@app.put("/api/config/certificado")
async def salvar_certificado(request: Request, u=Depends(admin)):
    # Limita inclusive transferências em blocos e mantém o arquivo em memória.
    corpo = bytearray()
    async for parte in request.stream():
        if len(corpo) + len(parte) > certificado.LIMITE_PFX * 4 // 3 + 16384:
            raise HTTPException(413, "O .pfx deve ter até 1 MB.")
        corpo.extend(parte)
    try:
        dados = json.loads(corpo)
    except (ValueError, UnicodeError):
        raise HTTPException(400, "Não foi possível ler o certificado enviado.") from None
    try:
        await run_in_threadpool(certificado.salvar, dados)
    except certificado.ErroCertificado as e:
        _recusa(e)
    return {"ok": True}


@app.delete("/api/config/certificado")
def remover_certificado(u=Depends(admin)):
    db.executar("DELETE FROM certificado_projudi WHERE id=1")
    return {"ok": True}


@app.put("/api/config/segredos")
@app.post("/api/config/segredos")
def gravar_segredos(dados: dict, u=Depends(admin)):
    valores = {}
    alterados = set()
    for k, v in (dados or {}).items():
        if k not in SEGREDOS or v is None:
            continue
        v = str(v)
        if not k.endswith("_senha"):
            v = v.strip()
        if k.endswith("_totp") and v:
            try:
                v = sistemas.segredo_totp(v)
            except (ValueError, TypeError):
                raise HTTPException(400, "Chave TOTP inválida. Cole a chave em base32 ou o endereço otpauth:// do QR code.") from None
        if v:
            valores[k] = v
    urls = {s + "_url_login": str(dados[s + "_url_login"] or "").strip()
            for s in SISTEMAS if s + "_url_login" in dados}
    for s in SISTEMAS_EPROC:
        if f"{s}_url_login" in urls:
            _validar_url_eproc(urls[f"{s}_url_login"], s)
    with db.conexao() as con:
        con.execute("BEGIN IMMEDIATE")
        for k, v in {**valores, **urls}.items():
            atual = con.execute("SELECT valor FROM config WHERE chave=?", (k,)).fetchone()
            anterior = atual[0] if atual else ""
            if (cripto.decifrar(anterior) if k in SEGREDOS else anterior) != v:
                con.execute("INSERT INTO config(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor",
                            (k, cripto.cifrar(v) if k in SEGREDOS else v))
                alterados.add(_sistema_da_chave(k))
        for k in dados.get("limpar") or []:
            if k in SEGREDOS and con.execute("DELETE FROM config WHERE chave=?", (k,)).rowcount:
                alterados.add(_sistema_da_chave(k))
        for s in SISTEMAS_EPROC:
            if s in alterados:
                con.execute("INSERT INTO config(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor",
                            (f"{s}_renovar_sessao", secrets.token_hex(16)))
    for s in SISTEMAS:
        if s in alterados:
            sistemas.credenciais_alteradas(s)
    return {"ok": True}


def _validar_url_eproc(url, sistema="eproc"):
    if url and (not sistemas.host_eproc(url, sistema) or len(url) > 500):
        raise HTTPException(400, f"Use o endereço HTTPS do eproc de primeiro grau ou do login oficial do {TRIBUNAL[sistema]}.")


# ------------------------------------------------------- navegador dos tribunais
def _nav(sistema):
    if sistema not in SISTEMAS:
        raise HTTPException(400, "Sistema desconhecido.")
    return sistemas.navegador(sistema)


def _executar(sistema, comando, *args, timeout=240):
    try:
        return _nav(sistema).executar(comando, *args, timeout=timeout)
    except sistemas.ErroSistema as e:
        raise HTTPException(400, str(e))
    except TimeoutError:
        raise HTTPException(504, "O navegador do servidor está ocupado. Tente de novo em instantes.")


@app.post("/api/sistemas/{sistema}/testar")
def testar_sistema(sistema: str, u=Depends(usuario)):
    return _executar(sistema, "testar", timeout=480)      # até três tentativas de login, se o tribunal oscilar


@app.get("/api/sistemas/{sistema}/tela")
def tela(sistema: str, u=Depends(usuario)):
    r = _executar(sistema, "tela", timeout=90)
    return Response(r["imagem"], media_type="image/jpeg", headers={"X-Url": r["url"][:300]})


@app.post("/api/sistemas/{sistema}/clicar")
def clicar(sistema: str, dados: dict, u=Depends(usuario)):
    return _executar(sistema, "clicar", dados.get("x", 0), dados.get("y", 0))


@app.post("/api/sistemas/{sistema}/digitar")
def digitar(sistema: str, dados: dict, u=Depends(usuario)):
    return _executar(sistema, "digitar", dados.get("texto") or "")


@app.post("/api/sistemas/{sistema}/tecla")
def tecla(sistema: str, dados: dict, u=Depends(usuario)):
    return _executar(sistema, "tecla", dados.get("tecla") or "")


@app.post("/api/sistemas/{sistema}/rolar")
def rolar(sistema: str, dados: dict, u=Depends(usuario)):
    return _executar(sistema, "rolar", dados.get("dy", 400))


@app.post("/api/sistemas/{sistema}/inicio")
def ir_inicio(sistema: str, u=Depends(usuario)):
    return _executar(sistema, "ir_login")


@app.post("/api/sistemas/{sistema}/fechar")
def fechar_navegador(sistema: str, u=Depends(usuario)):
    return _executar(sistema, "sair")


@app.get("/api/sistemas/{sistema}/codigo")
def codigo_totp(sistema: str, u=Depends(admin)):
    return _executar(sistema, "codigo_atual", timeout=30)


@app.get("/api/diagnostico/{nome}")
def diagnostico(nome: str, u=Depends(usuario)):
    alvo = (DIAGNOSTICO / Path(nome).name)
    if not alvo.is_file():
        raise HTTPException(404, "Imagem não encontrada.")
    return FileResponse(alvo, media_type="image/png")
