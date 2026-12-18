import type { LegalClient } from '../clients/legal.js';
import type { Failure } from '../models/finish.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** One legal document for the client: the text and what the person is shown next to it (V08). */
export interface LegalText {
  document: string;
  language: string;
  version: string;
  /** Date the version is in force from; null while it is a draft. */
  effective: string | null;
  markdown: string;
}

export type LegalAnswer =
  | { ok: true; status: 200; etag: string; value: LegalText }
  | { ok: true; status: 304; etag: string }
  | Failure;

interface Cached {
  etag: string;
  value: LegalText;
}

const MAX_ENTRIES = 64;
const DEFAULT_LANGUAGE = 'bg';

/**
 * The public legal texts through the BFF (V08). Identity-service is asked with the ETag it gave last (a 304 costs
 * almost nothing), the last good text of each document and language is kept in memory, and the visitor's own
 * `If-None-Match` is answered 304 here when it names the current version. Nothing personal passes: no token, no cookie.
 */
export class LegalService {
  private readonly cache = new Map<string, Cached>();

  constructor(private readonly identity: LegalClient) {}

  async index() {
    const res = await attempt(() => this.identity.index());
    return isSuccess(res) ? { ok: true as const, value: res.body } : failureOf(res);
  }

  async document(
    document: string,
    lang: string | undefined,
    clientEtag: string | undefined,
  ): Promise<LegalAnswer> {
    const key = `${document}|${lang ?? DEFAULT_LANGUAGE}`;
    const known = this.cache.get(key);
    const fresh = await this.fetchFresh(document, lang, known?.etag);
    if (fresh.status === 304 && known) return this.answer(known, clientEtag);
    if (fresh.status === 200 && fresh.markdown !== undefined && fresh.version && fresh.etag) {
      const value: LegalText = {
        document,
        language: fresh.language ?? lang ?? DEFAULT_LANGUAGE,
        version: fresh.version,
        effective: fresh.effective ?? null,
        markdown: fresh.markdown,
      };
      return this.answer(this.remember(key, { etag: fresh.etag, value }), clientEtag);
    }
    if (fresh.status >= 400 && fresh.status < 500 && fresh.status !== 401) {
      return failureOf({ status: fresh.status, body: { code: fresh.code } });
    }
    // identity is down or sent something unusable: the last good text beats an error page
    return known ? this.answer(known, clientEtag) : failureOf({ status: 502, body: undefined });
  }

  private async fetchFresh(document: string, lang: string | undefined, etag: string | undefined) {
    try {
      return await this.identity.document(document, lang, etag);
    } catch {
      return { status: 502 };
    }
  }

  private remember(key: string, entry: Cached): Cached {
    if (!this.cache.has(key) && this.cache.size >= MAX_ENTRIES) this.cache.clear();
    this.cache.set(key, entry);
    return entry;
  }

  private answer(entry: Cached, clientEtag: string | undefined): LegalAnswer {
    if (clientEtag && clientEtag.split(',').some((t) => t.trim() === entry.etag)) {
      return { ok: true, status: 304, etag: entry.etag };
    }
    return { ok: true, status: 200, etag: entry.etag, value: entry.value };
  }
}
