import { downstreamFetch, type DownstreamInit } from './downstream.js';

/** The machine-token request repeats safely (client_credentials), so it is retried although it is a POST. */
const tokenFetch = ((url, init) =>
  downstreamFetch(url as string | URL, init as DownstreamInit, {
    timeoutMs: 5000,
    retry: true,
  })) as typeof fetch;

export interface ServiceTokenSettings {
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  scope: string;
}

/** Fetches the BFF's own machine token (client_credentials) and keeps it until shortly before it expires. */
export class ServiceTokenSource {
  private cached: { token: string; expiresAt: number } | undefined;
  private pending: Promise<string> | undefined;

  constructor(
    private settings: ServiceTokenSettings,
    private now: () => number = Date.now,
    private fetchFn: typeof fetch = tokenFetch,
  ) {}

  /** The current token; concurrent callers share one request. */
  token(): Promise<string> {
    if (this.cached && this.cached.expiresAt - this.now() > 30_000) {
      return Promise.resolve(this.cached.token);
    }
    this.pending ??= this.fetchToken().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async fetchToken(): Promise<string> {
    const { clientId, clientSecret, scope, tokenUrl } = this.settings;
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await this.fetchFn(tokenUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: `Basic ${basic}`,
      },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope }).toString(),
    });
    if (!res.ok) throw new Error(`token endpoint answered ${res.status}`);
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) throw new Error('token endpoint returned no access token');
    this.cached = {
      token: data.access_token,
      expiresAt: this.now() + (data.expires_in ?? 300) * 1000,
    };
    return data.access_token;
  }
}
