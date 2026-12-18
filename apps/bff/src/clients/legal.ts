import type { UpstreamResponse } from '../upstream.js';

/** One legal document as identity-service served it (V05): Markdown and the headers that describe it. */
export interface LegalUpstreamDocument {
  /** 200, 304 or an error status (404 `legal_document_not_found`, `legal_language_not_found`). */
  status: number;
  /** The Markdown (200 only). */
  markdown?: string | undefined;
  etag?: string | undefined;
  version?: string | undefined;
  effective?: string | undefined;
  language?: string | undefined;
  /** The problem code of a refusal. */
  code?: string | undefined;
}

/** identity-service's public legal texts (no token). An interface so tests can fake it. */
export interface LegalClient {
  /** `GET /v1/legal`: the index of documents in force. */
  index(): Promise<UpstreamResponse>;
  /** `GET /v1/legal/{document}`; [ifNoneMatch] makes it a conditional call (304 when still current). */
  document(
    document: string,
    lang: string | undefined,
    ifNoneMatch: string | undefined,
  ): Promise<LegalUpstreamDocument>;
}

export class HttpLegalClient implements LegalClient {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 4000,
  ) {}

  async index(): Promise<UpstreamResponse> {
    const res = await fetch(new URL('/v1/legal', this.baseUrl), {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await res.text();
    try {
      return { status: res.status, body: text ? JSON.parse(text) : undefined };
    } catch {
      return { status: res.status, body: undefined };
    }
  }

  async document(document: string, lang: string | undefined, ifNoneMatch: string | undefined) {
    const url = new URL(`/v1/legal/${encodeURIComponent(document)}`, this.baseUrl);
    if (lang) url.searchParams.set('lang', lang);
    const res = await fetch(url, {
      headers: {
        accept: 'text/markdown, application/json',
        ...(ifNoneMatch ? { 'if-none-match': ifNoneMatch } : {}),
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (res.status === 304) return { status: 304, ...etagOf(res) };
    const text = await res.text();
    if (res.status !== 200) return { status: res.status, code: problemCode(text) };
    return {
      status: 200,
      markdown: text,
      ...etagOf(res),
      ...(res.headers.get('legal-version') ? { version: res.headers.get('legal-version')! } : {}),
      ...(res.headers.get('legal-effective-date')
        ? { effective: res.headers.get('legal-effective-date')! }
        : {}),
      ...(res.headers.get('content-language')
        ? { language: res.headers.get('content-language')! }
        : {}),
    };
  }
}

function etagOf(res: Response): { etag?: string } {
  const etag = res.headers.get('etag');
  return etag ? { etag } : {};
}

function problemCode(text: string): string | undefined {
  try {
    const code = (JSON.parse(text) as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  } catch {
    return undefined;
  }
}
