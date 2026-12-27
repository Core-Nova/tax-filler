import type { Api, RequestExtra } from '../../../../api/client';

export type Requester = Pick<Api, 'request' | 'downloadBlob'>;

export const BASE = '/api/firm/v1';
export const MERGE_PATCH = 'application/merge-patch+json';
/** The BFF waits up to 30 seconds for a computation; the client waits a little longer than that. */
export const SLOW_MS = 40_000;

export const seg = encodeURIComponent;
/** The version a write was read with. */
export const tag = (version: number) => ({ ifMatch: `"${String(version)}"`, retries: 0 }) as const;

/** The request layer and the language of the texts, as every call needs them. */
export interface Caller {
  api: Requester;
  language: () => 'bg' | 'en';
}

export function read<T>({ api, language }: Caller, path: string, slow = false): Promise<T> {
  return api.request<T>('GET', `${BASE}${path}`, undefined, {
    retries: 0,
    language: language(),
    ...(slow ? { timeoutMs: SLOW_MS } : {}),
  });
}

type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Extra = Pick<RequestExtra, 'ifMatch' | 'idempotencyKey' | 'contentType' | 'timeoutMs'>;

/** A write is never repeated by the client; `body` and `extra` are as the route needs them. */
export function write<T>(
  { api, language }: Caller,
  [method, path]: [Method, string],
  body: unknown,
  extra: Extra = {},
): Promise<T> {
  const options = { retries: 0, language: language(), ...extra };
  return api.request<T>(method, `${BASE}${path}`, body, options);
}
