import type {
  BillingSlotsClient,
  IdentityWorkspaceDirectoryClient,
  SlotQuery,
} from '../clients/accountantWorkspaces.js';
import type { ActingView } from '../models/delegation.js';
import { type Failure, type Outcome, ok } from '../models/finish.js';
import type { Session } from '../session.js';
import type { ActingService } from './delegation.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** One workspace of an accountant (AC03): their own (`solo`) or a firm's. Ids and display data only. */
export interface AccountantWorkspace {
  id: string;
  kind: 'solo' | 'firm';
  name: string | null;
  roles: string[];
  active: boolean;
}

/** A season's slots of a workspace (AC08). */
export interface WorkspaceSlots {
  season: number;
  used: number;
  limit: number;
  held?: boolean;
}

/** Who asks: the signed-in person (the flag is targeted on them) and their own token. */
export interface Caller {
  userId: string;
  roles: string[];
  token: string;
}

/** What the browser sends to create a managed client (AC06 defines the stored record). */
export interface NewManagedClient {
  displayName: string;
}

/**
 * The managed clients of a workspace (AC06 seam). identity-service has no managed-taxpayer endpoints yet, so the only
 * implementation answers 501 `not_implemented`; AC06 wires one that calls identity with the caller's token.
 */
export interface ManagedClients {
  list(caller: Caller, workspaceId: string): Promise<Outcome<unknown>>;
  create(caller: Caller, workspaceId: string, body: NewManagedClient): Promise<Outcome<unknown>>;
  invite(
    caller: Caller,
    workspaceId: string,
    taxpayerId: string,
    email: string,
  ): Promise<Outcome<unknown>>;
  archive(caller: Caller, workspaceId: string, taxpayerId: string): Promise<Outcome<unknown>>;
  /** One managed client's data as a file; needs a permission the custodian bundle lacks today (`account.export`). */
  export(caller: Caller, workspaceId: string, taxpayerId: string): Promise<Outcome<unknown>>;
}

const notImplemented = (): Failure => ({ ok: false, status: 501, code: 'not_implemented' });

/** Until AC06: every managed-client call is 501. */
export class NotYetManagedClients implements ManagedClients {
  list() {
    return Promise.resolve(notImplemented());
  }
  create() {
    return Promise.resolve(notImplemented());
  }
  invite() {
    return Promise.resolve(notImplemented());
  }
  archive() {
    return Promise.resolve(notImplemented());
  }
  export() {
    return Promise.resolve(notImplemented());
  }
}

export interface AccountantWorkspaceOptions {
  /** Flag `accountant.workspace_clients` for this person: off, the client routes answer 404. */
  clientsEnabled: (userId: string, roles: string[]) => Promise<boolean>;
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);

function workspaceOf(raw: unknown): AccountantWorkspace | undefined {
  const e = asObject(raw);
  const id = text(e.id, 64);
  if (!id || (e.kind !== 'solo' && e.kind !== 'firm')) return undefined;
  return {
    id,
    kind: e.kind,
    name: text(e.name, 200) ?? null,
    roles: Array.isArray(e.roles) ? e.roles.filter((r): r is string => typeof r === 'string') : [],
    active: e.active === true,
  };
}

function slotsOf(body: unknown, season: number): WorkspaceSlots {
  const b = asObject(body);
  const slots: WorkspaceSlots = { season, used: count(b.used), limit: count(b.limit) };
  if (typeof b.held === 'boolean') slots.held = b.held;
  return slots;
}

const flagOff = (): Failure => ({ ok: false, status: 404, code: 'not_found' });

/**
 * The accountant's workspaces (AC10): identity's directory, billing's slots, the managed clients (AC06 seam) and the
 * switch into a client's case with the custodian exchange (AC05). identity and billing decide who may; the BFF only
 * narrows the answers and keeps the acting token in the session. Nothing about a client is logged here.
 */
export class AccountantWorkspaceService {
  constructor(
    private identity: IdentityWorkspaceDirectoryClient,
    private billing: BillingSlotsClient,
    private acting: ActingService,
    private clients: ManagedClients,
    private options: AccountantWorkspaceOptions,
  ) {}

  async list(token: string): Promise<Outcome<{ items: AccountantWorkspace[] }>> {
    const res = await attempt(() => this.identity.list(token));
    if (!isSuccess(res)) return failureOf(res);
    const { items } = asObject(res.body);
    const list = Array.isArray(items) ? items.map(workspaceOf) : [];
    return ok({ items: list.filter((w): w is AccountantWorkspace => w !== undefined) });
  }

  async get(token: string, workspaceId: string): Promise<Outcome<AccountantWorkspace>> {
    const res = await attempt(() => this.identity.get(token, workspaceId));
    if (!isSuccess(res)) return failureOf(res);
    const workspace = workspaceOf(res.body);
    return workspace ? ok(workspace) : { ok: false, status: 502, code: 'upstream_error' };
  }

  /** billing's table for a season, with the caller's own token; its 404 while `accountant.slots` is off passes. */
  async slots(
    token: string,
    workspaceId: string,
    query: SlotQuery,
  ): Promise<Outcome<WorkspaceSlots>> {
    const res = await attempt(() => this.billing.slots(token, workspaceId, query));
    return isSuccess(res) ? ok(slotsOf(res.body, query.season)) : failureOf(res);
  }

  /** Runs a managed-client call when the flag is on for the caller; off, the route does not exist (404). */
  async withClients(
    caller: Caller,
    call: (clients: ManagedClients) => Promise<Outcome<unknown>>,
  ): Promise<Outcome<unknown>> {
    if (!(await this.clientsOn(caller))) return flagOff();
    return call(this.clients);
  }

  /** Opens a managed client's case: the custodian exchange, kept in the session like a grant's acting token. */
  async switchTo(
    caller: Caller,
    session: Session,
    workspaceId: string,
    taxpayerId: string,
  ): Promise<Outcome<ActingView>> {
    if (!(await this.clientsOn(caller))) return flagOff();
    return this.acting.openCustody(session, workspaceId, taxpayerId);
  }

  switchBack(sessionId: string): Promise<void> {
    return this.acting.closeAny(sessionId);
  }

  private async clientsOn(caller: Caller): Promise<boolean> {
    try {
      return await this.options.clientsEnabled(caller.userId, caller.roles);
    } catch {
      return false;
    }
  }
}
