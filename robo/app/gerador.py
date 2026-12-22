"""Geração do PDF/DOCX com o timbrado do escritório (gerar_peticao.py). O texto chega pronto do app em Go."""
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from . import horario
from .config import GERADOR, MOTOR, SAIDA, TIMBRADO

TIPOS = ("peca", "calculo")
FALHA = "Não foi possível montar o PDF/DOCX da peça. Tente de novo; se repetir, avise o administrador."
_TRAVA_NOMES = threading.Lock()


def limpar_nome(s, maximo=150):
    s = re.sub(r'[\\/:*?"<>|\r\n\t]+', " ", str(s or "")).strip(" .")
    return re.sub(r"\s+", " ", s)[:maximo].strip() or "Documento"


def nome_unico(pasta: Path, base, extensoes):
    nome, n = base, 2
    while any((pasta / f"{nome}{e}").exists() for e in extensoes):
        nome = f"{base} ({n})"
        n += 1
    return nome


def pasta_do_dia(sub=None):
    p = SAIDA / horario.hoje().isoformat()
    if sub:
        p = p / sub
    p.mkdir(parents=True, exist_ok=True)
    return p


def _soffice_windows():
    """Pastas do LibreOffice no Windows. soffice.com é a versão de console: ela só
    termina quando a conversão acaba, enquanto soffice.exe devolve o controle na hora."""
    if os.name != "nt":
        return []
    raizes = [os.environ.get(v) for v in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")]
    return [str(Path(r) / "LibreOffice" / "program" / nome)
            for nome in ("soffice.com", "soffice.exe") for r in raizes if r]


def soffice():
    for c in (os.environ.get("SOFFICE"), shutil.which("soffice.com"), shutil.which("soffice"),
              shutil.which("libreoffice"), *_soffice_windows(),
              "/usr/bin/soffice", "/usr/lib/libreoffice/program/soffice", "/opt/libreoffice/program/soffice"):
        if c and Path(c).exists():
            return c
    return None


def gerar(txt: Path, destino_sem_ext: Path, sem_timbrado=False, modelo_com_campos=False):
    """Roda o gerador do escritório. Devolve (código, stdout, stderr); código 2 = peça bloqueada.
    sem_timbrado: sem o cabeçalho e o rodapé do timbrado (o demonstrativo de cálculo).
    modelo_com_campos: modelo em branco pedido expressamente (aceita campos a preencher entre colchetes)."""
    env = os.environ.copy()
    so = soffice()
    if so:
        env["SOFFICE"] = so
    args = [sys.executable, str(GERADOR), str(txt), "--saida", str(destino_sem_ext), "--timbrado", str(TIMBRADO)]
    if sem_timbrado:
        args.append("--sem-timbrado")
    if modelo_com_campos:
        args.append("--modelo-com-campos")
    if not so:
        args.append("--sem-pdf")
    p = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace", env=env,
                       cwd=str(MOTOR), timeout=600)
    return p.returncode, p.stdout or "", p.stderr or ""


def arquivos_gerados(destino_sem_ext: Path, tipo_base="peca"):
    out = []
    for ext, rotulo in ((".pdf", "PDF"), (".docx", "DOCX")):
        f = Path(f"{destino_sem_ext}{ext}")      # o nome tem pontos (nº CNJ): não usar with_suffix
        if f.exists():
            out.append({"tipo": f"{tipo_base}_{ext[1:]}", "rotulo": rotulo, "nome": f.name,
                        "caminho": f.relative_to(SAIDA).as_posix()})
    return out


def _reservar(pasta: Path, nome_base):
    """Escolhe um nome livre e o ocupa com um DOCX vazio: duas peças ao mesmo tempo não recebem o mesmo nome."""
    with _TRAVA_NOMES:
        while True:
            nome = nome_unico(pasta, nome_base, [".pdf", ".docx"])
            try:
                (pasta / f"{nome}.docx").open("xb").close()
                return nome
            except FileExistsError:
                continue


def produzir(texto, nome, subpasta=None, sem_timbrado=False, tipo="peca"):
    """Monta o PDF e o DOCX na pasta do dia. Devolve {codigo, erro, arquivos}: 0 = pronto (só o DOCX, se a conversão para
    PDF falhou); 2 = o gerador recusou a peça, com o motivo em `erro`. Outra falha levanta RuntimeError."""
    if tipo not in TIPOS:
        raise ValueError("Tipo de documento desconhecido.")
    nome_base = limpar_nome(re.sub(r"[\x00-\x1f\x7f]+", " ", str(nome or "")))
    pasta = pasta_do_dia(limpar_nome(re.sub(r"[\x00-\x1f\x7f]+", " ", subpasta)) if subpasta else None)
    nome = _reservar(pasta, nome_base)
    reserva = pasta / f"{nome}.docx"
    arquivos = []
    try:
        with tempfile.TemporaryDirectory(prefix="fl-peca-") as tmp:
            txt = Path(tmp) / "peca.txt"
            txt.write_text(texto or "", encoding="utf-8")
            codigo, out, err = gerar(txt, pasta / nome, sem_timbrado=sem_timbrado)
        if codigo == 2:
            return {"codigo": 2, "erro": err.strip(), "arquivos": []}
        if reserva.is_file() and reserva.stat().st_size:
            arquivos = arquivos_gerados(pasta / nome, tipo)
        if codigo or not arquivos:
            print(f"Gerador (código {codigo}) em {nome}: {(err or out).strip()[-500:]}", flush=True)
        if not arquivos:
            raise RuntimeError(FALHA)
        # Só a conversão para PDF falhou: o DOCX vale, e o trabalho não se perde por isso.
        return {"codigo": 0, "erro": "", "arquivos": arquivos}
    except subprocess.TimeoutExpired:
        raise RuntimeError(FALHA) from None
    finally:
        if not arquivos and reserva.is_file() and not reserva.stat().st_size:
            reserva.unlink(missing_ok=True)
