#!/bin/bash
# Opens the app on the iPhone's simulator against the real server with fictitious data, walks through its screens
# and leaves their pictures in capturas/. It runs on the Mac of the workflow, after the build for the simulator.
#
#   scripts/simulador.sh <program of the server, built for this Mac>
set -euo pipefail
cd "$(dirname "$0")/.."

SERVIDOR="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
APP=build/simulador/Build/Products/Release-iphonesimulator/Vjud.app
APARELHO_NOME='iPhone 18 Pro'
TRABALHO="$PWD/build/ficticio"
BANCO="$PWD/build/postgres"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DISABLE_UPDATE_CHECK=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=300000

echo '::group::Banco, fila e servidor com dados fictícios'
# Homebrew may have to compile them, and then it takes hours.
MAC="osx-$(uname -m | sed s/x86_//)"
curl -fsSL -o build/micromamba \
  "https://github.com/mamba-org/micromamba-releases/releases/download/${MICROMAMBA:?}/micromamba-$MAC"
chmod +x build/micromamba
build/micromamba create --yes --quiet --no-rc --root-prefix build/mamba --prefix build/programas \
  --channel conda-forge postgresql=17 redis-server=8
PATH="$PWD/build/programas/bin:$PATH"
initdb -D "$BANCO" -U libredesk --auth=trust --encoding=UTF8 --locale=C >/dev/null
pg_ctl -D "$BANCO" -l build/postgres.log -w -o '-c listen_addresses=127.0.0.1' start
redis-server --port 6379 --daemonize yes --dir "$PWD/build" >/dev/null
chmod +x "$SERVIDOR"
node testes/ficticio/iniciar.mjs --binario "$SERVIDOR" --pasta "$TRABALHO" \
  --dsn postgres://libredesk:libredesk@127.0.0.1:5432 >build/ficticio.log 2>&1 &
AMBIENTE=$!
node testes/ficticio/antigo.mjs 9140 9100 &
ANTIGO=$!
trap 'kill "$AMBIENTE" "$ANTIGO" 2>/dev/null || true' EXIT
for _ in $(seq 120); do
  [ -f "$TRABALHO/ambiente.json" ] && break
  kill -0 "$AMBIENTE" 2>/dev/null || { cat build/ficticio.log; exit 1; }
  sleep 1
done
curl -fsS -w '\n' http://localhost:9100/api/v1/app/info
echo '::endgroup::'

echo '::group::Simulador'
UDID="$(xcrun simctl list devices available -j | node -e '
  const { devices } = JSON.parse(require("fs").readFileSync(0, "utf8"))
  const ios = Object.keys(devices).filter((name) => /iOS/.test(name)).sort().reverse()
  console.log(ios.flatMap((name) => devices[name]).find((device) => device.name === process.argv[1]).udid)
' "$APARELHO_NOME")"
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
xcrun simctl spawn "$UDID" defaults write 'Apple Global Domain' AppleLanguages -array pt-BR
xcrun simctl spawn "$UDID" defaults write 'Apple Global Domain' AppleLocale -string pt_BR
xcrun simctl shutdown "$UDID"
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
xcrun simctl status_bar "$UDID" override --time '09:41' --batteryState charged --batteryLevel 100 \
  --wifiBars 3 --cellularBars 4
xcrun simctl install "$UDID" "$APP"
echo '::endgroup::'

if ! command -v maestro >/dev/null; then
  curl -fsSL -o build/maestro.zip \
    "https://github.com/mobile-dev-inc/maestro/releases/download/cli-${MAESTRO:?}/maestro.zip"
  unzip -q build/maestro.zip -d build
  PATH="$PWD/build/maestro/bin:$PATH"
fi

# The ids of the fictitious office change at each start; the walk knows them by name.
id() { node -p "require('$TRABALHO/ids.json').$1"; }
NOMES=(
  -e "PROCESSO=$(id "processos['projudi-completo'].id")"
  -e "INCERTO=$(id "processos['projudi-incerto'].id")"
  -e "PROTOCOLO=$(id "processos['cenario-projudi-protocolo-incerto'].id")"
  -e "LENTO=$(id "processos['cenario-projudi-protocolo-lento'].id")"
  -e "WHATSAPP=$(id "conversas['whatsapp-longa'].uuid")"
  -e "EMAIL=$(id "conversas['email-contrato'].uuid")"
  -e "FOTO=$(id "conversas['comprovante'].uuid")"
  -e "CONTATO=$(id "contatos['marcos.antunes']")"
)
# Runs a command and gives it up when it takes too long, so the other walks still show their pictures, or with 75 when the
# tool says that it lost the simulator: it would stay there for ever.
VIGIA='
  $| = 1;
  my $limit = shift;
  my $pid = open(my $out, "-|", "sh", "-c", q(exec "$@" 2>&1), "sh", @ARGV) or die;
  $SIG{ALRM} = sub { kill 9, $pid; exit 124 };
  alarm $limit;
  while (<$out>) { print; if (/Device became unreachable/) { kill 9, $pid; exit 75 } }
  close $out;
  exit($? >> 8);
'
percorrer() {
  local registros resultado vez
  for vez in 1 2; do
    registros="build/maestro-$1-$2-$vez" resultado=0
    perl -e "$VIGIA" 900 \
      maestro --device "$UDID" test --debug-output "$registros" --flatten-debug-output \
      "${NOMES[@]}" "testes/simulador/$1.yaml" || resultado=$?
    # They are among the tool's own records.
    mkdir -p "capturas/$2" "$registros"
    find "$registros" -path '*/takeScreenshot/*' -name '*.png' -exec mv {} "capturas/$2/" \;
    # What was sent to the court is never sent again.
    [ "$resultado" = 75 ] && [ "$1" != protocolo ] || break
  done
  return "$resultado"
}
# A walk that fails does not keep the others from showing their pictures.
FALHOU=0
xcrun simctl ui "$UDID" appearance light
percorrer claro claro || FALHOU=1
percorrer toques claro || FALHOU=1
percorrer protocolo claro || FALHOU=1
PEDIDOS="$(curl -fsS http://127.0.0.1:9101/_ficticio/pedidos)"
[ "$(jq -c '[.por_processo[].protocolar | values]' <<<"$PEDIDOS")" = '[1,1]' ] || {
  echo "::error::O tribunal simulado devia ter recebido um protocolo de cada processo: $(jq -c .por_processo <<<"$PEDIDOS")"
  FALHOU=1
}
xcrun simctl ui "$UDID" appearance dark
percorrer escuro escuro || FALHOU=1
percorrer toques escuro || FALHOU=1
exit "$FALHOU"
