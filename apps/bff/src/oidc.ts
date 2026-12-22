import { downstreamFetch } from './clients/downstream.js';
import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Config } from './config.js';
import { randomId } from './session.js';

export interface TokenSet {
  accessToken: string;
  refreshToken: string | undefined;
  expiresInSeconds: number;
}

export interface Identity {
  userId: string;
  roles: string[];
  /** identity's session id (`sid`): which signed-in session of the person the token belongs to. */
  sid?: string;
  /** The client the token was issued to (`azp`; '' when the token names none). Read by the bearer check (G10). */
  clientId?: string;
  /** True for a token that acts for someone else (`act`: delegation or custodian exchange). */
  delegated?: boolean;
}

/** What the BFF needs from the identity provider. An interface so tests can substitute it. */
export interface OidcClient {
  /** `uiLocales`: OIDC `ui_locales`, the app's language, so identity's sign-in page opens in it. */
  authorizeUrl(state: string, challenge: string, uiLocales?: string): string;
  exchangeCode(code: string, verifier: string): Promise<TokenSet>;
  refresh(refreshToken: string): Promise<TokenSet>;
  verifyAccessToken(token: string): Promise<Identity>;
  /**
   * `acceptance`: the terms and the privacy notice were accepted, and where (D15); undefined for an older client.
   * `clientIp` is the browser's address (`req.ip`): identity keys its per-address sign-up limit on it, so it must never
   * be the BFF's own address.
   */
  register(
    email: string,
    password: string,
    acceptance: RegisterAcceptance | undefined,
    clientIp: string,
  ): Promise<{ status: number; body: unknown }>;
  verifyEmail(token: string): Promise<{ status: number; body: unknown }>;
  /** `clientIp` is the browser's address; identity uses it for its per-address limit only. */
  requestPasswordReset(email: string, clientIp: string): Promise<{ status: number; body: unknown }>;
  confirmPasswordReset(
    token: string,
    newPassword: string,
  ): Promise<{ status: number; body: unknown }>;
}

/** What a sign-up passes on about the terms (D15): ticked or not, and the channel it happened on. */
export interface RegisterAcceptance {
  acceptTerms: boolean;
  channel: 'web' | 'app';
}

/** The languages identity's sign-in page speaks; any other `ui_locales` value is not passed on. */
const SIGN_IN_LANGUAGES = new Set(['bg', 'en']);

/** The app's language for `ui_locales` from a query value (`bg`, `en`, `en-GB`), or undefined when it is none of them. */
export function signInLanguage(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const language = value.trim().split(/[\s-]/)[0]?.toLowerCase() ?? '';
  return SIGN_IN_LANGUAGES.has(language) ? language : undefined;
}

