#!/usr/bin/env bash
# Bateria de testes do robô, em paralelo. Cada teste roda num processo próprio, com banco e pasta de dados descartáveis:
# nem o banco nem os arquivos do escritório são tocados, e nenhum tribunal é chamado.
#
#   bash testes/rodar.sh                             # todos
#   bash testes/rodar.sh test_ocr test_exportacao    # só alguns
#
#   VIAJUD_TESTE_DSN   Postgres em que se possa criar bancos (padrão: postgres://libredesk:libredesk@127.0.0.1:5433/libredesk)
#   PYTHON             interpretador com as dependências (padrão: python3)
#   JUNTOS             testes ao mesmo tempo (padrão: um por processador, até 6)
#   LIMITE             segundos por teste (padrão: 600)
#   MOSTRAR            linhas do registro de cada falha (padrão: 12)
set -uo pipefail
TESTES="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PYTHON="${PYTHON:-python3}" LIMITE="${LIMITE:-600}" TESTES
NUCLEOS="$(nproc 2>/dev/null || echo 2)"
JUNTOS="${JUNTOS:-$(( NUCLEOS < 6 ? NUCLEOS : 6 ))}"
REGISTROS="$(mktemp -d "${TMPDIR:-/tmp}/viajud-testes.XXXXXX")"
export REGISTROS
trap 'rm -rf "$REGISTROS"' EXIT

ESCOLHIDOS=("${@%.py}")
if [ "$#" -eq 0 ]; then
  ESCOLHIDOS=()
  for arq in "$TESTES"/test_*.py; do ESCOLHIDOS+=("$(basename "$arq" .py)"); done
fi

um() {
  local nome="$1" inicio=$SECONDS situacao=ok
  # INT, e não TERM: o teste interrompido ainda apaga o banco dele.
  (cd "$TESTES" && PYTHONDONTWRITEBYTECODE=1 PYTHONUTF8=1 PYTHONPATH="$TESTES/..:$TESTES" \
    timeout -s INT -k 20 "$LIMITE" "$PYTHON" "$nome.py") >"$REGISTROS/$nome.log" 2>&1 || situacao=FALHA
  printf '%-6s%-28s%4ss\n' "$situacao" "$nome" "$((SECONDS - inicio))" | tee "$REGISTROS/$nome.fim"
}
export -f um

printf '%s\n' "${ESCOLHIDOS[@]}" | xargs -P "$JUNTOS" -I{} bash -c 'um {}'
FALHAS=0
for nome in "${ESCOLHIDOS[@]}"; do
  if ! grep -q '^ok' "$REGISTROS/$nome.fim" 2>/dev/null; then
    FALHAS=$((FALHAS + 1))
    printf '\n--- %s\n' "$nome"
    grep -v Deprecation "$REGISTROS/$nome.log" | tail -n "${MOSTRAR:-12}"
  fi
done
printf '\n%s passaram, %s falharam.\n' "$(( ${#ESCOLHIDOS[@]} - FALHAS ))" "$FALHAS"
[ "$FALHAS" -eq 0 ]
