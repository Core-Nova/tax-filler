import { describe, expect, it, vi } from 'vitest';

// the web footer imports the router, whose native screens cannot load under Node; only its export names matter here
vi.mock('expo-router', () => ({ useRouter: () => ({}), Link: () => null }));

/**
 * Every `name.native.ts(x)` has a plain or `.web` sibling, and the two export the same names. Metro takes one of them
 * per platform, so a function that only one file exports is `undefined` on the other platform at run time.
 */
const all = import.meta.glob<Record<string, unknown>>('../../src/**/*.{ts,tsx}');
const SRC = '../../src/';

const nativeFiles = Object.keys(all).filter((path) => /\.native\.tsx?$/.test(path));

function siblingOf(path: string): string | undefined {
  const base = path.replace(/\.native\.tsx?$/, '');
  return [`${base}.ts`, `${base}.tsx`, `${base}.web.ts`, `${base}.web.tsx`].find((p) => p in all);
}

const exportsOf = async (path: string): Promise<string[]> =>
  Object.keys(await (all[path] as () => Promise<Record<string, unknown>>)()).sort();

describe('platform file pairs', () => {
  it('finds the .native files of the app', () => {
    expect(nativeFiles.length).toBeGreaterThanOrEqual(7);
  });

  it.each(nativeFiles.map((path) => [path.slice(SRC.length), path]))(
    '%s has a sibling for the web and exports the same names',
    async (_label, path) => {
      const sibling = siblingOf(path as string);
      expect(
        sibling,
        'a .native file needs a plain or .web file for the other platforms',
      ).toBeDefined();
      expect(await exportsOf(path as string)).toEqual(await exportsOf(sibling as string));
    },
  );
});
