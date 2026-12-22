"""Páginas escaneadas dos autos, em JPEG, para a IA ler o que o texto (ou o OCR) não traz: marcas, carimbos e manuscritos."""
import base64
import json
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from . import db

LIMITE_PAGINAS = 40
DPI = 110


def escaneadas(pid, maximo=LIMITE_PAGINAS):
    """As páginas dos documentos que vão na íntegra para a análise e não têm texto próprio, do mais recente ao mais antigo."""
    restam = max(0, min(LIMITE_PAGINAS, int(maximo)))
    r = db.um("SELECT pasta FROM processos WHERE id=?", (pid,))
    pasta = Path(r["pasta"]) if r and r["pasta"] else None
    if not restam or not pasta or not (pasta / "pacote.json").is_file():
        return []
    if not shutil.which("pdftoppm"):
        raise RuntimeError("O conversor de páginas (poppler) não está instalado no servidor.")
    pacote = json.loads((pasta / "pacote.json").read_text(encoding="utf-8"))
    docs = [d for d in pacote.get("documentos") or []
            if d.get("integra", True) and (d.get("sem_texto") or d.get("ocr")) and d.get("arquivo")]
    imagens = []
    with TemporaryDirectory(prefix="fl-imagens-") as tmp:
        for i, d in enumerate(sorted(docs, key=lambda d: -(d.get("evento") or 0))):
            if restam <= 0:
                break
            pdf = pasta / "documentos" / d["arquivo"]
            if not pdf.is_file():
                continue
            base = Path(tmp) / f"d{i}"
            try:
                subprocess.run(["pdftoppm", "-jpeg", "-r", str(DPI), "-f", "1", "-l", str(restam), str(pdf), str(base)],
                               capture_output=True, timeout=300)
            except subprocess.TimeoutExpired:
                continue                          # um PDF defeituoso não impede os outros
            for pagina in sorted(Path(tmp).glob(f"d{i}-*.jpg"), key=lambda p: int(p.stem.rsplit("-", 1)[1])):
                imagens.append({"ref": d.get("ref") or "", "pagina": int(pagina.stem.rsplit("-", 1)[1]),
                                "media_type": "image/jpeg", "dados": base64.b64encode(pagina.read_bytes()).decode("ascii")})
                pagina.unlink()
                restam -= 1
    return imagens
