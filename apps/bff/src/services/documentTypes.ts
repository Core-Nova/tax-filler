import type { DocumentTypesClient } from '../clients/documentTypes.js';
import type { Failure } from '../models/finish.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** At most this many callers are remembered; the oldest entry goes first. */
const MAX_CALLERS = 5000;

/** The registry with the tag of its version. */
export interface TaggedRegistry {
  ok: true;
  etag: string;
  value: unknown;
}

interface Entry {
  until: number;
  etag: string;
}

/**
 * The registry of document types (TX21), relayed from document-service for a person and for a firm.
 *
 * The body is the same for every caller, so one copy is kept per version (country and version number). Whether a caller
 * may see it is the flag `documents.type_registry`, read by document-service for the caller (the firm, else the person):
 * that answer is remembered per caller for `ttlMs`. Only a good answer is remembered: a 404 (the flag is off) or a failure
 * is asked again at the next call. Reference data only, nothing of a person or a firm is kept but an opaque id.
 */
export class DocumentTypesService {
  private readonly callers = new Map<string, Entry>();
  private readonly versions = new Map<string, unknown>();

  constructor(
    private readonly documents: DocumentTypesClient,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** `caller`: whom the flag is read for, the active firm's id or the person's. */
  async registry(caller: string, token: string): Promise<TaggedRegistry | Failure> {
    const seen = this.callers.get(caller);
    if (seen && seen.until > this.now() && this.versions.has(seen.etag)) {
      return { ok: true, etag: seen.etag, value: this.versions.get(seen.etag) };
    }
    const res = await attempt(() => this.documents.registry(token));
    if (!isSuccess(res)) return failureOf(res);
    const etag = tagOf(res.body);
    if (!etag) return { ok: false, status: 502, code: 'upstream_error' };
    this.versions.set(etag, res.body);
    this.remember(caller, etag);
    return { ok: true, etag, value: res.body };
  }

  private remember(caller: string, etag: string): void {
    if (this.ttlMs <= 0) return;
    this.callers.delete(caller);
    if (this.callers.size >= MAX_CALLERS) {
      const oldest = this.callers.keys().next();
      if (!oldest.done) this.callers.delete(oldest.value);
    }
    this.callers.set(caller, { until: this.now() + this.ttlMs, etag });
  }
}

/** `"BG-1"`: the country and version of the registry; undefined for a body that names neither. */
function tagOf(body: unknown): string | undefined {
  const { country, version } = asObject(body);
  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) return undefined;
  return typeof version === 'number' && Number.isInteger(version)
    ? `"${country}-${String(version)}"`
    : undefined;
}
