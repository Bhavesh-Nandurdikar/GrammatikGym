// ESLint is held at v9. See "Known limitations" in docs/ARCHITECTURE.md.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    ignores: ['.expo/**', 'coverage/**', 'dist/**'],
  },
]);
