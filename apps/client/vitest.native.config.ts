import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { SHARED_WITH_PHONE } from './test/native/sharedWithPhone';

const stub = (name: string): string =>
  fileURLToPath(new URL(`./test/stubs/${name}`, import.meta.url));

/**
 * The "native" test project: the same components and adapters, resolved the way Metro resolves them for a phone
 * (`.android` and `.native` files before the plain file, never `.web`), with `Platform.OS` reporting a phone and the
 * Expo modules replaced by `test/stubs/native/modules.ts`. The web project is `vitest.config.ts`.
 *
 * Runs `test/native/*.test.ts` (the adapters) and the web tests listed in `test/native/sharedWithPhone.ts`
 * (platform-neutral tests that must hold on a phone too). See README, "Tests".
 */
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: stub('react-native-native.ts') },
      { find: /^react-native-svg$/, replacement: stub('react-native-svg.tsx') },
      { find: /^expo-constants$/, replacement: stub('expo-constants.ts') },
      {
        find: /^react-native-safe-area-context$/,
        replacement: stub('react-native-safe-area-context.tsx'),
      },
      { find: /^@react-native-community\/netinfo$/, replacement: stub('netinfo.ts') },
    ],
    extensions: [
      '.android.tsx',
      '.android.ts',
      '.native.tsx',
      '.native.ts',
      '.tsx',
      '.ts',
      '.js',
      '.json',
    ],
  },
  test: {
    include: ['test/native/**/*.test.{ts,tsx}', ...SHARED_WITH_PHONE],
    setupFiles: ['./test/setupNative.ts'],
    testTimeout: 20_000,
    server: { deps: { inline: [/react-native/, /@react-native/, /expo/] } },
  },
});
