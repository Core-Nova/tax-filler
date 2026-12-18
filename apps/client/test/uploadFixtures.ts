import { vi } from 'vitest';

/**
 * Fakes for the upload failure tests (L13): an XMLHttpRequest the test drives by hand (the object-store PUT) and a BFF
 * on a scripted `fetch`. Nothing here touches the network or a real clock.
 */

export class FakeXhr {
  static all: FakeXhr[] = [];
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown;
  status = 0;
  aborted = false;
  upload: {
    onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
  } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;

  constructor() {
    FakeXhr.all.push(this);
  }
  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }
  send(body: unknown): void {
    this.body = body;
  }
  abort(): void {
    this.aborted = true;
    this.onabort?.();
  }
  // ---- what the test does to it ----
  progress(loaded: number, total: number): void {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }
  respond(status: number): void {
    this.status = status;
    this.onload?.();
  }
  dropConnection(): void {
    this.onerror?.();
  }
}

/** Installs the fake XHR; call `FakeXhr.all = []` through the returned reset in a beforeEach. */
export function installFakeXhr(): void {
  FakeXhr.all = [];
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
}

/** The n-th transfer started so far (0 based). */
export function transfer(n: number): FakeXhr {
  const x = FakeXhr.all[n];
  if (!x) throw new Error(`no transfer #${n} yet (${FakeXhr.all.length} started)`);
  return x;
}

export type Reply = { status: number; body?: unknown } | 'offline';

export interface Call {
  key: string;
  headers: Record<string, string>;
  body: unknown;
}

/**
 * A BFF on `fetch`: `script[key]` is one reply or a list used in turn (the last one repeats); a route
 * without a script answers 404 `not_found`.
 */
export function fakeBff(script: Record<string, Reply | Reply[]>) {
  const calls: Call[] = [];
  const used: Record<string, number> = {};
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({
      key,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const entry = script[key];
    const list = Array.isArray(entry)
      ? entry
      : entry
        ? [entry]
        : [{ status: 404, body: { code: 'not_found' } }];
    const n = used[key] ?? 0;
    used[key] = n + 1;
    const reply = list[Math.min(n, list.length - 1)] as Reply;
    if (reply === 'offline') throw new TypeError('Failed to fetch');
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return {
    fetchImpl,
    calls,
    count: (key: string) => calls.filter((c) => c.key === key).length,
  };
}

export const CASE = 'case-1';
export const DOCS = `/api/v1/cases/${CASE}/documents`;
export const CREATE = `POST ${DOCS}`;
export const completeOf = (id: string) => `POST ${DOCS}/${id}/complete`;

/** What `POST .../documents` answers: the pre-signed address of the object store. */
export const ticket = (documentId = 'doc-1') => ({
  status: 201,
  body: {
    documentId,
    uploadUrl: `https://objects.test/${documentId}`,
    method: 'PUT',
    headers: { 'content-type': 'application/pdf' },
  },
});

export const problem = (status: number, code: string): Reply => ({ status, body: { code } });
