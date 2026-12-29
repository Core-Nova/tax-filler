import { configure, getConfig } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { setRemoteFlags } from '../src/features/flags/model/flagStore';
// Screens of the firm workspace and the portal are rendered here without their shells, which load their text in the
// app (MB07).
// test/firmCatalog.test.ts checks the split itself on fresh modules.
import '../src/i18n/firmCatalog';
import '../src/i18n/firmPortalCatalog';
import '../src/i18n/portalCatalog';
import { guardLists } from './support/listGuard';

/**
 * A failed read is retried with a random back-off before the screen shows its error, so on a busy machine the error can
 * take longer than the library's one second. Waiting longer costs nothing when the element appears at once.
 */
configure({ asyncUtilTimeout: 8_000 });

/**
 * On a busy machine React runs the effects of a render one turn after the render shows, and `waitFor` could return in
 * between. A button takes over `disabled` in such an effect, so a click right after `waitFor` was sometimes dropped.
 * React queued that turn before the wait ended, so one more turn lets the effects run first. The timer function is kept
 * from here because a test may replace it with a fake one.
 */
const nextTurn = globalThis.setImmediate;
const library = getConfig();
configure({
  asyncWrapper: (work) =>
    library.asyncWrapper(async () => {
      const result: unknown = await work();
      await new Promise<void>((resolve) => {
        nextTurn(resolve);
      });
      return result;
    }),
});

/**
 * No test reaches a running BFF: a test that does not stub `fetch` itself gets this guard. The flags endpoint answers an
 * empty set (so the static defaults apply, as offline); any other call fails like an unreachable server. Set
 * `TEST_NET_LOG=1` to list the calls the guard turned away. A test's own `vi.stubGlobal('fetch', ...)` replaces it.
 */
function requestUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}
const noNetwork: typeof fetch = (input) => {
  const url = requestUrl(input);
  if (process.env.TEST_NET_LOG) console.warn(`[no-network] ${url}`);
  if (/\/api\/v1\/flags(\?|$)/.test(url)) {
    return Promise.resolve(new Response(JSON.stringify({ flags: {} }), { status: 200 }));
  }
  return Promise.reject(new TypeError(`fetch failed: the test suite has no network (${url})`));
};
// assigned, not stubbed: `vi.unstubAllGlobals()` in a test then goes back to this guard, never to the real fetch
globalThis.fetch = noNetwork;

beforeEach(() => {
  setRemoteFlags({});
});

guardLists();
