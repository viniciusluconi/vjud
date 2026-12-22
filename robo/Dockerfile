# Robô dos tribunais (docs/viajud.md). Escuta em todas as interfaces do contêiner: não publique a porta. Construa a partir de robo/:  docker build -t viajud-robo robo/
FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONUTF8=1 LANG=C.UTF-8 \
    PLAYWRIGHT_BROWSERS_PATH=/opt/viajud/navegadores \
    VIAJUD_DADOS=/dados \
    VIAJUD_HOST=0.0.0.0

# LibreOffice: PDF das peças. Tesseract e poppler: OCR e páginas em imagem. Java 17: assinador do TJPR (o JDK compila o
# adaptador). Liberation: a fonte equivalente à do timbrado. libatomic1: o Node que vem no Playwright.
RUN mkdir -p /usr/share/man/man1 \
 && apt-get update \
 && apt-get install -y --no-install-recommends \
      libreoffice-writer-nogui tesseract-ocr tesseract-ocr-por poppler-utils openjdk-17-jdk-headless \
      fonts-liberation fontconfig libatomic1 curl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/viajud/robo
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
 && playwright install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/*

# Assinador oficial do TJPR, conferido pelo SHA-256: baixa do portal do tribunal. O robô o procura em ../assinador-tjpr.
COPY assinador/ assinador/
RUN ASSINADOR=/opt/viajud/assinador-tjpr bash assinador/instalar.sh

COPY importar_sqlite.py ./
COPY motor/ motor/
COPY app/ app/

# A pasta de dados é a mesma do app em Go, e os dois gravam nela: rode-os com o mesmo usuário (--build-arg UID=...).
ARG UID=1000
RUN useradd --uid "$UID" --create-home viajud \
 && install -d -o viajud -g viajud -m 0750 /dados
USER viajud
VOLUME /dados
EXPOSE 8765

HEALTHCHECK --interval=30s --timeout=5s --start-period=90s \
  CMD curl -fsS "http://127.0.0.1:${VIAJUD_PORTA:-8765}/api/robo/saude" || exit 1

# tini recolhe os processos que o Chromium e o LibreOffice deixam. Um processo só: não aumente os workers.
ENTRYPOINT ["tini", "--"]
CMD ["python", "-m", "app"]
