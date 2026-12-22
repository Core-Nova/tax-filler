import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../src/api/client';
import {
  REFRESH_MARGIN_MS,
  REFRESH_TOKEN_KEY,
  TokenSession,
} from '../src/features/auth/model/tokenSession';
import {
  NATIVE_CLIENT_ID,
  NATIVE_REDIRECT_URI,
  createNativeSignIn,
  nativeOAuthSettings,
} from '../src/features/auth/nativeSignIn';
import { createNativeOAuth } from '../src/platform/native/oauth';
import {
  type OAuthClient,
  OAuthRejected,
  type OAuthTokens,
  type SecureStorage,
} from '../src/platform';

/** G10: the phone's own sign-in. Every Expo module is replaced: nothing here needs a device. */

const settings = nativeOAuthSettings('https://identity.test');
const T0 = 1_800_000_000_000;
const MINUTE = 60_000;

function keystore(): SecureStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    available: true,
    persistent: true,
    getItem: async (k) => values.get(k) ?? null,
    setItem: async (k, v) => {
      values.set(k, v);
    },
    removeItem: async (k) => {
      values.delete(k);
    },
  };
}

/** identity as the app sees it: numbered tokens, each refresh rotates; scripted failures. */
class FakeIdentity implements OAuthClient {
  readonly available = true;
  calls: string[] = [];
  issued = 0;
  cancel = false;
  refreshFails: Error | null = null;
  revokeFails = false;
  gate: Promise<void> = Promise.resolve();
  constructor(private now: () => number) {}

  private tokens(): OAuthTokens {
    this.issued += 1;
    return {
      accessToken: `access-${this.issued}`,
      refreshToken: `refresh-${this.issued}`,
      expiresAt: this.now() + 10 * MINUTE,
    };
  }
  async authorize() {
    this.calls.push('authorize');
    return this.cancel ? null : { code: 'code-1', codeVerifier: 'verifier-1' };
  }
  async exchange(_s: unknown, code: string, verifier: string) {
    this.calls.push(`exchange ${code} ${verifier}`);
    return this.tokens();
  }
  async refresh(_s: unknown, refreshToken: string) {
    this.calls.push(`refresh ${refreshToken}`);
    await this.gate;
    if (this.refreshFails) throw this.refreshFails;
    return this.tokens();
  }
  async revoke(_s: unknown, refreshToken: string) {
    this.calls.push(`revoke ${refreshToken}`);
    if (this.revokeFails) throw new Error('offline');
  }
}

function setup() {
  let clock = T0;
  const identity = new FakeIdentity(() => clock);
  const storage = keystore();
  const session = new TokenSession({ oauth: identity, storage, settings, now: () => clock });
  return { identity, storage, session, advance: (ms: number) => (clock += ms) };
}