export function newPkce(): { verifier: string; challenge: string } {
  const verifier = randomId(48);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export class OidcError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * True when a failed token call says nothing about the grant: no answer (network error, timeout)
 * or a 5xx. An OAuth error answer (4xx: `invalid_grant` and the like) is final, not transient.
 */
export function isTransientOidcError(error: unknown): boolean {
  if (error instanceof OidcError) return error.status !== undefined && error.status >= 500;
  return true;
}

/** Which OIDC client an `HttpOidcClient` acts as: the taxpayer one or the admin panel's. */
export interface OidcClientSettings {
  clientId: string;
  clientSecret: string;
  /** Absolute redirect URI registered with identity for this client. */
  redirectUri: string;
}

export function taxpayerOidcSettings(config: Config): OidcClientSettings {
  return {
    clientId: config.CLIENT_ID,
    clientSecret: config.CLIENT_SECRET,
    redirectUri: new URL('/api/v1/auth/callback', config.PUBLIC_URL).toString(),
  };
}

/** The admin panel signs in as its own client; the callback is reached through the admin origin. */
export function adminOidcSettings(config: Config): OidcClientSettings {
  return {
    clientId: config.ADMIN_CLIENT_ID,
    clientSecret: config.ADMIN_CLIENT_SECRET,
    redirectUri: new URL('/api/admin/auth/callback', config.ADMIN_APP_ORIGIN).toString(),
  };
}

export class HttpOidcClient implements OidcClient {
  private jwks;
  private redirectUri: string;
  private settings: OidcClientSettings;

  constructor(
    private config: Config,
    settings?: OidcClientSettings,
  ) {
    this.settings = settings ?? taxpayerOidcSettings(config);
    this.jwks = createRemoteJWKSet(new URL('/oauth2/jwks', config.IDENTITY_INTERNAL_URL));
    this.redirectUri = this.settings.redirectUri;
  }

  authorizeUrl(state: string, challenge: string, uiLocales?: string): string {
    const url = new URL('/oauth2/authorize', this.config.IDENTITY_ISSUER);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.settings.clientId,
      redirect_uri: this.redirectUri,
      scope: 'openid profile',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      ...(uiLocales ? { ui_locales: uiLocales } : {}),
    }).toString();
    return url.toString();
  }

  exchangeCode(code: string, verifier: string): Promise<TokenSet> {
    return this.token({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
      code_verifier: verifier,
    });
  }

  refresh(refreshToken: string): Promise<TokenSet> {
    return this.token({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  async verifyAccessToken(token: string): Promise<Identity> {
    const { payload } = await jwtVerify(token, this.jwks, {
      issuer: this.config.IDENTITY_ISSUER,
      audience: this.config.AUDIENCE,
      algorithms: ['RS256'],
    });
    if (typeof payload.sub !== 'string') throw new OidcError('token has no subject');
    const roles = Array.isArray(payload['roles'])
      ? payload['roles'].filter((r): r is string => typeof r === 'string')
      : [];
    const sid = typeof payload['sid'] === 'string' ? payload['sid'] : undefined;
    const clientId = typeof payload['azp'] === 'string' ? payload['azp'] : '';
    const delegated = payload['act'] !== undefined && payload['act'] !== null;
    return { userId: payload.sub, roles, clientId, delegated, ...(sid ? { sid } : {}) };
  }

  register(
    email: string,
    password: string,
    acceptance: RegisterAcceptance | undefined,
    clientIp: string,
  ) {
    return this.json('/v1/users', { email, password, ...acceptance }, { 'x-client-ip': clientIp });
  }

  verifyEmail(token: string) {
    return this.json('/v1/users/verify', { token });
  }

  requestPasswordReset(email: string, clientIp: string) {
    return this.json('/v1/password-reset/requests', { email }, { 'x-client-ip': clientIp });
  }

  confirmPasswordReset(token: string, newPassword: string) {
    return this.json('/v1/password-reset/confirm', { token, newPassword });
  }

  private async json(path: string, body: unknown, extraHeaders: Record<string, string> = {}) {
    const res = await downstreamFetch(
      new URL(path, this.config.IDENTITY_INTERNAL_URL),
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...extraHeaders },
        body: JSON.stringify(body),
      },
      { timeoutMs: 5000 },
    );
    const text = await res.text();
    let parsed: unknown = undefined;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    return { status: res.status, body: parsed };
  }

  private async token(params: Record<string, string>): Promise<TokenSet> {
    const basic = Buffer.from(`${this.settings.clientId}:${this.settings.clientSecret}`).toString(
      'base64',
    );
    const res = await downstreamFetch(
      new URL('/oauth2/token', this.config.IDENTITY_INTERNAL_URL),
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          authorization: `Basic ${basic}`,
        },
        body: new URLSearchParams(params).toString(),
      },
      { timeoutMs: 5000 },
    );
    if (!res.ok) throw new OidcError(`token endpoint answered ${res.status}`, res.status);
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) throw new OidcError('token endpoint returned no access token');
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresInSeconds: data.expires_in ?? 300,
    };
  }
}
