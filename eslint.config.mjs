import js from '@eslint/js'
import globals from 'globals'

export default [
  { ignores: ['node_modules', 'playwright-report', 'test-results', '.venv'] },
  js.configs.recommended,
  {
    files: ['static/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.browser, L: 'readonly', module: 'readonly' },
    },
  },
]
