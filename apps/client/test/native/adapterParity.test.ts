import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFakePlatform } from '../../src/platform/testing';
import { createNativeAdapters } from '../../src/platform/native';
import { createWebAdapters } from '../../src/platform/web';

/**
 * The platform interface (`src/platform/types.ts`) is the contract of both sides. A member added to the phone adapter
 * only, or to the web adapter only, must fail here, unless the interface marks it optional (`name?(`).
 */
const OPTIONAL = new Set(
  [...readFileSync('src/platform/types.ts', 'utf8').matchAll(/^\s+(\w+)\?[(:]/gm)].map((m) => m[1]),
);

const nativeModules = import.meta.glob('../../src/platform/native/*.{ts,tsx}');
const webModules = import.meta.glob('../../src/platform/web/*.{ts,tsx}');
const ADAPTERS = [
  'biometrics',
  'camera',
  'clipboard',
  'files',
  'haptics',
  'liveEvents',
  'push',
  'scanner',
  'secureStorage',
  'share',
];

const required = (adapter: object): string[] =>
  Object.keys(adapter)
    .filter((key) => !OPTIONAL.has(key))
    .sort();

async function loadAdapterFile(
  modules: typeof nativeModules,
  dir: string,
  name: string,
): Promise<object> {
  const load =
    modules[`../../src/platform/${dir}/${name}.ts`] ??
    modules[`../../src/platform/${dir}/${name}.tsx`];
  return (await load?.()) as object;
}

/** The `create...` exports of a file, without the side's name in them (createNativeShare, createWebShare: createShare). */
function factoryNames(module: object, side: string): string[] {
  return Object.keys(module)
    .filter((key) => key.startsWith('create'))
    .map((key) => key.replace(side, ''))
    .sort();
}

describe('phone and web adapters share one surface', () => {
  it('create the same set of capabilities, and the fake platform has them too', () => {
    const names = Object.keys(createNativeAdapters()).sort();
    expect(names).toEqual(Object.keys(createWebAdapters()).sort());
    expect(Object.keys(createFakePlatform())).toEqual(expect.arrayContaining(names));
  });

  it.each(ADAPTERS)('%s: same members on both sides (optional ones aside)', (name) => {
    const native = createNativeAdapters() as unknown as Record<string, object>;
    const web = createWebAdapters() as unknown as Record<string, object>;
    expect(required(native[name] as object)).toEqual(required(web[name] as object));
  });

  it.each(ADAPTERS)('%s: members the interface does not know are not on one side only', (name) => {
    const native = createNativeAdapters() as unknown as Record<string, object>;
    const web = createWebAdapters() as unknown as Record<string, object>;
    const fake = createFakePlatform() as unknown as Record<string, object>;
    const known = new Set([...Object.keys(fake[name] as object), ...OPTIONAL]);
    const strays = [
      ...Object.keys(native[name] as object),
      ...Object.keys(web[name] as object),
    ].filter((key) => !known.has(key));
    expect(strays).toEqual([]);
  });

  it.each(ADAPTERS)(
    '%s: the file exports a factory of the same name on both sides',
    async (name) => {
      const native = await loadAdapterFile(nativeModules, 'native', name);
      const web = await loadAdapterFile(webModules, 'web', name);
      expect(factoryNames(native, 'Native')).toEqual(factoryNames(web, 'Web'));
      expect(factoryNames(native, 'Native').length).toBeGreaterThan(0);
    },
  );

  it('the phone adapters are the ones that can keep, ask and play: their flags say so', () => {
    const native = createNativeAdapters();
    expect(native.secureStorage.persistent).toBe(true);
    expect(native.liveEvents.available).toBe(false);
    expect(createWebAdapters().secureStorage.persistent).toBe(false);
  });
});
