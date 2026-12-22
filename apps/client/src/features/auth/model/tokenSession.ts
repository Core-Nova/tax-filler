import {
  type OAuthClient,
  OAuthRejected,
  type OAuthSettings,
  type OAuthTokens,
  type SecureStorage,
} from '../../../platform';

/** The keystore entry of the refresh token. The access token is never stored: it lives in memory only. */
export const REFRESH_TOKEN_KEY = 'taxfiller.auth.refreshToken';

/** An access token this close to its end is renewed before it is used (identity's tokens live 10 minutes). */
export const REFRESH_MARGIN_MS = 60_000;

export interface TokenSessionDeps {
  oauth: OAuthClient;
  /** Must be persistent (the platform keystore); never AsyncStorage. */
  storage: SecureStorage;
  settings: OAuthSettings;
  now?: () => number;
}

/**
 * The phone app's own sign-in (G10): authorization code with PKCE against identity's public client, the refresh token in
 * the keystore, the access token in memory, renewed shortly before it ends. Renewals run one at a time: identity rotates
 * the refresh token on every use and ends the whole session when a spent one comes back (D10), so two parallel renewals
 * with the same token must never happen. Nothing here logs a token.
 */
export class TokenSession {
  private access: OAuthTokens | null = null;
  private renewal: Promise<string | null> | null = null;
  private readonly now: () => number;

  constructor(private readonly deps: TokenSessionDeps) {
    this.now = deps.now ?? Date.now;
  }

  /**
   * Opens the sign-in page, in [uiLocales] (the app's language, OIDC `ui_locales`) when given. True when signed in; false
   * when the person closed it. Errors are thrown.
   */
  async signIn(uiLocales?: string): Promise<boolean> {
    const { oauth, settings } = this.deps;
    const grant = await oauth.authorize(uiLocales ? { ...settings, uiLocales } : settings);
    if (!grant) return false;
    const tokens = await oauth.exchange(settings, grant.code, grant.codeVerifier);
    await this.keep(tokens);
    return true;
  }

  /**
   * A valid access token for the next request, renewed first when it ends within [REFRESH_MARGIN_MS]; null when signed
   * out (no refresh token, or identity refused it: then the keystore is cleared). A network failure is thrown and keeps
   * the stored token for a later try.
   */
  async accessToken(): Promise<string | null> {
    const current = this.access;
    if (current && current.expiresAt - REFRESH_MARGIN_MS > this.now()) return current.accessToken;
    return this.renew();
  }

  /** Renews now, whatever the expiry (after the BFF answered 401 to a token that looked valid). */
  renew(): Promise<string | null> {
    if (!this.renewal) {
      this.renewal = this.runRenewal().finally(() => {
        this.renewal = null;
      });
    }
    return this.renewal;
  }

  /** Signs out: identity ends the session (revocation), then the keystore and memory are cleared, even when offline. */
  async signOut(): Promise<void> {
    // a renewal in flight would write a new token after the clear
    await this.renewal?.catch(() => null);
    const { oauth, settings, storage } = this.deps;
    const refreshToken = await storage.getItem(REFRESH_TOKEN_KEY);
    this.access = null;
    await storage.removeItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) return;
    try {
      await oauth.revoke(settings, refreshToken);
    } catch {
      // offline or identity down: the token is gone from the phone and expires on its own at identity
    }
  }

  private async runRenewal(): Promise<string | null> {
    const { oauth, settings, storage } = this.deps;
    const refreshToken = await storage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) {
      this.access = null;
      return null;
    }
    try {
      const tokens = await oauth.refresh(settings, refreshToken);
      await this.keep(tokens);
      return tokens.accessToken;
    } catch (e) {
      if (!(e instanceof OAuthRejected)) throw e;
      // spent, revoked or the session ended elsewhere: signed out
      this.access = null;
      await storage.removeItem(REFRESH_TOKEN_KEY);
      return null;
    }
  }

  private async keep(tokens: OAuthTokens): Promise<void> {
    const { storage } = this.deps;
    if (tokens.refreshToken) await storage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
    else await storage.removeItem(REFRESH_TOKEN_KEY);
    this.access = tokens;
  }
}
