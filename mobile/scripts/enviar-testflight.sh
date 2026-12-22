#!/bin/bash
# Archives the app and sends it to TestFlight, for internal tests only. It runs on the Mac of the workflow.
#
#   scripts/enviar-testflight.sh ensaio    archives and checks, without Apple's key and without sending
#   scripts/enviar-testflight.sh enviar    also signs with Apple's cloud certificate and sends
#
# No certificate nor profile is kept anywhere: Apple signs with the key of App Store Connect, which comes from the
# environment (APP_STORE_CONNECT_KEY_ID, APP_STORE_CONNECT_ISSUER_ID, APP_STORE_CONNECT_KEY and APPLE_TEAM_ID).
set -euo pipefail
cd "$(dirname "$0")/.."

MODO="${1:?Uso: enviar-testflight.sh ensaio | enviar}"
ARQUIVO=build/Vjud.xcarchive
APP="$ARQUIVO/Products/Applications/Vjud.app"
PLIST=ios/Vjud/Info.plist
plist() { /usr/libexec/PlistBuddy -c "$1" "$2"; }

# The date and the time in UTC, so every build has a larger number than the one before: 261222.2214
BUILD="$(date -u +%y%m%d).$((10#$(date -u +%H%M)))"
echo "Build $BUILD"
plist "Set :CFBundleVersion $BUILD" "$PLIST"
# Only the builds made for tests talk to a server on the same machine.
plist 'Delete :NSAppTransportSecurity:NSAllowsLocalNetworking' "$PLIST"

xcodebuild archive \
  -workspace ios/Vjud.xcworkspace -scheme Vjud -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$ARQUIVO" CODE_SIGNING_ALLOWED=NO |
  tee build-arquivo.log | xcbeautify --renderer github-actions

# Exporting only keeps what the app asks for (notifications) when it is already in a signature, so the archive is
# signed here with no identity. Apple's certificate takes its place at the end.
if [ -d "$APP/Frameworks" ]; then
  find "$APP/Frameworks" -maxdepth 1 \( -name '*.framework' -o -name '*.dylib' \) -exec codesign --force --sign - {} +
fi
codesign --force --sign - --generate-entitlement-der --entitlements ios/Vjud/Vjud.entitlements "$APP"

echo '--- Conferência do arquivo'
codesign --verify --deep "$APP"
DIREITOS="$(codesign -d --entitlements - --xml "$APP" 2>/dev/null)"
grep -q '<key>aps-environment</key><string>production</string>' <<<"$(tr -d '\n\t ' <<<"$DIREITOS")" ||
  { echo '::error::O arquivo não tem as notificações da Apple.'; exit 1; }
[ "$(plist 'Print :CFBundleVersion' "$APP/Info.plist")" = "$BUILD" ]
[ "$(plist 'Print :CFBundleIdentifier' "$APP/Info.plist")" = com.viniciusluconi.vjud ]
echo "SDK $(plist 'Print :DTSDKName' "$APP/Info.plist"), versão $(plist 'Print :CFBundleShortVersionString' "$APP/Info.plist")"
du -sh "$APP"

if [ "$MODO" = ensaio ]; then
  echo "Ensaio terminado: o arquivo do build $BUILD está pronto para a assinatura da Apple. Nada foi enviado."
  exit 0
fi

CHAVES="$(mktemp -d)"
trap 'rm -rf "$CHAVES"' EXIT
CHAVE="$CHAVES/AuthKey_$APP_STORE_CONNECT_KEY_ID.p8"
(umask 077 && printf '%s\n' "$APP_STORE_CONNECT_KEY" >"$CHAVE")

cat >build/exportar.plist <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>method</key><string>app-store-connect</string>
    <key>destination</key><string>upload</string>
    <key>signingStyle</key><string>automatic</string>
    <key>teamID</key><string>$APPLE_TEAM_ID</string>
    <key>testFlightInternalTestingOnly</key><true/>
    <key>manageAppVersionAndBuildNumber</key><false/>
    <key>uploadSymbols</key><true/>
  </dict>
</plist>
XML

node scripts/testflight.js conferir
# The rsync of Homebrew, when it comes first in the PATH, breaks this step.
PATH="/usr/bin:/bin:/usr/sbin:/sbin" xcodebuild -exportArchive \
  -archivePath "$ARQUIVO" -exportPath build/exportado -exportOptionsPlist build/exportar.plist \
  -allowProvisioningUpdates -authenticationKeyPath "$CHAVE" \
  -authenticationKeyID "$APP_STORE_CONNECT_KEY_ID" -authenticationKeyIssuerID "$APP_STORE_CONNECT_ISSUER_ID"
node scripts/testflight.js aguardar "$BUILD"
