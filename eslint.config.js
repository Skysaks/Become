// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'dist-smoke/*', '.web-export/*', '_site/*', 'test-results/*', 'playwright-report/*', 'node_modules/*', '.expo/*'],
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      // The domain layer must stay pure: no React, Expo, SQLite or wall-clock globals.
      'no-restricted-imports': [
        'error',
        { patterns: ['react', 'react-native', 'expo*', '@/data/*', '@/ui/*', '@/application/*'] },
      ],
      'no-restricted-properties': ['error', { object: 'Date', property: 'now', message: 'Inject Clock instead.' }],
    },
  },
]);
