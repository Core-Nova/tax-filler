import { describe, expect, it } from 'vitest';
import { Api, ApiError } from '../src/api/client';
import { errorText, translate } from '../src/i18n/messages';
import { allMessages as messages } from './support/allMessages';
import { contrast, palette, size, type } from '../src/theme/tokens';

describe('design tokens', () => {
  for (const scheme of ['light', 'dark'] as const) {
    const c = palette[scheme];
    it(`${scheme}: every text pairing meets WCAG AA (4.5:1)`, () => {
      const pairs: [string, string, string][] = [
        ['text on background', c.text, c.background],
        ['text on surface', c.text, c.surface],
        ['secondary text on surface', c.textSecondary, c.surface],
        ['secondary text on background', c.textSecondary, c.background],
        ['label on primary button', c.onBrand, c.brand],
        ['link on surface', c.brand, c.surface],
        ['text on selected answer', c.text, c.brandTint],
        ['text on estimate banner', c.text, c.goodNewsTint],
        ['error text on surface', c.error, c.surface],
        ['warning text on surface', c.warning, c.surface],
        ['success text on surface', c.success, c.surface],
      ];
      for (const [name, fg, bg] of pairs) {
        expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(4.5);
      }
    });
    it(`${scheme}: control outlines meet 3:1 against the surface`, () => {
      expect(contrast(c.outline, c.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(c.brand, c.surface)).toBeGreaterThanOrEqual(3);
    });
  }

  it('no text is smaller than 13 and touch targets are at least 48', () => {
    for (const v of Object.values(type)) expect(v.fontSize).toBeGreaterThanOrEqual(13);
    expect(size.touchTarget).toBeGreaterThanOrEqual(48);
    expect(size.answerButton).toBeGreaterThanOrEqual(size.touchTarget);
    expect(size.primaryButton).toBeGreaterThanOrEqual(size.touchTarget);
  });
});

describe('interface text', () => {
  it('Bulgarian and English have exactly the same keys, none empty', () => {
    expect(Object.keys(messages.en).sort()).toEqual(Object.keys(messages.bg).sort());
    for (const lang of ['bg', 'en'] as const) {
      for (const [key, value] of Object.entries(messages[lang])) {
        expect(value.trim().length, `${lang}.${key}`).toBeGreaterThan(0);
      }
    }
  });
  it('Bulgarian text is in Cyrillic and has no exclamation marks', () => {
    for (const [key, value] of Object.entries(messages.bg)) {
      if (key === 'lang.switch') continue; // names the other language in its own script
      expect(/[А-Яа-я]/.test(value), key).toBe(true);
      expect(value.includes('!'), key).toBe(false);
    }
  });
  it('unknown error codes fall back to a generic line', () => {
    expect(errorText('bg', 'weak_password')).toBe(messages.bg['error.weak_password']);
    expect(errorText('en', 'something_new')).toBe(messages.en['error.generic']);
    expect(errorText('en', undefined)).toBe(messages.en['error.generic']);
    expect(translate('en', 'welcome.signIn')).toBe('Sign in');
  });
});

function fake(handler: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { calls, api: new Api({ baseUrl: 'http://bff.test', fetchImpl }) };
}
const jsonRes = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('API client', () => {
  it('always sends the cookie and never an authorization header', async () => {
    const { api, calls } = fake(() => jsonRes(200, { id: 'u', roles: [], via: 'cookie' }));
    await api.me();
    expect(calls[0]!.init.credentials).toBe('include');
    expect(Object.keys(calls[0]!.init.headers as object)).not.toContain('authorization');
  });

  it('me() returns null when nobody is signed in', async () => {
    const { api } = fake(() => jsonRes(401, { code: 'unauthenticated' }));
    expect(await api.me()).toBeNull();
  });

  it('sends the CSRF token on changing requests only, after /me provided it', async () => {
    const { api, calls } = fake((url) =>
      url.endsWith('/me')
        ? jsonRes(200, { id: 'u', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' })
        : new Response(null, { status: 204 }),
    );
    await api.me();
    await api.signOut();
    const [meCall, logoutCall] = calls;
    expect((meCall!.init.headers as Record<string, string>)['x-csrf-token']).toBeUndefined();
    expect((logoutCall!.init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-1');
    // and it is forgotten after sign-out
    await api.register('a@example.test', 'long enough password', true);
    expect((calls[2]!.init.headers as Record<string, string>)['x-csrf-token']).toBeUndefined();
  });

  it('turns problem bodies into ApiError with the stable code', async () => {
    const { api } = fake(() => jsonRes(400, { code: 'weak_password', requestId: 'r-1' }));
    const err = await api.register('a@example.test', 'x', true).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('weak_password');
    expect((err as ApiError).requestId).toBe('r-1');
  });

  it('reports a network failure as code "network"', async () => {
    const api = new Api({
      baseUrl: 'http://bff.test',
      fetchImpl: (async () => {
        throw new TypeError('failed to fetch');
      }) as unknown as typeof fetch,
    });
    const err = await api.me().catch((e: unknown) => e);
    expect((err as ApiError).code).toBe('network');
  });
});