describe('TokenSession', () => {
  it('signs in with the code and its verifier; the refresh token goes to the keystore, the access token nowhere', async () => {
    const { identity, storage, session } = setup();
    expect(await session.signIn()).toBe(true);
    expect(identity.calls).toEqual(['authorize', 'exchange code-1 verifier-1']);
    expect([...storage.values.entries()]).toEqual([[REFRESH_TOKEN_KEY, 'refresh-1']]);
    expect(await session.accessToken()).toBe('access-1');
  });

  it("passes the app's language to the sign-in page", async () => {
    const { identity, session } = setup();
    const seen: unknown[] = [];
    identity.authorize = (s?: unknown) => {
      seen.push(s);
      return Promise.resolve({ code: 'code-1', codeVerifier: 'verifier-1' });
    };
    await session.signIn('en');
    expect(seen[0]).toMatchObject({ clientId: NATIVE_CLIENT_ID, uiLocales: 'en' });
  });

  it('a closed browser leaves the person signed out', async () => {
    const { identity, storage, session } = setup();
    identity.cancel = true;
    expect(await session.signIn()).toBe(false);
    expect(storage.values.size).toBe(0);
    expect(await session.accessToken()).toBeNull();
  });

  it('renews shortly before the access token ends and keeps the rotated refresh token', async () => {
    const { identity, storage, session, advance } = setup();
    await session.signIn();
    advance(10 * MINUTE - REFRESH_MARGIN_MS - 1000);
    expect(await session.accessToken()).toBe('access-1');
    advance(2000); // now inside the margin
    expect(await session.accessToken()).toBe('access-2');
    expect(identity.calls).toContain('refresh refresh-1');
    expect(storage.values.get(REFRESH_TOKEN_KEY)).toBe('refresh-2');
  });

  it('picks the session up from the keystore after a restart', async () => {
    const first = setup();
    await first.session.signIn();
    const restarted = new TokenSession({
      oauth: first.identity,
      storage: first.storage,
      settings,
      now: () => T0,
    });
    expect(await restarted.accessToken()).toBe('access-2');
    expect(first.storage.values.get(REFRESH_TOKEN_KEY)).toBe('refresh-2');
  });

  it('runs one renewal at a time: a spent refresh token is never sent twice', async () => {
    const { identity, session, advance } = setup();
    await session.signIn();
    advance(11 * MINUTE);
    let open!: () => void;
    identity.gate = new Promise((r) => (open = r));
    const all = Promise.all([session.accessToken(), session.accessToken(), session.renew()]);
    open();
    expect(await all).toEqual(['access-2', 'access-2', 'access-2']);
    expect(identity.calls.filter((c) => c.startsWith('refresh'))).toEqual(['refresh refresh-1']);
  });

  it('a refused refresh token signs out and empties the keystore', async () => {
    const { identity, storage, session, advance } = setup();
    await session.signIn();
    advance(11 * MINUTE);
    identity.refreshFails = new OAuthRejected('invalid_grant');
    expect(await session.accessToken()).toBeNull();
    expect(storage.values.size).toBe(0);
  });

  it('a network failure keeps the refresh token for a later try', async () => {
    const { identity, storage, session, advance } = setup();
    await session.signIn();
    advance(11 * MINUTE);
    identity.refreshFails = new Error('offline');
    await expect(session.accessToken()).rejects.toThrow('offline');
    expect(storage.values.get(REFRESH_TOKEN_KEY)).toBe('refresh-1');
    identity.refreshFails = null;
    expect(await session.accessToken()).toBe('access-2');
  });

  it('sign-out revokes the refresh token at identity and clears the keystore', async () => {
    const { identity, storage, session } = setup();
    await session.signIn();
    await session.signOut();
    expect(identity.calls).toContain('revoke refresh-1');
    expect(storage.values.size).toBe(0);
    expect(await session.accessToken()).toBeNull();
  });

  it('sign-out offline still clears the phone', async () => {
    const { identity, storage, session } = setup();
    await session.signIn();
    identity.revokeFails = true;
    await session.signOut();
    expect(storage.values.size).toBe(0);
    expect(await session.accessToken()).toBeNull();
  });

  it('sign-out waits for a renewal in flight and revokes the newest token', async () => {
    const { identity, storage, session, advance } = setup();
    await session.signIn();
    advance(11 * MINUTE);
    let open!: () => void;
    identity.gate = new Promise((r) => (open = r));
    const renewing = session.accessToken();
    const out = session.signOut();
    open();
    await renewing;
    await out;
    expect(identity.calls).toContain('revoke refresh-2');
    expect(storage.values.size).toBe(0);
  });
});

describe('settings and platform choice', () => {
  it("redirects to the app's scheme from app.json, registered exactly at identity", () => {
    const appJson = JSON.parse(readFileSync(join(__dirname, '..', 'app.json'), 'utf8')) as {
      expo: { scheme: string };
    };
    expect(NATIVE_REDIRECT_URI).toBe(`${appJson.expo.scheme}://auth/callback`);
    const identityYml = readFileSync(
      join(__dirname, '../../../services/identity-service/src/main/resources/application.yml'),
      'utf8',
    );
    const mobile = identityYml.slice(identityYml.indexOf('mobile:'));
    expect(mobile).toContain(`id: ${NATIVE_CLIENT_ID}`);
    expect(mobile).toContain(`- ${NATIVE_REDIRECT_URI}`);
    expect(settings).toMatchObject({ clientId: NATIVE_CLIENT_ID, scopes: ['openid', 'profile'] });
  });

  it('the web build has no token session (it signs in through the BFF cookie)', () => {
    expect(createNativeSignIn()).toBeNull();
  });
});

