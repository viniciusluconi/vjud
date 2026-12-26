// The web's rules run here with the app's compiler too, together with the tests they already have. Only the files the
// app imports are named: many of the others beside them need Vue.
const MAIN = '<rootDir>/../frontend/apps/main/src'
const SHARED_UI = '<rootDir>/../frontend/shared-ui'
const WEB_RULES = [
  `${MAIN}/features/viajud/lib/*`,
  `${MAIN}/features/aiThread/aiThread`,
  `${MAIN}/features/conversation/{quickReplies,whatsappLinkedBlock,whatsappTemplate}`,
  `${MAIN}/features/conversation/list/conversationSearch`,
  `${MAIN}/features/conversation/message/{aiSuggestion,messageDeliveryStatus,messageTime,whatsappFormat}`,
  `${MAIN}/features/conversation/message/attachment/{attachmentKinds,documentKinds,transcript}`,
  `${MAIN}/features/conversation/newChat/newChat`,
  `${MAIN}/features/conversation/sidebar/sharedMedia`,
  `${MAIN}/features/conversation/voice/levels`,
  `${MAIN}/features/mediaHub/{hubItems,sentDates}`,
  `${MAIN}/features/search/highlight`,
  `${MAIN}/utils/{email-recipients,email-sender}`,
  `${SHARED_UI}/utils/avatar`
]

// The HTML parser and its parts are only published as ES modules, which Jest has to translate.
const ES_MODULES = 'htmlparser2|domhandler|domutils|domelementtype|dom-serializer|entities'
const { transform, transformIgnorePatterns } = require('jest-expo/ios/jest-preset')
const [babel, options] = transform['\\.[jt]sx?$']

module.exports = {
  preset: 'jest-expo/ios',
  // Animations run without their native half.
  resolver: 'react-native-reanimated/jest/resolver',
  roots: ['<rootDir>/src', '<rootDir>/scripts', MAIN, `${SHARED_UI}/utils`],
  setupFilesAfterEnv: ['<rootDir>/testes/preparar.ts'],
  testMatch: [
    '<rootDir>/{src,scripts}/**/*.test.{ts,tsx,js}',
    ...WEB_RULES.map((rule) => `${rule}.test.js`)
  ],
  moduleDirectories: ['node_modules', '<rootDir>/node_modules'],
  transform: {
    // As it goes in the app: React's compiler keeps what was drawn while its values are the same ones, and what a screen
    // reads outside of them would only be seen to grow old there.
    '/mobile/src/.+\\.tsx?$': [
      babel,
      { ...options, caller: { ...options.caller, supportsReactCompiler: true } }
    ],
    '/frontend/.+\\.test\\.js$': [
      babel,
      { ...options, plugins: [require.resolve('./testes/dynamicImport.js')] }
    ]
  },
  transformIgnorePatterns: transformIgnorePatterns.map((pattern) =>
    pattern.replace('(.pnpm|', `(.pnpm|${ES_MODULES}|`)
  ),
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@web/viajud/(.*)$': `${MAIN}/features/viajud/lib/$1.js`,
    '^@web/textos$': '<rootDir>/../i18n/pt-BR.json',
    '^@main/api/viajud$': '<rootDir>/src/shared/webApi.ts',
    '^@main/(.*)$': `${MAIN}/$1`,
    '^@shared-ui/(.*)$': `${SHARED_UI}/$1`,
    '^@countries$': '<rootDir>/../internal/countries/countries.json',
    '^vitest$': '<rootDir>/testes/vitest.ts'
  }
}
