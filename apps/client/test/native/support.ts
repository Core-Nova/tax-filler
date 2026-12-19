import { vi } from 'vitest';

/** A local file the picker names; `fetch` reads it like React Native does. */
export function stubLocalFiles(types: Record<string, string> = {}): string[] {
  const fetched: string[] = [];
  vi.stubGlobal('fetch', async (uri: string) => {
    fetched.push(uri);
    return { blob: async () => new Blob(['bytes'], { type: types[uri] ?? '' }) };
  });
  return fetched;
}
