import type { IdentityWorkspaceClient } from '../clients/workspaces.js';
import { type Outcome, ok } from '../models/finish.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** One workspace of the caller: a firm they work in, or a firm whose client portal they use. */
export interface Workspace {
  firmId: string;
  name: string;
  /** `portal` for a contact of the client portal, `firm` for a member. */
  kind: 'firm' | 'portal';
  active: boolean;
}

/** What the app gets after switching. */
export interface SwitchedWorkspace {
  firmId: string;
  /** True when the session's tokens were renewed, so the other workspace opens at once. */
  tokenRefreshed: boolean;
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

/** The usable entries of identity's list, reduced to what the switcher shows; deactivated memberships are left out. */
function workspacesOf(body: unknown): Workspace[] {
  const { items } = asObject(body);
  if (!Array.isArray(items)) return [];
  return items.flatMap((raw) => {
    const e = asObject(raw);
    const firmId = text(e.firmId, 64);
    const name = text(e.name, 200);
    if (!firmId || name === undefined || e.status !== 'active') return [];
    const portal = Array.isArray(e.roles) && e.roles.length === 1 && e.roles[0] === 'contact';
    return [{ firmId, name, kind: portal ? 'portal' : 'firm', active: e.active === true }];
  });
}

/**
 * The workspace switcher: the firms and client portals a person can open, and the choice of the active one.
 * identity-service decides (404 `firm_not_found` for one the caller cannot use); the token only carries the new
 * firm after a refresh, so a cookie session is renewed here.
 */
export class WorkspaceService {
  constructor(private identity: IdentityWorkspaceClient) {}

  async list(token: string): Promise<Outcome<{ items: Workspace[] }>> {
    const res = await attempt(() => this.identity.firms(token));
    return isSuccess(res) ? ok({ items: workspacesOf(res.body) }) : failureOf(res);
  }

  async switchTo(
    token: string,
    firmId: string,
    refresh: () => Promise<boolean>,
  ): Promise<Outcome<SwitchedWorkspace>> {
    const res = await attempt(() => this.identity.switchTo(token, firmId));
    if (!isSuccess(res)) return failureOf(res);
    let tokenRefreshed = false;
    try {
      tokenRefreshed = await refresh();
    } catch {
      // switched, but the renewal did not work now: the next refresh carries the new firm
    }
    return ok({ firmId, tokenRefreshed });
  }
}
