import { decodeJwt } from 'jose';
import type { IdentityCustodianClient, IdentityDelegationClient } from '../clients/delegation.js';
import {
  type ActingView,
  CUSTODIAN_DENY_CODES,
  EXCHANGE_DENY_CODES,
} from '../models/delegation.js';
import { type Failure, type Outcome, ok } from '../models/finish.js';
import type { ActingContext, Session, SessionStore } from '../session.js';
import type { UpstreamResponse } from '../upstream.js';
import { asObject, attempt, failureOf, isSuccess, passThrough } from './upstreamOutcome.js';

const run = async (call: () => Promise<UpstreamResponse>): Promise<Outcome<unknown>> =>
  passThrough(await attempt(call));

/** One client the accountant may open: an active grant they hold. Ids only. */
export interface ClientEntry {
  grantId: string;
  clientUserId: string;
  scopes: unknown;
  taxYears: unknown;
  countries: unknown;
  expiresAt: unknown;
}

/**
 * Invitations and grants (PV10), passed on to identity-service with the caller's own token; identity decides
 * (`grant.create` in person, `grant.accept` for accountants, `grant.revoke` for either side). Nothing is logged here.
 */
export class DelegationService {
  constructor(private identity: IdentityDelegationClient) {}

  list(token: string) {
    return run(() => this.identity.list(token));
  }
  invite(token: string, body: unknown) {
    return run(() => this.identity.invite(token, body));
  }
  cancelInvitation(token: string, invitationId: string) {
    return run(() => this.identity.cancelInvitation(token, invitationId));
  }
  accept(token: string, code: string) {
    return run(() => this.identity.accept(token, code));
  }
  revoke(token: string, grantId: string) {
    return run(() => this.identity.revoke(token, grantId));
  }

  /** The accountant's clients: the active grants they hold, from `GET /v1/delegations`. */
  async clients(token: string): Promise<Outcome<{ clients: ClientEntry[] }>> {
    const res = await attempt(() => this.identity.list(token));
    if (!isSuccess(res)) return failureOf(res);
    const held = asObject(res.body).held;
    const grants = Array.isArray(held) ? held.map(asObject) : [];
    const clients = grants
      .filter((g) => g.status === 'active' && typeof g.id === 'string')
      .map((g) => ({
        grantId: String(g.id),
        clientUserId: String(g.clientUserId),
        scopes: g.scopes,
        taxYears: g.taxYears,
        countries: g.countries,
        expiresAt: g.expiresAt,
      }));
    return ok({ clients });
  }
}

export interface ActingOptions {
  /** How long an acting context lives without use (the session's idle time). */
  idleSeconds: number;
  now: () => number;
  /** An acting token this close to its end is exchanged again before use. */
  renewMarginMs?: number;
  /** The custodian exchange (AC05); without it a custodian context cannot be opened or renewed. */
  custodian?: IdentityCustodianClient;
}

/** What an exchange acts under: a grant (PV10) or the custody of a managed taxpayer by a workspace (AC05). */
type ExchangeTarget =
  { kind: 'grant'; grantId: string } | { kind: 'custody'; taxpayerId: string; workspaceId: string };

/** The token a case route runs with while acting: the token, or why acting ended. */
export type ActingToken = { ok: true; token: string; acting: ActingContext } | Failure;

