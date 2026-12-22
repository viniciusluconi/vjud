# Robô dos tribunais

Serviço interno do módulo Viajud do libredesk. Entra no Projudi e no eproc com o Chromium (Playwright), lê as listas de intimações, baixa os
autos, **protocola petições e renuncia a prazos**, e monta o PDF e o DOCX com o timbrado. Não tem tela nem login: só o app em Go fala com
ele, com um token. A divisão do trabalho e a API estão em [docs/viajud.md](../docs/viajud.md).

O protocolo e a renúncia não têm volta. `sistemas.py`, `eproc_login.py`, `eproc_portal.py`, `projudi_protocolo.py`, `exportacao.py`,
`ocr.py` e `coletores/` foram validados em uso real: mude-os só com o caso do tribunal em mãos e com um teste.

## Variáveis de ambiente

| Variável | Para quê |
|---|---|
| `VIAJUD_DB_DSN` | Postgres do libredesk (obrigatória). As tabelas são criadas pelo app, com `--install` ou `--upgrade`. |
| `VIAJUD_TOKEN` | token que o app manda em `X-Robo-Token` (obrigatória) |
| `VIAJUD_CHAVE` | os 32 caracteres de `app.encryption_key` (obrigatória) |
| `VIAJUD_DADOS` | a pasta de `viajud.data_dir` (padrão `./dados`). O app e o robô gravam nela: rode os dois com o mesmo usuário. |
| `VIAJUD_HOST`, `VIAJUD_PORTA` | endereço (padrão `127.0.0.1` e `8765`). A imagem usa `0.0.0.0`: não publique a porta. |
| `VIAJUD_SEGUNDO_GRAU=1` | liga as origens de 2º grau |
| `VIAJUD_CHROMIUM` | outro executável do Chromium |

## Em desenvolvimento

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/playwright install chromium
export VIAJUD_DB_DSN=postgres://… VIAJUD_TOKEN=… VIAJUD_CHAVE=…
.venv/bin/python -m app
```

Precisa também de LibreOffice, tesseract (português), poppler e Java 17. O assinador do TJPR é instalado por
`sudo ASSINADOR=<pasta acima de robo/>/assinador-tjpr bash assinador/instalar.sh`; sem ele, o protocolo no Projudi é recusado antes de abrir
a intimação.

É um processo só. Um segundo robô no mesmo banco espera o primeiro sair e desiste em um minuto. Ao receber SIGTERM, ele espera até 100 s o
protocolo ou a renúncia que está no tribunal: dê esse prazo a quem o para (`stop_grace_period`, `TimeoutStopSec`). Interrompido antes disso,
o que não chegou ao tribunal volta como falha e o que pode ter chegado fica **incerto**, para conferência.

## Testes

```bash
PYTHON=.venv/bin/python bash testes/rodar.sh                # todos, em paralelo
PYTHON=.venv/bin/python bash testes/rodar.sh test_ocr       # um
```

Usam um Postgres em que se possa criar bancos (`VIAJUD_TESTE_DSN`), um banco descartável por teste e tribunais simulados no Chromium. Sem o
assinador do TJPR instalado, a assinatura é simulada; sem o tesseract, o teste do OCR é pulado (os dois avisam).

## Trazer os dados do Viajud antigo

Com o Viajud antigo na última versão e parado, sem protocolo em andamento, e com o robô parado:

```bash
python importar_sqlite.py --dados /var/lib/viajud --usuario vini=vini@escritorio.adv.br --padrao admin@escritorio.adv.br --simular
```

Confira os números e repita sem `--simular`. Vêm os processos (com o mesmo id), as versões, as regras, os índices, as listas, o certificado,
as credenciais (cifradas de novo), os protocolos, as renúncias e os arquivos. `--usuario` se repete, um por pessoa; `--padrao` fica com os
registros dos demais. Só entra num Viajud vazio, e tudo numa transação: se algo falhar, o banco fica como estava. Guarde a pasta antiga até
conferir.
