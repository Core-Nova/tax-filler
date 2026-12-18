import type { Page } from '@playwright/test';
import { BFF } from './fixtures';

/** One answer of the BFF: status and the JSON body (or the text when it is not JSON). */
export interface Reply {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- bodies are read field by field in the specs
  body: any;
}

/**
 * A call to the BFF with the page's own session cookie and its CSRF token, like the app makes it. `ifMatch` is the case
 * version in quotes (`"3"`); a stale one is 409 `case_changed`.
 */
export async function bffCall(
  page: Page,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  options: { data?: unknown; ifMatch?: string } = {},
): Promise<Reply> {
  const headers: Record<string, string> = {};
  if (method !== 'GET') {
    const me = await page.request.get(`${BFF}/api/v1/me`);
    headers['x-csrf-token'] = ((await me.json()) as { csrfToken: string }).csrfToken;
  }
  if (options.ifMatch) headers['if-match'] = options.ifMatch;
  const res = await page.request.fetch(`${BFF}${path}`, {
    method,
    headers,
    ...(options.data === undefined ? {} : { data: options.data }),
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON: keep the text */
  }
  return { status: res.status(), body };
}
