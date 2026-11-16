/**
 * The only way the app talks to the backend. On the web the session is a cookie the browser
 * attaches by itself; scripts never see a token. Changing requests carry the CSRF token that
 * `/me` returned.
 */
import type { AnswerValue, CaseInfo, InterviewResponse } from '../interview/types';

export interface Me {
  id: string;
  roles: string[];
  via: 'cookie' | 'bearer';
  csrfToken?: string;
  sessionExpiresAt?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
  ) {
    super(`${status} ${code}`);
  }
}

export interface ApiOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

export class Api {
  private csrfToken: string | undefined;
  private fetchImpl: typeof fetch;

  constructor(private options: ApiOptions) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  get loginUrl(): string {
    return `${this.options.baseUrl}/api/v1/auth/login`;
  }

  /** Returns the signed-in user, or null when nobody is signed in. */
  async me(): Promise<Me | null> {
    try {
      const me = await this.request<Me>('GET', '/api/v1/me');
      this.csrfToken = me.csrfToken;
      return me;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        this.csrfToken = undefined;
        return null;
      }
      throw e;
    }
  }

  register(email: string, password: string): Promise<void> {
    return this.request('POST', '/api/v1/auth/register', { email, password });
  }

  verifyEmail(token: string): Promise<void> {
    return this.request('POST', '/api/v1/auth/verify-email', { token });
  }

  async signOut(): Promise<void> {
    await this.request('POST', '/api/v1/auth/logout');
    this.csrfToken = undefined;
  }

  /** Creates the case for the tax year, or returns the one that exists. */
  createCase(taxYear: number): Promise<CaseInfo> {
    return this.request('POST', '/api/v1/cases', { taxYear });
  }

  listCases(): Promise<CaseInfo[]> {
    return this.request('GET', '/api/v1/cases');
  }

  /** The current step; with `at`, that earlier question instead (the server still decides what follows). */
  interview(caseId: string, at?: string): Promise<InterviewResponse> {
    const query = at ? `?at=${encodeURIComponent(at)}` : '';
    return this.request('GET', `/api/v1/cases/${encodeURIComponent(caseId)}/interview${query}`);
  }

  /** Stores an answer; `version` is the case version the client last saw (If-Match). */
  putAnswer(
    caseId: string,
    key: string,
    value: AnswerValue,
    version: number,
  ): Promise<InterviewResponse> {
    return this.request(
      'PUT',
      `/api/v1/cases/${encodeURIComponent(caseId)}/answers/${encodeURIComponent(key)}`,
      { value },
      { ifMatch: `"${version}"` },
    );
  }

  async request<T>(
    method: string,
    path: string,
    body?: unknown,
    extra?: { ifMatch?: string },
  ): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (extra?.ifMatch) headers['if-match'] = extra.ifMatch;
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (method !== 'GET' && this.csrfToken) headers['x-csrf-token'] = this.csrfToken;

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.options.baseUrl}${path}`, {
        method,
        headers,
        credentials: 'include',
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new ApiError(0, 'network');
    }

    if (res.ok) {
      if (res.status === 204) return undefined as T;
      const text = await res.text();
      return (text ? JSON.parse(text) : undefined) as T;
    }
    let code = 'generic';
    let requestId: string | undefined;
    try {
      const problem = (await res.json()) as { code?: string; requestId?: string };
      code = problem.code ?? code;
      requestId = problem.requestId;
    } catch {
      // not a problem body; keep the generic code
    }
    throw new ApiError(res.status, code, requestId);
  }
}
