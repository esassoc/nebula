// @ts-check
// CI gate for the bypassSecurityTrust* ban. Runs only that rule, so warnings or errors elsewhere in the full lint
// config neither block nor hide it. Run with: npm run lint:sanitizer (the web Dockerfile runs it before building).
const tseslint = require('typescript-eslint');
const sanitizerRule = require('./eslint.sanitizer-rule');

module.exports = tseslint.config(
  {
    ignores: ['**/generated/**/*', 'node_modules/**/*'],
  },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    // Disable directives name rules this gate doesn't load; reporting them here is noise.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
  },
  sanitizerRule,
);
