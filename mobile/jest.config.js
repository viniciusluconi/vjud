// The web's rules run here with the app's compiler too, together with the tests they already have.
const WEB_RULES = '<rootDir>/../frontend/apps/main/src/features/viajud/lib'

// The HTML parser and its parts are only published as ES modules, which Jest has to translate.
const ES_MODULES = 'htmlparser2|domhandler|domutils|domelementtype|dom-serializer|entities'
const { transformIgnorePatterns } = require('jest-expo/ios/jest-preset')

module.exports = {
  preset: 'jest-expo/ios',
  // Animations run without their native half.
  resolver: 'react-native-reanimated/jest/resolver',
  roots: ['<rootDir>/src', '<rootDir>/scripts', WEB_RULES],
  setupFilesAfterEnv: ['<rootDir>/testes/preparar.ts'],
  testMatch: ['**/*.test.{ts,tsx,js}'],
  moduleDirectories: ['node_modules', '<rootDir>/node_modules'],
  transformIgnorePatterns: transformIgnorePatterns.map((pattern) =>
    pattern.replace('(.pnpm|', `(.pnpm|${ES_MODULES}|`)
  ),
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@web/viajud/(.*)$': `${WEB_RULES}/$1.js`,
    '^@web/textos$': '<rootDir>/../i18n/pt-BR.json',
    '^@main/api/viajud$': '<rootDir>/src/shared/webApi.ts',
    '^vitest$': '<rootDir>/testes/vitest.ts'
  }
}
