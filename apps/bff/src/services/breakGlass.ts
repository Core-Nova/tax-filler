import { type Permission, ROLES, type RoleName } from '@taxfiller/authz';
import type {
  BreakGlassClient,
  BreakGlassDecision,
  BreakGlassReader,
  NewBreakGlassRequest,
} from '../clients/breakGlass.js';
import { type BreakGlassContext, type BreakGlassStore, viewOf } from '../models/breakGlass.js';
import type { UpstreamResponse } from '../upstream.js';
import { isSuccess } from './upstreamOutcome.js';

/** The signed-in staff member: admin session id (the store key), own token and roles. */
export interface StaffCaller {
  sessionId: string;
  token: string;
  roles: readonly string[];
}

/** What the read-only view may read with the break-glass token. */
export type BreakGlassRead = 'cases' | 'case' | 'answers' | 'documents';

const refusal = (status: number, code: string): UpstreamResponse => ({ status, body: { code } });
/** The BFF's own role check refused: the deny reason the services give (catalogue `staff_role_required`). */
const FORBIDDEN = refusal(403, 'staff_role_required');
const NOT_OPEN = refusal(404, 'break_glass_not_open');
const EXPIRED = refusal(410, 'break_glass_expired');
const EXPIRED_GRACE_SECONDS = 60;

/** Whether one of the roles holds the permission outright (the catalogue's role bundles). */
export function holds(roles: readonly string[], permission: Permission): boolean {
  return roles.some((role) => ROLES[role as RoleName]?.permissions.includes(permission) === true);
}

interface IssuedToken {
  accessToken?: unknown;
  expiresAt?: unknown;
}

interface SessionItem {
  id?: unknown;
  userId?: unknown;
  ticket?: unknown;
  reason?: unknown;
}

/**
 * Break-glass in the admin panel (PV13b). Support files a request, sees its own requests, opens an approved one and
 * reads the user's case read only; an admin works the approval queue. Roles are checked here first and again by
 * identity-service, which also enforces the four-eyes rule, the windows, the second factor and records every decision.
 * The read-only token identity issues on open stays in the BFF (store keyed by the admin session) and is used only for
 * the case reads below; the browser never sees it. Ending early drops the token here and records the end at identity.
 */
export class BreakGlassService {
  constructor(
    private readonly identity: BreakGlassClient,
    private readonly reader: BreakGlassReader,
    private readonly store: BreakGlassStore,
    private readonly now: () => number = Date.now,
  ) {}

  request(who: StaffCaller, body: NewBreakGlassRequest): Promise<UpstreamResponse> {
    if (!holds(who.roles, 'breakglass.request')) return Promise.resolve(FORBIDDEN);
    return this.identity.request(who.token, body);
  }

  mine(who: StaffCaller): Promise<UpstreamResponse> {
    if (!holds(who.roles, 'breakglass.request')) return Promise.resolve(FORBIDDEN);
    return this.identity.mine(who.token);
  }

  pending(who: StaffCaller): Promise<UpstreamResponse> {
    if (!holds(who.roles, 'breakglass.approve')) return Promise.resolve(FORBIDDEN);
    return this.identity.pending(who.token);
  }

  decide(who: StaffCaller, id: string, decision: BreakGlassDecision): Promise<UpstreamResponse> {
    if (!holds(who.roles, 'breakglass.approve')) return Promise.resolve(FORBIDDEN);
    return this.identity.decide(who.token, id, decision);
  }

  /** Opens the caller's approved request: takes the token from identity and keeps it under the admin session. */
  async open(who: StaffCaller, id: string): Promise<UpstreamResponse> {
    if (!holds(who.roles, 'breakglass.request')) return FORBIDDEN;
    const current = await this.store.get(who.sessionId);
    if (current && current.expiresAt > this.now()) return refusal(409, 'break_glass_already_open');
    const mine = await this.identity.mine(who.token);
    if (!isSuccess(mine)) return mine;
    const items = ((mine.body as { items?: SessionItem[] } | undefined)?.items ??
      []) as SessionItem[];
    const item = items.find((entry) => entry.id === id);
    if (!item) return refusal(404, 'break_glass_not_found');
    const issued = await this.identity.open(who.token, id);
    if (!isSuccess(issued)) return issued;
    const context = this.contextOf(item, issued.body as IssuedToken | undefined);
    if (!context) return refusal(502, 'upstream_error');
    // kept a minute past the token, so a late read is told "expired" rather than "never opened"
    const ttl = Math.ceil((context.expiresAt - this.now()) / 1000) + EXPIRED_GRACE_SECONDS;
    await this.store.set(who.sessionId, context, ttl);
    return { status: 200, body: viewOf(context) };
  }

  /** The open session of this admin session, for the banner; 404 when none, 410 once it ran out. */
  async active(who: StaffCaller): Promise<UpstreamResponse> {
    if (!holds(who.roles, 'breakglass.request')) return FORBIDDEN;
    const context = await this.live(who.sessionId);
    return 'status' in context ? context : { status: 200, body: viewOf(context) };
  }

  /** One read of the user's case with the break-glass token; filing-service decides on `bg.sub` and records it. */
  async read(
    who: StaffCaller,
    id: string,
    what: BreakGlassRead,
    caseId = '',
  ): Promise<UpstreamResponse> {
    if (!holds(who.roles, 'breakglass.request')) return FORBIDDEN;
    const context = await this.live(who.sessionId, id);
    if ('status' in context) return context;
    const res = await this.call(context.accessToken, what, caseId);
    if (res.status === 401) {
      await this.store.delete(who.sessionId);
      return EXPIRED;
    }
    return res;
  }

  /** Ends the open session now: the token is dropped first, then identity records the end. */
  async end(who: StaffCaller, id: string): Promise<UpstreamResponse> {
    if (!holds(who.roles, 'breakglass.request')) return FORBIDDEN;
    const context = await this.store.get(who.sessionId);
    if (context?.id === id) await this.store.delete(who.sessionId);
    const res = await this.identity.end(who.token, id);
    const code = (res.body as { code?: unknown } | undefined)?.code;
    // it had already run out at identity: access is over either way
    if (res.status === 409 && code === 'break_glass_not_open')
      return { status: 204, body: undefined };
    return res;
  }

  private async live(
    sessionId: string,
    id?: string,
  ): Promise<BreakGlassContext | UpstreamResponse> {
    const context = await this.store.get(sessionId);
    if (!context) return NOT_OPEN;
    if (context.expiresAt <= this.now()) {
      await this.store.delete(sessionId);
      return EXPIRED;
    }
    if (id !== undefined && context.id !== id) return NOT_OPEN;
    return context;
  }

  private call(token: string, what: BreakGlassRead, caseId: string): Promise<UpstreamResponse> {
    if (what === 'cases') return this.reader.cases(token);
    if (what === 'case') return this.reader.getCase(token, caseId);
    if (what === 'answers') return this.reader.answers(token, caseId);
    return this.reader.documents(token, caseId);
  }

  private contextOf(
    item: SessionItem,
    issued: IssuedToken | undefined,
  ): BreakGlassContext | undefined {
    const expiresAt = typeof issued?.expiresAt === 'string' ? Date.parse(issued.expiresAt) : NaN;
    const token = issued?.accessToken;
    if (typeof token !== 'string' || token.length === 0 || !(expiresAt > this.now()))
      return undefined;
    return {
      id: text(item.id),
      userId: text(item.userId),
      ticket: text(item.ticket),
      reason: text(item.reason),
      accessToken: token,
      expiresAt,
    };
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
