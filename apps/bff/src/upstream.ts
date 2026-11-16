/** Result of a call to an internal service: the status and the parsed JSON body, if any. */
export interface UpstreamResponse {
  status: number;
  body: unknown;
}

/** Calls to filing-service on behalf of the signed-in user. An interface so tests can fake it. */
export interface FilingClient {
  createCase(token: string, taxYear: number): Promise<UpstreamResponse>;
  listCases(token: string): Promise<UpstreamResponse>;
  interview(token: string, caseId: string, at?: string): Promise<UpstreamResponse>;
  answer(
    token: string,
    caseId: string,
    key: string,
    value: unknown,
    ifMatch: string | undefined,
  ): Promise<UpstreamResponse>;
}

export class HttpFilingClient implements FilingClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  createCase(token: string, taxYear: number) {
    return this.call(token, 'POST', '/cases', { taxYear });
  }
  listCases(token: string) {
    return this.call(token, 'GET', '/cases');
  }
  interview(token: string, caseId: string, at?: string) {
    const query = at ? `?at=${encodeURIComponent(at)}` : '';
    return this.call(token, 'GET', `/cases/${encodeURIComponent(caseId)}/interview${query}`);
  }
  answer(token: string, caseId: string, key: string, value: unknown, ifMatch: string | undefined) {
    return this.call(
      token,
      'PUT',
      `/cases/${encodeURIComponent(caseId)}/answers/${encodeURIComponent(key)}`,
      { value },
      ifMatch ? { 'if-match': ifMatch } : {},
    );
  }

  private async call(
    token: string,
    method: string,
    path: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ): Promise<UpstreamResponse> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      ...extraHeaders,
    };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(new URL(path, this.baseUrl), {
      method,
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    return { status: res.status, body: parsed };
  }
}
