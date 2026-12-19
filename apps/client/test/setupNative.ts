import Module from 'node:module';
import { beforeEach } from 'vitest';
import './setup';
import * as reactNative from './stubs/react-native-native';
import * as safeArea from './stubs/react-native-safe-area-context';
import * as svg from './stubs/react-native-svg';
import * as netInfo from './stubs/netinfo';
import { moduleRegistry, nativeStubs, resetNativeStubs } from './stubs/native/modules';

/**
 * The phone adapters load Expo modules with `require()` when they are called. Node's own `require` ignores the
 * bundler's aliases, so the stubs are handed out here, at the one place every `require` passes: `Module._load`.
 * The aliased packages are answered with the same stand-ins the imports get (CommonJS files such as expo-router's theming
 * `require` them) and a required image or font is a number, as in the bundle. A module that is not in the registry loads as usual (and fails in Node, as it would without a device).
 */
interface Loader {
  _load(request: string, parent: unknown, isMain: boolean): unknown;
}
/** Packages the project aliases for `import`; CommonJS files of other packages `require` them under the same name. */
const ALIASED: Record<string, unknown> = {
  'react-native': reactNative,
  'react-native-safe-area-context': safeArea,
  'react-native-svg': svg,
  '@react-native-community/netinfo': netInfo,
  // a native view that Node cannot load (extensionless ES imports); the stack header only asks whether it exists
  'expo-glass-effect': {
    isLiquidGlassAvailable: () => false,
    GlassView: () => null,
    GlassContainer: () => null,
  },
};
// React Native sets this global; CommonJS packages read it as a bare name
(globalThis as { __DEV__?: boolean }).__DEV__ = true;

const ASSET = /\.(png|jpe?g|gif|webp|ttf|otf)$/;
const loader = Module as unknown as Loader;
const original = loader._load;

loader._load = function load(request: string, parent: unknown, isMain: boolean): unknown {
  if (ASSET.test(request)) return 1; // an image or font: the bundler gives its number, nothing here draws it
  const stub = ALIASED[request] ?? moduleRegistry(nativeStubs())[request];
  return stub === undefined ? original.call(this, request, parent, isMain) : stub;
};

beforeEach(() => {
  resetNativeStubs();
});
