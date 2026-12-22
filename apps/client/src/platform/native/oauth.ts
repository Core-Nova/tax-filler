import type * as AuthSessionTypes from 'expo-auth-session';
import { type OAuthClient, OAuthRejected, type OAuthSettings, type OAuthTokens } from '../types';

type AuthSessionModule = typeof AuthSessionTypes;

// Loaded on first use, as the other Expo modules here: a missing module fails at the call, not at start.
function authSession(): AuthSessionModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-auth-session') as AuthSessionModule;
}

/** identity's endpoints (Spring Authorization Server's fixed paths under the issuer). */
function endpoints(settings: OAuthSettings) {
  const base = settings.issuer.replace(/\/+$/, '');
  return {
    authorizationEndpoint: `${base}/oauth2/authorize`,
    tokenEndpoint: `${base}/oauth2/token`,
    revocationEndpoint: `${base}/oauth2/revoke`,
  };
}

function tokensOf(
  response: { accessToken: string; refreshToken?: string; expiresIn?: number; issuedAt: number },
  previousRefresh: string | null,
): OAuthTokens {
  // identity always says how long (`expires_in`); a missing value counts as already due, so the next call refreshes
  const seconds = response.expiresIn ?? 0;
  return {
    accessToken: response.accessToken,
    refreshToken: response.refreshToken ?? previousRefresh,
    expiresAt: (response.issuedAt + seconds) * 1000,
  };
}

/** `invalid_grant` and the like become [OAuthRejected]; anything else (network, 5xx) is thrown as it came. */
async function rejecting<T>(module: AuthSessionModule, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    if (e instanceof module.TokenError) throw new OAuthRejected(e.code);
    throw e;
  }
}

/**
 * The system browser (ASWebAuthenticationSession on iOS, Custom Tabs on Android) through expo-auth-session: PKCE with
 * S256 and a random `state` that the library checks on the way back. Public client: `client_id` in the body, no secret.
 */
export function createNativeOAuth(load: () => AuthSessionModule = authSession): OAuthClient {
  return {
    available: true,
    async authorize(settings) {
      const AuthSession = load();
      const request = new AuthSession.AuthRequest({
        clientId: settings.clientId,
        redirectUri: settings.redirectUri,
        scopes: [...settings.scopes],
        responseType: AuthSession.ResponseType.Code,
        usePKCE: true,
        codeChallengeMethod: AuthSession.CodeChallengeMethod.S256,
        ...(settings.uiLocales ? { extraParams: { ui_locales: settings.uiLocales } } : {}),
      });
      const result = await request.promptAsync(endpoints(settings));
      if (result.type !== 'success') return null;
      const code = result.params['code'];
      if (!code || !request.codeVerifier) return null;
      return { code, codeVerifier: request.codeVerifier };
    },
    exchange: (settings, code, codeVerifier) =>
      rejecting(load(), async () =>
        tokensOf(
          await load().exchangeCodeAsync(
            {
              clientId: settings.clientId,
              code,
              redirectUri: settings.redirectUri,
              extraParams: { code_verifier: codeVerifier },
            },
            endpoints(settings),
          ),
          null,
        ),
      ),
    refresh: (settings, refreshToken) =>
      rejecting(load(), async () =>
        tokensOf(
          await load().refreshAsync(
            { clientId: settings.clientId, refreshToken },
            endpoints(settings),
          ),
          refreshToken,
        ),
      ),
    async revoke(settings, refreshToken) {
      const AuthSession = load();
      await AuthSession.revokeAsync(
        {
          clientId: settings.clientId,
          token: refreshToken,
          tokenTypeHint: AuthSession.TokenTypeHint.RefreshToken,
        },
        endpoints(settings),
      );
    },
  };
}
