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
  icon: './assets/images/icone.png',
  backgroundColor: colors.light.background,
  ios: {
    bundleIdentifier: 'com.viniciusluconi.vjud',
    supportsTablet: false,
    icon: {
      light: './assets/images/icone.png',
      dark: './assets/images/icone-escuro.png',
      tinted: './assets/images/icone-tonalizado.png'
    },
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      CFBundleDevelopmentRegion: 'pt-BR',
      CFBundleLocalizations: ['pt-BR'],
      NSFaceIDUsageDescription: 'O Face ID protege a sua entrada no Vjud.',
      NSCameraUsageDescription: 'A câmera é usada para fotografar o que você envia nas conversas.',
      NSPhotoLibraryUsageDescription:
        'As fotos são usadas para enviar imagens nas conversas e no seu perfil.',
      NSPhotoLibraryAddUsageDescription:
        'O Vjud salva em Fotos as imagens e os vídeos que você escolher.',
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
      'expo-font',
      {
        fonts: ['Regular', 'Medium', 'SemiBold', 'Bold', 'Italic', 'BoldItalic'].map(
          (style) => `./assets/fonts/Inter-${style}.ttf`
        )
      }
    ],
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
    ['expo-secure-store', { faceIDPermission: 'O Face ID protege a sua entrada no Vjud.' }],
    ['expo-local-authentication', { faceIDPermission: 'O Face ID protege a sua entrada no Vjud.' }],
    [
      'expo-image-picker',
      {
        photosPermission: 'As fotos são usadas para enviar imagens nas conversas e no seu perfil.',
        cameraPermission: 'A câmera é usada para fotografar o que você envia nas conversas.',
        microphonePermission: 'O microfone é usado para gravar mensagens de voz.'
      }
    ],
    // Voice messages only play with the app open, so it does not ask for the background audio mode.
    [
      'expo-audio',
      {
        microphonePermission: 'O microfone é usado para gravar mensagens de voz.',
        enableBackgroundPlayback: false
      }
    ],
    ['expo-notifications', { mode: 'production' }]
  ],
  experiments: { typedRoutes: true, reactCompiler: true }
}

export default config