function bearerApi(tokens: string[]) {
  const seen: { auth: string | null; csrf: string | null; credentials: string | undefined }[] = [];
  const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    seen.push({
      auth: headers['authorization'] ?? null,
      csrf: headers['x-csrf-token'] ?? null,
      credentials: init.credentials,
    });
    const ok = headers['authorization'] === 'Bearer good';
    return new Response(
      ok
        ? JSON.stringify({ id: 'u1', csrfToken: 'csrf-1' })
        : JSON.stringify({ code: 'invalid_token' }),
      { status: ok ? 200 : 401, headers: { 'content-type': 'application/json' } },
    );
  });
  const queue = [...tokens];
  const bearer = {
    accessToken: vi.fn(async () => queue[0] ?? null),
    renew: vi.fn(async () => {
      queue.shift();
      return queue[0] ?? null;
    }),
  };
  const api = new Api({ baseUrl: 'http://bff.test', fetchImpl: fetchImpl as typeof fetch, bearer });
  return { api, seen, bearer };
}

describe('the web sign-in start', () => {
  it("carries the app's language to the BFF as ui_locales", () => {
    const api = new Api({ baseUrl: 'http://bff.test' });
    expect(api.loginUrl('bg')).toBe('http://bff.test/api/v1/auth/login?ui_locales=bg');
    expect(api.loginUrl()).toBe('http://bff.test/api/v1/auth/login');
  });
});

describe('Api with a bearer source', () => {
  it('sends the token, never a cookie or a CSRF token', async () => {
    const { api, seen } = bearerApi(['good']);
    expect((await api.me())?.id).toBe('u1');
    await api.flags().catch(() => undefined);
    expect(seen[0]).toEqual({ auth: 'Bearer good', csrf: null, credentials: 'omit' });
  });

  it('renews once after a 401 and repeats the call', async () => {
    const { api, seen, bearer } = bearerApi(['stale', 'good']);
    expect((await api.me())?.id).toBe('u1');
    expect(bearer.renew).toHaveBeenCalledTimes(1);
    expect(seen.map((s) => s.auth)).toEqual(['Bearer stale', 'Bearer good']);
  });

  it('signed out (no token): the BFF answers 401 and me() is null', async () => {
    const { api, seen } = bearerApi([]);
    expect(await api.me()).toBeNull();
    expect(seen.every((s) => s.auth === null)).toBe(true);
  });
});

class TokenError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
function fakeModule(result: { type: string; params: Record<string, string> }) {
  const requests: Record<string, unknown>[] = [];
  const module = {
    ResponseType: { Code: 'code' },
    CodeChallengeMethod: { S256: 'S256', Plain: 'plain' },
    TokenTypeHint: { RefreshToken: 'refresh_token' },
    TokenError,
    AuthRequest: class {
      codeVerifier = 'generated-verifier';
      constructor(config: Record<string, unknown>) {
        requests.push(config);
      }
      promptAsync = vi.fn(async () => result);
    },
    exchangeCodeAsync: vi.fn(async () => ({
      accessToken: 'a1',
      refreshToken: 'r1',
      expiresIn: 600,
      issuedAt: 1000,
    })),
    refreshAsync: vi.fn(async () => {
      throw new TokenError('invalid_grant');
    }),
    revokeAsync: vi.fn(async () => true),
  };
  // the adapter only touches the members above
  return { module, requests, oauth: createNativeOAuth(() => module as never) };
}

