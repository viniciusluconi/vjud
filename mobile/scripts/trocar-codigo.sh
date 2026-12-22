#!/bin/bash
# Puts the app's code of today in an app already compiled for the simulator. The native part takes most of the
# time of a build and rarely changes, so the workflow keeps it from one run to the next.
#
#   scripts/trocar-codigo.sh <Vjud.app>
set -euo pipefail
cd "$(dirname "$0")/.."

APP="$(cd "$1" && pwd)"
# The step of Xcode's own build, with what Xcode would tell it.
export PROJECT_ROOT="$PWD" CONFIGURATION=Release PLATFORM_NAME=iphonesimulator
export CONFIGURATION_BUILD_DIR="$(dirname "$APP")" UNLOCALIZED_RESOURCES_FOLDER_PATH="$(basename "$APP")"
export ENTRY_FILE="$(node -e "require('expo/scripts/resolveAppEntry')" "$PWD" ios absolute | tail -n 1)"
export CLI_PATH="$(node -p "require.resolve('@expo/cli', { paths: [require.resolve('expo/package.json')] })")"
export BUNDLE_COMMAND=export:embed
rm -rf "$APP/main.jsbundle" "$APP/assets"
node_modules/react-native/scripts/react-native-xcode.sh
[ -s "$APP/main.jsbundle" ]
# What was signed changed.
codesign --force --sign - --preserve-metadata=identifier,entitlements,flags "$APP"
