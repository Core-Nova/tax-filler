import type { JurisdictionsClient } from '../clients/jurisdictions.js';
import type { Outcome } from '../models/finish.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** At most this many callers are remembered; the oldest entry goes first. */
const MAX_CALLERS = 5000;

interface Entry {
  until: number;
  value: unknown;
}

/**
 * The jurisdictions a person may start a return in: tax-engine's pack registry, answered with the caller's own
 * token (country flags are per caller) and remembered per caller (`sub`) for `ttlMs`. Only a good answer is
 * remembered, so a registry that was down is asked again at the next call. Nothing here is personal data: it is
 * pack data keyed by an opaque id and kept in memory only.
 */
export class JurisdictionsService {
  private readonly cache = new Map<string, Entry>();

  constructor(
    private readonly engine: JurisdictionsClient,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  async list(userId: string, token: string): Promise<Outcome<unknown>> {
    const hit = this.cache.get(userId);
    if (hit && hit.until > this.now()) return { ok: true, status: 200, value: hit.value };
    const res = await attempt(() => this.engine.list(token));
    if (!isSuccess(res)) return failureOf(res);
    this.remember(userId, res.body);
    return { ok: true, status: 200, value: res.body };
  }

  /**
   * Adds the pack's languages to `jurisdiction` of a case, or of every case of a list (filing-service does not
   * serve them yet). Best effort: when the registry cannot be read, or lists no such pack, the body is returned
   * as it came; a case never fails because of this.
   */
  async withLanguages(userId: string, token: string, body: unknown): Promise<unknown> {
    const cases = Array.isArray(body) ? body : [body];
    if (!cases.some(hasJurisdiction)) return body;
    const listed = await this.list(userId, token);
    if (!listed.ok) return body;
    const byKey = languagesByJurisdiction(listed.value);
    return Array.isArray(body)
      ? body.map((c) => fillLanguages(c, byKey))
      : fillLanguages(body, byKey);
  }

  private remember(userId: string, value: unknown): void {
    if (this.ttlMs <= 0) return;
    this.cache.delete(userId);
    if (this.cache.size >= MAX_CALLERS) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(userId, { until: this.now() + this.ttlMs, value });
  }
}

interface CaseWithJurisdiction {
  jurisdiction: { country?: unknown; taxYear?: unknown; languages?: unknown };
}

function hasJurisdiction(c: unknown): c is CaseWithJurisdiction {
  const j = (c as { jurisdiction?: unknown } | null | undefined)?.jurisdiction;
  return typeof j === 'object' && j !== null;
}

/** `country/year` to the languages of that pack, from the registry's listing. */
function languagesByJurisdiction(listing: unknown): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const rows = (listing as { jurisdictions?: unknown } | undefined)?.jurisdictions;
  if (!Array.isArray(rows)) return out;
  for (const r of rows) {
    const { country, taxYear, languages } = (r ?? {}) as Record<string, unknown>;
    if (typeof country === 'string' && typeof taxYear === 'number' && Array.isArray(languages)) {
      out.set(
        `${country}/${taxYear}`,
        languages.filter((l): l is string => typeof l === 'string'),
      );
    }
  }
  return out;
}

function fillLanguages(c: unknown, byKey: Map<string, string[]>): unknown {
  return hasJurisdiction(c) ? withPackLanguages(c, byKey) : c;
}

function withPackLanguages(c: CaseWithJurisdiction, byKey: Map<string, string[]>): unknown {
  const j = c.jurisdiction;
  if (Array.isArray(j.languages)) return c;
  const languages = byKey.get(`${String(j.country)}/${String(j.taxYear)}`);
  return languages && languages.length > 0 ? { ...c, jurisdiction: { ...j, languages } } : c;
}
