import js from '@eslint/js';
import globals from 'globals';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import reactNative from 'eslint-plugin-react-native';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

/** Function-shape selectors (code guidelines section 2), reused by blocks that add selectors. */
const functionShapeSelectors = [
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
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      'docs/demo/**',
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
  // CE05: strict, type-aware rules for the TypeScript of apps/ and packages/ (the files a tsconfig covers).
  // Today's findings are frozen in eslint-suppressions.json; new ones fail.
  ...tseslint.configs.strictTypeChecked.map((config) => ({
    ...config,
    files: ['apps/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
  })),
  {
    files: ['apps/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['apps/bff/vitest.config.ts', 'packages/*/vitest.config.ts'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  // CE05: sonarjs recommended (bugs and code smells) and import-x/no-cycle for all TypeScript of apps/ and packages/.
  {
    ...sonarjs.configs.recommended,
    files: ['apps/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
  },
  {
    files: ['apps/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
    plugins: { 'import-x': importX },
    settings: {
      'import-x/extensions': ['.ts', '.tsx', '.cts', '.mts', '.js', '.jsx', '.cjs', '.mjs'],
      'import-x/resolver-next': [createTypeScriptImportResolver()],
    },
    rules: { 'import-x/no-cycle': 'error' },
  },
  {
    // CE05, MB07: hooks rules for the React code (client and admin); exhaustive-deps is part of the recommended set.
    files: ['apps/client/**/*.{ts,tsx}', 'apps/admin/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // CE05: accessibility of what renders in a browser: the admin app and the client's web build.
    ...jsxA11y.flatConfigs.recommended,
    files: ['apps/client/**/*.tsx', 'apps/admin/**/*.tsx'],
  },
  {
    // MB07: React Native rules. Colour and font-size literals are already forbidden by the selectors below.
    files: ['apps/client/**/*.{ts,tsx}'],
    plugins: { 'react-native': reactNative },
    rules: {
      'react-native/no-unused-styles': 'error',
      'react-native/split-platform-components': 'error',
      'react-native/no-single-element-style-arrays': 'error',
    },
  },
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
          paths: [
            {
              name: 'react-native',
              importNames: ['Pressable', 'TouchableOpacity', 'TouchableHighlight'],
              message:
                'Use Tap from components/ui: it enforces the 44 pt minimum tap target (MB05).',
            },
          ],
          patterns: [
            {
              group: [
                'expo-secure-store',
                'expo-camera',
                'expo-image-picker',
                'expo-document-picker',
                'expo-sharing',
                'expo-local-authentication',
                'expo-screen-capture',
                'expo-haptics',
                'expo-file-system',
                'expo-file-system/*',
                'expo-auth-session',
                'expo-web-browser',
                'expo-crypto',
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
    // MB05: ui.tsx wraps the raw Pressable once.
    files: ['apps/client/src/components/ui.tsx'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // MB07: colours and font sizes come from the design tokens (apps/client/src/theme), never literals.
    // Repeats the function-shape selectors because a rule replaces, not merges.
    files: ['apps/client/src/**/*.{ts,tsx}'],
    ignores: ['apps/client/src/theme/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...functionShapeSelectors,
        {
          selector: 'Literal[value=/^#[0-9a-fA-F]{3,8}$/]',
          message: 'Hard-coded colour: add a token in apps/client/src/theme and use it.',
        },
        {
          selector: 'Literal[value=/^(rgb|hsl)a?[(]/i]',
          message: 'Hard-coded colour: add a token in apps/client/src/theme and use it.',
        },
        {
          selector: "Property[key.name='fontSize'] > Literal[raw=/^[0-9]/]",
          message: 'Hard-coded font size: use a type token from apps/client/src/theme (type.*).',
        },
      ],
    },
  },
  {
    // MB11: nothing reaches the device log except through src/diagnostics/deviceLog.ts, which scrubs personal data.
    files: ['apps/client/src/**/*.{ts,tsx}'],
    ignores: ['apps/client/src/diagnostics/deviceLog.ts'],
    rules: { 'no-console': 'error' },
  },
  {
    files: ['scripts/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
);
