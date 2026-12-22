const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const ROOT = path.resolve(__dirname, '..')
const WEB = path.join(ROOT, 'frontend')

const config = getDefaultConfig(__dirname)

// What the app takes from the web: the Portuguese texts and the pure rules of the Viajud screens.
config.watchFolders = [path.join(ROOT, 'i18n'), path.join(WEB, 'apps/main/src/features/viajud/lib')]

config.resolver.resolveRequest = (context, name, platform) => {
  if (name === '@main/api/viajud') {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'src/shared/webApi.ts') }
  }
  // The web's rules use the app's own packages, even where the web's node_modules exists.
  if (context.originModulePath.startsWith(WEB + path.sep) && !/^[./]/.test(name)) {
    const origin = path.join(__dirname, 'package.json')
    return context.resolveRequest({ ...context, originModulePath: origin }, name, platform)
  }
  return context.resolveRequest(context, name, platform)
}

module.exports = config
