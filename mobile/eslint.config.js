const { defineConfig, globalIgnores } = require('eslint/config')
const expo = require('eslint-config-expo/flat')
const globals = require('globals')

const COLOR = '/^(#[0-9a-fA-F]{3,8}|rgba?\\(.*|hsla?\\(.*)$/'

module.exports = defineConfig([
  globalIgnores(['ios/*', 'android/*', 'dist/*', '.expo/*', '**/*.generated.ts', 'expo-env.d.ts']),
  expo,
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}', 'src/theme/**'],
    rules: {
      'no-console': 'error',
      // Colours come from the theme, which comes from the web.
      'no-restricted-syntax': [
        'error',
        {
          selector: `Literal[value=${COLOR}]`,
          message: 'Use a cor do tema (useTheme), não um valor solto.'
        }
      ],
      // Every request goes through src/api/client.ts, which knows the session, the deadlines and the errors.
      'no-restricted-globals': ['error', { name: 'fetch', message: 'Use src/api/client.ts.' }]
    }
  },
  { files: ['src/api/client.ts'], rules: { 'no-restricted-globals': 'off' } },
  { files: ['*.js', 'scripts/**', 'testes/**'], languageOptions: { globals: globals.node } },
  { files: ['**/*.test.js'], languageOptions: { globals: globals.jest } }
])
