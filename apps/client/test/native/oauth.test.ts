import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OAuthRejected, type OAuthSettings } from '../../src/platform';
import { createNativeOAuth } from '../../src/platform/native/oauth';
import { nativeStubs } from '../stubs/native/modules';

/** The system-browser sign-in (expo-auth-session) as the adapter drives it; the sign-in flow itself is in nativeSignIn.test.ts. */
const settings: OAuthSettings = {
  issuer: 'https://identity.test/',
  clientId: 'taxfiller-mobile',
  redirectUri: 'taxfiller://auth/callback',
  scopes: ['openid', 'offline_access'],
};
const ENDPOINTS = {
  authorizationEndpoint: 'https://identity.test/oauth2/authorize',
  tokenEndpoint: 'https://identity.test/oauth2/token',
  revocationEndpoint: 'https://identity.test/oauth2/revoke',
};

describe('native sign-in in the system browser: authorize', () => {
  it('opens the sign-in page with PKCE (S256) for the public client and returns the code and verifier', async () => {
    const { authSession } = nativeStubs();
    const result = await createNativeOAuth().authorize(settings);
    expect(result).toEqual({ code: 'code-1', codeVerifier: 'verifier-1' });
    expect(authSession.requests[0]).toMatchObject({
      config: {
        clientId: 'taxfiller-mobile',
        redirectUri: 'taxfiller://auth/callback',
        scopes: ['openid', 'offline_access'],
        responseType: 'code',
        usePKCE: true,
        codeChallengeMethod: 'S256',
      },
      endpoints: ENDPOINTS,
    });
  });

  it('returns null when the person closes the browser', async () => {
    nativeStubs().authSession.prompt.result = { type: 'cancel', params: {} };
    expect(await createNativeOAuth().authorize(settings)).toBeNull();
  });

  it('returns null when the redirect carries no code', async () => {
    nativeStubs().authSession.prompt.result = { type: 'success', params: {} };
    expect(await createNativeOAuth().authorize(settings)).toBeNull();
  });
});

describe('native sign-in in the system browser: tokens', () => {
  it('exchanges the code with the verifier and turns the answer into tokens with an end time', async () => {
    const { authSession } = nativeStubs();
    authSession.exchangeCodeAsync.mockResolvedValue({
      accessToken: 'a1',
      refreshToken: 'r1',
      expiresIn: 600,
      issuedAt: 1000,
    });
    const tokens = await createNativeOAuth().exchange(settings, 'code-1', 'verifier-1');
    expect(tokens).toEqual({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 1_600_000 });
    expect(authSession.exchangeCodeAsync).toHaveBeenCalledWith(
      {
        clientId: 'taxfiller-mobile',
        code: 'code-1',
        redirectUri: 'taxfiller://auth/callback',
        extraParams: { code_verifier: 'verifier-1' },
      },
      ENDPOINTS,
    );
  });

  it('counts a missing lifetime as already due, so the next call renews', async () => {
    nativeStubs().authSession.exchangeCodeAsync.mockResolvedValue({
      accessToken: 'a',
      issuedAt: 50,
    });
    const tokens = await createNativeOAuth().exchange(settings, 'c', 'v');
    expect(tokens).toEqual({ accessToken: 'a', refreshToken: null, expiresAt: 50_000 });
  });

  it('keeps the old refresh token when identity sends no new one', async () => {
    const { authSession } = nativeStubs();
    authSession.refreshAsync.mockResolvedValue({ accessToken: 'a2', expiresIn: 60, issuedAt: 10 });
    const tokens = await createNativeOAuth().refresh(settings, 'r-old');
    expect(tokens.refreshToken).toBe('r-old');
    expect(authSession.refreshAsync).toHaveBeenCalledWith(
      { clientId: 'taxfiller-mobile', refreshToken: 'r-old' },
      ENDPOINTS,
    );
  });

  it('turns identity refusing the grant into OAuthRejected, on exchange and refresh', async () => {
    const { authSession } = nativeStubs();
    authSession.exchangeCodeAsync.mockRejectedValue(new authSession.TokenError('invalid_grant'));
    authSession.refreshAsync.mockRejectedValue(new authSession.TokenError('invalid_grant'));
    const oauth = createNativeOAuth();
    await expect(oauth.exchange(settings, 'c', 'v')).rejects.toBeInstanceOf(OAuthRejected);
    await expect(oauth.refresh(settings, 'r')).rejects.toMatchObject({ code: 'invalid_grant' });
  });

  it('throws other failures (no network) as they come, so the caller can try again later', async () => {
    const { authSession } = nativeStubs();
    authSession.refreshAsync.mockRejectedValue(new Error('network_down'));
    await expect(createNativeOAuth().refresh(settings, 'r')).rejects.toThrow('network_down');
  });

  it('revokes the refresh token with its hint', async () => {
    const { authSession } = nativeStubs();
    await createNativeOAuth().revoke(settings, 'r-1');
    expect(authSession.revokeAsync).toHaveBeenCalledWith(
      { clientId: 'taxfiller-mobile', token: 'r-1', tokenTypeHint: 'refresh_token' },
      ENDPOINTS,
    );
  });
});

/** Every source file of the app (ts and tsx), for the import checks below. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

/**
 * GS09: identity's pages (sign-in, sign-up, "Continue with Google") open on a phone only in the system browser
 * (ASWebAuthenticationSession, Custom Tabs, through expo-auth-session's `promptAsync`), never in a web view inside the app,
 * and the app carries no Google SDK: Google is a button on identity's page, in that same browser.
 */
describe('identity pages on a phone (GS09)', () => {
  const pkg = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  const files = sources(join(__dirname, '../../src'));

  it('depends on no web view and no Google sign-in SDK', () => {
    const banned = deps.filter((d) =>
      /webview|google-signin|google-sign-in|@react-native-firebase/i.test(d),
    );
    expect(banned).toEqual([]);
  });

  it('imports no web view, no Google provider of expo-auth-session, and the browser modules only in src/platform', () => {
    const offending = files.flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      const rel = path.slice(join(__dirname, '../../src').length + 1).replace(/\\/g, '/');
      const problems: string[] = [];
      if (/['"]react-native-webview['"]|WebView/.test(text)) problems.push(`${rel}: web view`);
      if (/expo-auth-session\/providers/.test(text)) problems.push(`${rel}: Google provider`);
      if (/['"]expo-(web-browser|auth-session)['"]/.test(text) && !rel.startsWith('platform/'))
        problems.push(`${rel}: browser module outside src/platform`);
      return problems;
    });
    expect(offending).toEqual([]);
  });

  it('opens the sign-in page through promptAsync, which uses the system browser', async () => {
    const { authSession } = nativeStubs();
    await createNativeOAuth().authorize(settings);
    expect(authSession.requests).toHaveLength(1);
    expect(authSession.requests[0]).toMatchObject({
      endpoints: { authorizationEndpoint: 'https://identity.test/oauth2/authorize' },
    });
  });
});
