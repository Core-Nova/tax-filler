/** A failed call: the HTTP status and the stable `code` of the problem+json answer. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT';
  body?: unknown;
}

let csrfToken = '';
let onUnauthorized: (() => void) | undefined;

/** The token the BFF issued with `/api/admin/me`; sent on every changing request. */
export function setCsrfToken(token: string): void {
  csrfToken = token;
}

/** Called when any request is answered 401, so the session layer can show the signed-out state. */
export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  onUnauthorized = handler;
}

async function errorOf(res: Response): Promise<ApiError> {
  let code = 'request_failed';
  try {
    const body = (await res.json()) as { code?: unknown };
    if (typeof body.code === 'string') code = body.code;
  } catch {
    // no JSON body: keep the generic code
  }
  return new ApiError(res.status, code);
}

/** One call to the admin API of the BFF (same origin, cookie session, CSRF header on changes). */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { accept: 'application/json' };
  if (method !== 'GET') headers['x-csrf-token'] = csrfToken;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  if (!res.ok) {
    if (res.status === 401) onUnauthorized?.();
    throw await errorOf(res);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