describe('the native OAuth adapter (expo-auth-session replaced)', () => {
  it('asks for the code with PKCE S256 and gives back the verifier', async () => {
    const { requests, oauth } = fakeModule({ type: 'success', params: { code: 'c1' } });
    expect(await oauth.authorize(settings)).toEqual({
      code: 'c1',
      codeVerifier: 'generated-verifier',
    });
    expect(requests[0]).toMatchObject({
      clientId: NATIVE_CLIENT_ID,
      redirectUri: NATIVE_REDIRECT_URI,
      usePKCE: true,
      codeChallengeMethod: 'S256',
      responseType: 'code',
    });
    expect(requests[0]).not.toHaveProperty('clientSecret');
  });

  it("sends the app's language as ui_locales, and nothing extra without one", async () => {
    const { requests, oauth } = fakeModule({ type: 'success', params: { code: 'c1' } });
    await oauth.authorize({ ...settings, uiLocales: 'bg' });
    expect(requests[0]).toMatchObject({ extraParams: { ui_locales: 'bg' } });
    await oauth.authorize(settings);
    expect(requests[1]).not.toHaveProperty('extraParams');
  });

  it('a dismissed or failed browser gives null', async () => {
    expect(await fakeModule({ type: 'dismiss', params: {} }).oauth.authorize(settings)).toBeNull();
    expect(await fakeModule({ type: 'error', params: {} }).oauth.authorize(settings)).toBeNull();
  });

  it("redeems the code with the verifier at identity's token endpoint, no secret", async () => {
    const { module, oauth } = fakeModule({ type: 'success', params: {} });
    expect(await oauth.exchange(settings, 'c1', 'v1')).toEqual({
      accessToken: 'a1',
      refreshToken: 'r1',
      expiresAt: 1_600_000,
    });
    expect(module.exchangeCodeAsync).toHaveBeenCalledWith(
      {
        clientId: NATIVE_CLIENT_ID,
        code: 'c1',
        redirectUri: NATIVE_REDIRECT_URI,
        extraParams: { code_verifier: 'v1' },
      },
      expect.objectContaining({ tokenEndpoint: 'https://identity.test/oauth2/token' }),
    );
  });

  it('a refused refresh becomes OAuthRejected; revocation names the refresh token', async () => {
    const { module, oauth } = fakeModule({ type: 'success', params: {} });
    await expect(oauth.refresh(settings, 'r1')).rejects.toBeInstanceOf(OAuthRejected);
    await oauth.revoke(settings, 'r1');
    expect(module.revokeAsync).toHaveBeenCalledWith(
      { clientId: NATIVE_CLIENT_ID, token: 'r1', tokenTypeHint: 'refresh_token' },
      expect.objectContaining({ revocationEndpoint: 'https://identity.test/oauth2/revoke' }),
    );
  });
});

describe('MB03: renewal limits and logs', () => {
  it('a second 401 after the renewal is not renewed again', async () => {
    const { api, seen, bearer } = bearerApi(['stale', 'also-stale']);
    expect(await api.me()).toBeNull();
    expect(bearer.renew).toHaveBeenCalledTimes(1);
    expect(seen.map((s) => s.auth)).toEqual(['Bearer stale', 'Bearer also-stale']);
  });

  it('no token, code or verifier reaches the console in any path', async () => {
    const levels = ['log', 'info', 'warn', 'error', 'debug'] as const;
    const spies = levels.map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined),
    );
    try {
      const { identity, session, advance } = setup();
      await session.signIn();
      advance(11 * MINUTE);
      identity.refreshFails = new Error('offline');
      await session.accessToken().catch(() => null);
      identity.refreshFails = new OAuthRejected('invalid_grant');
      await session.accessToken();
      identity.refreshFails = null;
      await session.signIn();
      identity.revokeFails = true;
      await session.signOut();
      const adapter = fakeModule({ type: 'success', params: { code: 'c1' } }).oauth;
      await adapter.authorize(settings);
      await adapter.refresh(settings, 'r1').catch(() => null);
      await adapter.revoke(settings, 'r1');
      const { api } = bearerApi(['stale', 'good']);
      await api.me();
      const printed = spies.flatMap((spy) => spy.mock.calls.flat().map((arg) => String(arg)));
      for (const secret of ['access-', 'refresh-', 'code-1', 'verifier', 'r1', 'stale', 'good'])
        expect(printed.filter((line) => line.includes(secret))).toEqual([]);
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });
});
