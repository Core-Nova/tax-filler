import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import { coverageFor } from '../../scripts/lib/coverage-thresholds.mjs';

/**
 * Component tests render the real React Native components through react-native-web and
 * react-dom/server, so they need no device and no extra test library.
 */
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      // the package loads native code; tests use plain svg elements instead
      {
        find: /^react-native-svg$/,
        replacement: fileURLToPath(new URL('./test/stubs/react-native-svg.tsx', import.meta.url)),
      },
      {
        find: /^expo-constants$/,
        replacement: fileURLToPath(new URL('./test/stubs/expo-constants.ts', import.meta.url)),
      },
      {
        find: /^react-native-safe-area-context$/,
        replacement: fileURLToPath(
          new URL('./test/stubs/react-native-safe-area-context.tsx', import.meta.url),
        ),
      },
    ],
    extensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.js', '.json'],
  },
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    // the adapter tests of the native project (vitest.native.config.ts)
    exclude: [...configDefaults.exclude, 'test/native/**'],
    setupFiles: ['./test/setup.ts'],
    testTimeout: 20_000,
    // TP03: the minimum comes from the app type in docs/engineering/service-types.yaml
    coverage: coverageFor(fileURLToPath(new URL('.', import.meta.url))),
    server: { deps: { inline: [/react-native/, /@react-native/, /expo/] } },
  },
});
