// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { posix, reachable, sourceFiles } from './support/importGraph';

// vitest runs from apps/client
const SRC = resolve(process.cwd(), 'src');

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));

afterEach(() => {
  cleanup();
  vi.doUnmock('../src/graphql/runtime');
  vi.resetModules();
});

describe('the GraphQL pilot is loaded on first use (MB07)', () => {
  it('no module the app imports statically reaches urql: only graphql/runtime.ts, loaded with import()', () => {
    const app = reachable(sourceFiles(resolve(SRC, 'app')));
    const files = [...app].map((f) => posix(SRC, f));
    expect(files).toContain('graphql/GraphqlProvider.tsx');
    expect(files).not.toContain('graphql/runtime.ts');
    expect(files).not.toContain('graphql/client.ts');
    const urql = [...app].filter((file) =>
      /^import\s+(?!type\s)[^;]*from\s+'(urql|@urql\/[^']+)'/m.test(readFileSync(file, 'utf8')),
    );
    expect(urql.map((f) => posix(SRC, f))).toEqual([]);
  });

  it('a read whose code cannot be loaded (offline) is the network error, as a failed request is', async () => {
    vi.resetModules();
    vi.doMock('../src/graphql/runtime', () => {
      throw new TypeError('Failed to fetch dynamically imported module');
    });
    const { Providers } = await import('../src/providers');
    const { useToday } = await import('../src/features/firm/hooks/useToday');
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    const { result } = renderHook(() => useToday('bg'), {
      wrapper: ({ children }: { children: ReactNode }) => <Providers>{children}</Providers>,
    });
    expect(result.current.state.status).toBe('loading');
    await waitFor(() => expect(result.current.state).toEqual({ status: 'error', code: 'network' }));
  });
});
