import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/.expo/**',
      '**/web-build/**',
      '**/coverage/**',
      '**/.gradle/**',
      '**/.venv/**',
      '.claude/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'packages/api-types/src/generated/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Code guidelines section 2 (docs/engineering/code-guidelines.md): function shape.
    // Existing violations are frozen in eslint-suppressions.json (ESLint bulk suppressions);
    // the file may only shrink. Update it with: pnpm lint:suppress-update
    rules: {
      'max-lines-per-function': ['error', { max: 120, skipBlankLines: false, skipComments: false }],
      'max-depth': ['error', 3],
      'max-params': ['error', 5],
      'no-restricted-syntax': [
        'error',
        {
          selector: ':function FunctionDeclaration',
          message: 'No function declared inside another function: move it to module level.',
        },
        {
          selector:
            ':function VariableDeclarator[init.type=/^(ArrowFunctionExpression|FunctionExpression)$/]',
          message:
            'No named function assigned inside another function: move it to module level (inline arrows as call arguments, e.g. useCallback(() => ..., []), are fine).',
        },
      ],
    },
  },
  {
    // apps/client/SKILL.md: features use src/platform, never native modules directly.
    files: ['apps/client/**/*.{ts,tsx}'],
    ignores: ['apps/client/src/platform/**', 'apps/client/test/**'],
    rules: {
      '@typescript-eslint/no-require-imports': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'expo-secure-store',
                'expo-camera',
                'expo-image-picker',
                'expo-document-picker',
                'expo-sharing',
                'expo-local-authentication',
                'expo-haptics',
                'expo-file-system',
                'expo-file-system/*',
                'react-native-vision-camera',
              ],
              message:
                'Use the adapters in src/platform (usePlatform()); native modules are imported only there.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
);
