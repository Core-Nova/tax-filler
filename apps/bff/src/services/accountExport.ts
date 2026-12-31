import type { ExportClient } from '../clients/account.js';
import {
  EXPORT_PARTS,
  type ExportFile,
  type PartResult,
  exportFileName,
} from '../models/account.js';
import type { Outcome } from '../models/finish.js';
import type { RateLimiter } from '../rateLimit.js';
import { assembleExport } from './accountExportShape.js';
import { asObject } from './upstreamOutcome.js';

export interface ExportLimits {
  limit: number;
  windowSeconds: number;
}

export interface BuiltExport {
  file: ExportFile;
  fileName: string;
  /** document-service says its part is short (`complete: false`, a very large account). */
  short: boolean;
}

const isUsable = (r: PartResult) =>
  r.status === 200 && r.body !== null && typeof r.body === 'object';

/** A service that refuses a delegated token says so with this code; the whole export is then refused the same way. */
const refusedAsDelegate = (r: PartResult) =>
  r.status === 403 && asObject(r.body).code === 'owner_in_person_required';

/**
 * "Download my data": asks every service for the caller's own data at once and joins the answers into
 * one file. All or nothing: when any service cannot answer, there is no file, and the failure names
 * which parts broke, so a half export is never mistaken for a full one. Holds no state and logs nothing.
 */
export class AccountExportService {
  constructor(
    private client: ExportClient,
    private limiter: RateLimiter,
    private limits: ExportLimits,
    private now: () => number = Date.now,
  ) {}

  /** True when this user may export now (a few times an hour). A limiter that fails lets the call through. */
  async allowed(userId: string): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
    try {
      const v = await this.limiter.hit(
        'account-export',
        userId,
        this.limits.limit,
        this.limits.windowSeconds,
      );
      return v.allowed ? { ok: true } : { ok: false, retryAfterSeconds: v.retryAfterSeconds };
    } catch {
      return { ok: true };
    }
  }

  async build(userId: string, token: string): Promise<Outcome<BuiltExport>> {
    const results = await Promise.all(EXPORT_PARTS.map((p) => this.client.fetchPart(p, token)));
    if (results.some(refusedAsDelegate)) {
      return { ok: false, status: 403, code: 'owner_in_person_required' };
    }
    const failed = results.filter((r) => !isUsable(r));
    if (failed.length > 0) {
      return {
        ok: false,
        status: 502,
        code: 'export_incomplete',
        parts: failed.map((r) => r.part),
      };
    }
    const at = new Date(this.now());
    return {
      ok: true,
      status: 200,
      value: {
        file: assembleExport(results, userId, at.toISOString()),
        fileName: exportFileName(at),
        short: results.some((r) => r.part === 'documents' && asObject(r.body).complete === false),
      },
    };
  }
}
