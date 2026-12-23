#!/bin/bash
# Archives the app, has Apple sign it and sends it to TestFlight, for internal tests only. It runs on the Mac of
# Codemagic (codemagic.yaml).
#
# No certificate nor profile is kept anywhere: Apple signs in its cloud with the key of App Store Connect, which has to
# be an administrator's.
set -euo pipefail
cd "$(dirname "$0")/.."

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

xcodebuild archive -quiet \
  -workspace ios/Vjud.xcworkspace -scheme Vjud -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$ARQUIVO" CODE_SIGNING_ALLOWED=NO

# Exporting only keeps what the app asks for (notifications) when it is already in a signature, so the archive is
# signed here with no identity. Apple's certificate takes its place at the end.
if [ -d "$APP/Frameworks" ]; then
  find "$APP/Frameworks" -maxdepth 1 \( -name '*.framework' -o -name '*.dylib' \) -exec codesign --force --sign - {} +
fi
codesign --force --sign - --generate-entitlement-der --entitlements ios/Vjud/Vjud.entitlements "$APP"
codesign --verify --deep "$APP"

CHAVES="$(mktemp -d)"
trap 'rm -rf "$CHAVES"' EXIT
CHAVE="$CHAVES/AuthKey_$APP_STORE_CONNECT_KEY_IDENTIFIER.p8"
(umask 077 && printf '%s\n' "$APP_STORE_CONNECT_PRIVATE_KEY" >"$CHAVE")

cat >build/exportar.plist <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>method</key><string>app-store-connect</string>
    <key>destination</key><string>upload</string>
    <key>signingStyle</key><string>automatic</string>
    <key>teamID</key><string>$(node scripts/testflight.js equipe)</string>
    <key>testFlightInternalTestingOnly</key><true/>
    <key>manageAppVersionAndBuildNumber</key><false/>
    <key>uploadSymbols</key><true/>
  </dict>
</plist>
XML

# The rsync of Homebrew, when it comes first in the PATH, breaks this step.
PATH="/usr/bin:/bin:/usr/sbin:/sbin" xcodebuild -exportArchive \
  -archivePath "$ARQUIVO" -exportPath build/exportado -exportOptionsPlist build/exportar.plist \
  -allowProvisioningUpdates -authenticationKeyPath "$CHAVE" \
  -authenticationKeyID "$APP_STORE_CONNECT_KEY_IDENTIFIER" -authenticationKeyIssuerID "$APP_STORE_CONNECT_ISSUER_ID"
node scripts/testflight.js aguardar "$BUILD"
