import type { Failure, Outcome } from '../models/finish.js';
import { TIMED_OUT, isTimedOutAnswer, isTimeout } from '../upstreamErrors.js';
import type { UpstreamResponse } from '../upstream.js';

interface ProblemBody {
  code?: unknown;
  errors?: unknown;
  codes?: unknown;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 80;

/** Keeps only `{field, code}` pairs of short strings: a service can never smuggle a value through. */
function fieldErrors(raw: unknown): { field: string; code: string }[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = raw
    .filter((e): e is { field: string; code: string } => isText(e?.field) && isText(e?.code))
    .map((e) => ({ field: e.field, code: e.code }));
  return list.length > 0 ? list : undefined;
}

/**
 * An unsuccessful answer of an internal service as a stable failure. Client errors keep status and
 * code; 503 `engine_unavailable` stays 503 (the screen offers "try again"); a 401 from a service is
 * the BFF's problem, not the user's (502); everything else is a generic 502.
 */
export function failureOf(res: UpstreamResponse): Failure {
  if (isTimedOutAnswer(res)) return { ok: false, status: 504, code: 'upstream_timeout' };
  const body = (res.body ?? {}) as ProblemBody;
  const code = isText(body.code) ? body.code : undefined;
  if (res.status === 503 && code === 'engine_unavailable') {
    return { ok: false, status: 503, code };
  }
  if (res.status >= 400 && res.status < 500 && res.status !== 401) {
    const errors = fieldErrors(body.errors);
    const codes = Array.isArray(body.codes) ? body.codes.filter(isText) : undefined;
    return {
      ok: false,
      status: res.status,
      code: code ?? 'request_failed',
      ...(errors ? { errors } : {}),
      ...(codes && codes.length > 0 ? { codes } : {}),
    };
  }
  return { ok: false, status: 502, code: 'upstream_error' };
}

export const isSuccess = (res: UpstreamResponse) => res.status >= 200 && res.status < 300;

/** A call to an internal service; one that throws is a 504 `upstream_timeout` when it ran out of time, else a 502. */
export async function attempt(call: () => Promise<UpstreamResponse>): Promise<UpstreamResponse> {
  try {
    return await call();
  } catch (e) {
    return isTimeout(e) ? { ...TIMED_OUT } : { status: 502, body: undefined };
  }
}

export function passThrough(res: UpstreamResponse): Outcome<unknown> {
  return isSuccess(res) ? { ok: true, status: res.status, value: res.body } : failureOf(res);
}

export const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
