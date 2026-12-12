import type { HandoffStore } from '../handoffStore.js';
import { type Failure, type Outcome, ok } from '../models/finish.js';
import { randomId } from '../session.js';
import type { UpstreamResponse } from '../upstream.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** The part of filing-service the hand-off needs: the case is read with the caller's token (it is theirs or 404). */
export interface CaseLookup {
  getCase(token: string, caseId: string): Promise<UpstreamResponse>;
}

export interface HandoffCode {
  code: string;
  /** ISO time after which the code no longer works. */
  expiresAt: string;
}

export interface HandoffOptions {
  ttlSeconds: number;
  now: () => number;
  /** The address the phone opens for a code, e.g. `https://app.example/documents/handoff`. */
  linkBase: string;
  /** Whether the flag `documents.qr_handoff` is on for this person. */
  enabled: (userId: string, roles: string[]) => Promise<boolean>;
}

const notFound = (): Failure => ({ ok: false, status: 404, code: 'handoff_not_found' });
/** Flag off: the routes behave as if they did not exist. */
const notFoundFlag = (): Failure => ({ ok: false, status: 404, code: 'not_found' });

/**
 * The desktop-to-phone hand-off of a document upload. The desktop asks for a code for one of its cases; the phone,
 * signed in as the same person, trades it for that case's id once. The code is random (256 bits), works for a few
 * minutes and once, is stored only as a hash, and says nothing about the person or the return. A code that is unknown,
 * used, run out or made by another person is the same 404 `handoff_not_found`. Behind the flag `documents.qr_handoff`.
 */
export class HandoffService {
  constructor(
    private store: HandoffStore,
    private cases: CaseLookup,
    private options: HandoffOptions,
  ) {}

  async create(
    who: { userId: string; roles: string[]; token: string },
    caseId: string,
  ): Promise<Outcome<HandoffCode & { link: string }>> {
    if (!(await this.options.enabled(who.userId, who.roles))) return notFoundFlag();
    const res = await attempt(() => this.cases.getCase(who.token, caseId));
    if (!isSuccess(res)) return failureOf(res);
    const code = randomId(32);
    await this.store.put(code, { userId: who.userId, caseId }, this.options.ttlSeconds);
    const expiresAt = new Date(this.options.now() + this.options.ttlSeconds * 1000).toISOString();
    return ok({ code, expiresAt, link: `${this.options.linkBase}?code=${code}` }, 201);
  }

  async redeem(
    who: { userId: string; roles: string[] },
    code: string,
  ): Promise<Outcome<{ caseId: string }>> {
    if (!(await this.options.enabled(who.userId, who.roles))) return notFoundFlag();
    const entry = await this.store.take(code);
    if (!entry || entry.userId !== who.userId) return notFound();
    return ok({ caseId: entry.caseId });
  }
}