/** A `scope` claim as a list: the standard space-separated string, or the list identity sends. */
function strings(v: unknown): string[] {
  if (typeof v === 'string') return v.split(' ').filter(Boolean);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

const numbers = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : [];

/** A refused exchange as a stable failure: the deny reason as a 403 `code`, an unknown grant as 404. */
function exchangeFailure(res: UpstreamResponse): Failure {
  const body = asObject(res.body);
  const reason = typeof body.error_description === 'string' ? body.error_description : '';
  if (res.status === 400 && body.error === 'invalid_grant') {
    if (reason === 'not_found') return { ok: false, status: 404, code: 'grant_not_found' };
    if (EXCHANGE_DENY_CODES.has(reason)) return { ok: false, status: 403, code: reason };
  }
  if (res.status === 400 && body.error === 'temporarily_unavailable') {
    return { ok: false, status: 503, code: 'audit_unavailable' };
  }
  return { ok: false, status: 502, code: 'upstream_error' };
}

/** A refused custodian exchange: no custody `client_not_found`, a deny reason as a 403, identity's flag off as 501. */
function custodianFailure(res: UpstreamResponse): Failure {
  const body = asObject(res.body);
  const reason = typeof body.error_description === 'string' ? body.error_description : '';
  if (res.status === 400 && body.error === 'invalid_grant') {
    if (reason === 'not_found') return { ok: false, status: 404, code: 'client_not_found' };
    if (CUSTODIAN_DENY_CODES.has(reason)) return { ok: false, status: 403, code: reason };
  }
  // identity's `identity.custodian_exchange` off: `taxpayer_id` is refused as an unknown parameter
  if (res.status === 400 && body.error === 'invalid_request') {
    return { ok: false, status: 501, code: 'not_implemented' };
  }
  if (res.status === 400 && body.error === 'temporarily_unavailable') {
    return { ok: false, status: 503, code: 'audit_unavailable' };
  }
  return { ok: false, status: 502, code: 'upstream_error' };
}

const targetOf = (acting: ActingContext): ExchangeTarget =>
  acting.custody
    ? {
        kind: 'custody',
        taxpayerId: acting.clientUserId,
        workspaceId: acting.custody.workspaceId,
      }
    : { kind: 'grant', grantId: acting.grantId };

/**
 * "Acting as" (PV10): an accountant opens a client's case. The BFF exchanges the accountant's token (RFC 8693) for a
 * 5-minute token with `sub` = client and `act.sub` = accountant and keeps it next to the session; case routes use it
 * until the accountant switches back. It is exchanged again shortly before its end, which identity refuses as soon as
 * the grant is revoked or past its end: the context is then dropped and the route answers the refusal.
 */
export class ActingService {
  private renewMarginMs: number;

  constructor(
    private identity: IdentityDelegationClient,
    private store: SessionStore,
    private options: ActingOptions,
  ) {
    this.renewMarginMs = options.renewMarginMs ?? 30_000;
  }

  async open(session: Session, grantId: string): Promise<Outcome<ActingView>> {
    return this.start(session, { kind: 'grant', grantId });
  }

  /**
   * Acts as the custodian of a managed taxpayer of a workspace (AC10, the AC05 exchange). Same session handling as a
   * grant: the token is kept next to the session and the case routes use it until the accountant switches back.
   */
  async openCustody(
    session: Session,
    workspaceId: string,
    taxpayerId: string,
  ): Promise<Outcome<ActingView>> {
    return this.start(session, { kind: 'custody', taxpayerId, workspaceId });
  }

  /** Switches back to the accountant's own token, whatever the session acts under (grant or custody). */
  async closeAny(sessionId: string): Promise<void> {
    await this.store.deleteActing(sessionId);
  }

  private async start(session: Session, target: ExchangeTarget): Promise<Outcome<ActingView>> {
    const exchanged = await this.exchange(session.accessToken, target);
    if (!exchanged.ok) return exchanged;
    await this.store.setActing(session.id, exchanged.value, this.options.idleSeconds);
    return ok(this.view(exchanged.value));
  }

  /** Switches back to the accountant's own token; a session acting under another grant (or none) is left alone. */
  async close(sessionId: string, grantId: string): Promise<void> {
    const acting = await this.store.getActing(sessionId);
    if (acting?.grantId === grantId) await this.store.deleteActing(sessionId);
  }

  async current(sessionId: string): Promise<ActingView | undefined> {
    const acting = await this.store.getActing(sessionId);
    return acting ? this.view(acting) : undefined;
  }

  /** The acting token for a case route, renewed near its end; undefined when the session is not acting. */
  async tokenFor(session: Session): Promise<ActingToken | undefined> {
    const acting = await this.store.getActing(session.id);
    if (!acting) return undefined;
    if (acting.expiresAt - this.options.now() > this.renewMarginMs) {
      await this.store.setActing(session.id, acting, this.options.idleSeconds);
      return { ok: true, token: acting.accessToken, acting };
    }
    const renewed = await this.exchange(session.accessToken, targetOf(acting));
    if (!renewed.ok) {
      // a refusal ends acting (revoked, ended); a passing failure keeps it for the next try
      if (renewed.status === 403 || renewed.status === 404 || renewed.status === 501)
        await this.store.deleteActing(session.id);
      return renewed;
    }
    await this.store.setActing(session.id, renewed.value, this.options.idleSeconds);
    return { ok: true, token: renewed.value.accessToken, acting: renewed.value };
  }

  private async call(subjectToken: string, target: ExchangeTarget): Promise<UpstreamResponse> {
    if (target.kind === 'grant') {
      return attempt(() => this.identity.exchange(subjectToken, target.grantId));
    }
    const custodian = this.options.custodian;
    if (!custodian) return { status: 400, body: { error: 'invalid_request' } };
    return attempt(() =>
      custodian.exchangeCustodian(subjectToken, target.taxpayerId, target.workspaceId),
    );
  }

  private async exchange(
    subjectToken: string,
    target: ExchangeTarget,
  ): Promise<Outcome<ActingContext>> {
    const res = await this.call(subjectToken, target);
    const body = asObject(res.body);
    if (res.status !== 200 || typeof body.access_token !== 'string') {
      return target.kind === 'grant' ? exchangeFailure(res) : custodianFailure(res);
    }
    const claims = decodeJwt(body.access_token);
    const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : 300;
    return ok({
      grantId: target.kind === 'grant' ? target.grantId : '',
      ...(target.kind === 'custody' ? { custody: { workspaceId: target.workspaceId } } : {}),
      clientUserId: typeof claims.sub === 'string' ? claims.sub : '',
      accessToken: body.access_token,
      expiresAt: this.options.now() + expiresIn * 1000,
      grantExpiresAt: typeof claims.grant_exp === 'number' ? claims.grant_exp * 1000 : null,
      scopes: strings(claims.scope),
      taxYears: numbers(claims.tax_years),
    });
  }

  private view(acting: ActingContext): ActingView {
    return {
      grantId: acting.custody ? null : acting.grantId,
      kind: acting.custody ? 'custody' : 'grant',
      workspaceId: acting.custody?.workspaceId ?? null,
      clientUserId: acting.clientUserId,
      expiresAt: new Date(acting.expiresAt).toISOString(),
      grantExpiresAt: acting.grantExpiresAt ? new Date(acting.grantExpiresAt).toISOString() : null,
      scopes: acting.scopes,
      taxYears: acting.taxYears,
    };
  }
}
