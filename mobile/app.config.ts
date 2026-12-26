import type { ExpoConfig } from 'expo/config'

import { loadTheme } from './scripts/gerar-tema'

const { colors } = loadTheme()

// The server's address is a setting of the app, chosen on the sign-in screen. A build may bring one
// filled in (EXPO_PUBLIC_SERVIDOR), always with https.
const config: ExpoConfig = {
  name: 'Vjud',
  slug: 'vjud',
  scheme: 'vjud',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  platforms: ['ios', 'web'],
  backgroundColor: colors.light.background,
  ios: {
    bundleIdentifier: 'com.viniciusluconi.vjud',
    supportsTablet: false,
    icon: './assets/vjud.icon',
    config: { usesNonExemptEncryption: false },
    // Why the iPhone asks for each permission is only written here: the plugins below find it.
    infoPlist: {
      // The name under the icon. `name` above also names the native project, which stays as it was made.
      CFBundleDisplayName: 'VJud',
      CFBundleDevelopmentRegion: 'pt-BR',
      CFBundleLocalizations: ['pt-BR'],
      NSFaceIDUsageDescription: 'O Face ID protege a sua entrada no VJud.',
      NSCameraUsageDescription:
        'A câmera é usada para tirar as fotos que você envia nas conversas e as dos contatos.',
      NSPhotoLibraryUsageDescription:
        'As fotos são usadas nas conversas, no seu perfil e nos contatos.',
      // Who lets it see only some photos is not asked about it each time the app opens.
      PHPhotoLibraryPreventAutomaticLimitedAccessAlert: true,
      NSPhotoLibraryAddUsageDescription:
        'O VJud salva em Fotos as imagens e os vídeos que você escolher.',
      NSMicrophoneUsageDescription: 'O microfone é usado para gravar mensagens de voz.'
    },
    entitlements: { 'aps-environment': 'production' },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [
        {
          NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeEmailAddress',
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
        },
        {
          NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeDeviceID',
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
        }
      ]
    }
  },
  web: { bundler: 'metro', output: 'single' },
  plugins: [
    // Without the page that lists every route, which is only for development.
    ['expo-router', { sitemap: false }],
    'expo-localization',
    'expo-sharing',
    'expo-video',
    'expo-web-browser',
    [
      'expo-splash-screen',
      {
        image: './assets/images/abertura.png',
        imageWidth: 112,
        backgroundColor: colors.light.background,
        dark: {
          image: './assets/images/abertura-escura.png',
          backgroundColor: colors.dark.background
        }
      }
    ],
    'expo-secure-store',
    'expo-local-authentication',
    'expo-image-picker',
    // Voice messages only play with the app open, so it does not ask for the background audio mode.
    ['expo-audio', { enableBackgroundPlayback: false }],
    ['expo-notifications', { mode: 'production' }]
  ],
  experiments: { typedRoutes: true, reactCompiler: true }
}

export default config
