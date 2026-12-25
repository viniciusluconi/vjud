const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const ROOT = path.resolve(__dirname, '..')
const WEB = path.join(ROOT, 'frontend')

const config = getDefaultConfig(__dirname)

// Where the texts and the rules that the app takes from the web are. Only what is imported goes in the app.
config.watchFolders = [
  path.join(ROOT, 'i18n'),
  path.join(WEB, 'apps/main/src'),
  path.join(WEB, 'shared-ui/constants'),
  path.join(WEB, 'shared-ui/utils'),
  path.join(ROOT, 'internal/countries')
]

// The aliases are those of tsconfig.json.
config.resolver.resolveRequest = (context, name, platform) => {
  // The web's rules use the app's own packages, even where the web's node_modules exists.
  if (context.originModulePath.startsWith(WEB + path.sep) && !/^[./]/.test(name)) {
    const origin = path.join(__dirname, 'package.json')
    return context.resolveRequest({ ...context, originModulePath: origin }, name, platform)
  }
  return context.resolveRequest(context, name, platform)
}

module.exports = config
