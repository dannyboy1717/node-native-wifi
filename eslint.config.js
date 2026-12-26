const js = require('@eslint/js');
const globals = require('globals');
const node = require('eslint-plugin-n');
const prettier = require('eslint-config-prettier');

module.exports = [
  { ignores: ['native/build/', 'native/prebuilds/'] },
  js.configs.recommended,
  node.configs['flat/recommended-script'],
  {
    // Development-only code: it may use dev dependencies and exit codes.
    files: ['scripts/**/*.js', 'test/**/*.js', 'eslint.config.js'],
    rules: {
      'n/no-unpublished-require': 'off',
      'n/no-process-exit': 'off'
    }
  },
  {
    files: ['**/__test__/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } }
  },
  prettier
];
