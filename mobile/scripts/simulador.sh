#!/bin/bash
# Opens the app on the iPhone's simulator against the real server with fictitious data, walks through its screens
# and leaves their pictures in capturas/. It runs on the Mac of the workflow, after the build for the simulator.
#
#   scripts/simulador.sh <program of the server, built for this Mac>
set -euo pipefail
cd "$(dirname "$0")/.."

SERVIDOR="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
APP=build/simulador/Build/Products/Release-iphonesimulator/Vjud.app
APARELHO_NOME='iPhone 17 Pro'
TRABALHO="$PWD/build/ficticio"
BANCO="$PWD/build/postgres"
export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 HOMEBREW_NO_ENV_HINTS=1
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DISABLE_UPDATE_CHECK=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=300000

echo '::group::Banco, fila e servidor com dados fictícios'
brew install --quiet postgresql@17 redis
PATH="$(brew --prefix postgresql@17)/bin:$PATH"
initdb -D "$BANCO" -U libredesk --auth=trust --encoding=UTF8 --locale=C >/dev/null
pg_ctl -D "$BANCO" -l build/postgres.log -w -o '-c listen_addresses=127.0.0.1' start
redis-server --port 6379 --daemonize yes --dir "$PWD/build" >/dev/null
chmod +x "$SERVIDOR"
node testes/ficticio/iniciar.mjs --binario "$SERVIDOR" --pasta "$TRABALHO" \
  --dsn postgres://libredesk:libredesk@127.0.0.1:5432 >build/ficticio.log 2>&1 &
AMBIENTE=$!
trap 'kill "$AMBIENTE" 2>/dev/null || true' EXIT
for _ in $(seq 120); do
  [ -f "$TRABALHO/ambiente.json" ] && break
  kill -0 "$AMBIENTE" 2>/dev/null || { cat build/ficticio.log; exit 1; }
  sleep 1
done
curl -fsS http://localhost:9100/api/v1/app/info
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
  -e "WHATSAPP=$(id "conversas['whatsapp-longa'].uuid")"
  -e "EMAIL=$(id "conversas['email-contrato'].uuid")"
  -e "CONTATO=$(id "contatos['marcos.antunes']")"
)
percorrer() {
  mkdir -p "capturas/$2"
  maestro --device "$UDID" test --debug-output "build/maestro-$1" \
    -e "PASTA=capturas/$2" "${NOMES[@]}" "testes/simulador/$1.yaml"
}
# A walk that fails does not keep the others from showing their pictures.
FALHOU=0
xcrun simctl ui "$UDID" appearance light
percorrer claro claro || FALHOU=1
percorrer protocolo claro || FALHOU=1
PEDIDOS="$(curl -fsS http://127.0.0.1:9101/_ficticio/pedidos)"
[ "$(jq '[.por_processo[].protocolar // 0] | add // 0' <<<"$PEDIDOS")" = 1 ] || {
  echo "::error::O tribunal simulado devia ter recebido um protocolo: $(jq -c .por_processo <<<"$PEDIDOS")"
  FALHOU=1
}
# The app opens again with the session kept in the Keychain.
xcrun simctl ui "$UDID" appearance dark
percorrer escuro escuro || FALHOU=1
exit "$FALHOU"
