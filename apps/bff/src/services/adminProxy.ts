import type { AdminFlagsClient } from '../clients/adminFlags.js';
import type { AdminUsageClient, UsageRange } from '../clients/adminUsage.js';
import type { IdentityAdminClient } from '../clients/identityAdmin.js';
import type { UpstreamResponse } from '../upstream.js';
import { type AdminArea, mayUse } from './adminAccess.js';

/** The signed-in admin: the roles decide what the BFF forwards, the token is what the upstream checks again. */
export interface AdminPrincipal {
  token: string;
  roles: string[];
}

/** The BFF's own role check refused: the same deny reason the services give (catalogue `staff_role_required`). */
const FORBIDDEN: UpstreamResponse = { status: 403, body: { code: 'staff_role_required' } };

/** Forwards admin calls to admin-service and identity after the BFF's own role check (defence in depth). */
export class AdminProxyService {
  constructor(
    private flags: AdminFlagsClient,
    private identity: IdentityAdminClient,
    private usage: AdminUsageClient,
  ) {}

  listFlags(who: AdminPrincipal, environment: string | undefined) {
    return this.guard(who, 'flags', () => this.flags.list(who.token, environment));
  }
  updateFlag(who: AdminPrincipal, key: string, environment: string | undefined, rule: unknown) {
    return this.guard(who, 'flags', () => this.flags.update(who.token, key, environment, rule));
  }
  flagHistory(who: AdminPrincipal, key: string, environment: string | undefined) {
    return this.guard(who, 'flags', () => this.flags.history(who.token, key, environment));
  }
  evaluateFlag(who: AdminPrincipal, key: string, query: string) {
    return this.guard(who, 'flags', () => this.flags.evaluate(who.token, key, query));
  }

  findUsers(who: AdminPrincipal, email: string) {
    return this.guard(who, 'users', () => this.identity.findUsers(who.token, email));
  }
  userAction(who: AdminPrincipal, userId: string, action: string) {
    return this.guard(who, 'users', () => this.identity.userAction(who.token, userId, action));
  }
  userSessions(who: AdminPrincipal, userId: string) {
    return this.guard(who, 'users', () => this.identity.sessions(who.token, userId));
  }
  setRoles(who: AdminPrincipal, userId: string, roles: string[]) {
    return this.guard(who, 'users.roles', () => this.identity.setRoles(who.token, userId, roles));
  }

  usageSummary(who: AdminPrincipal) {
    return this.guard(who, 'usage', () => this.usage.summary(who.token));
  }
  usageDaily(who: AdminPrincipal, range: UsageRange) {
    return this.guard(who, 'usage', () => this.usage.daily(who.token, range));
  }
  usageFunnel(who: AdminPrincipal, range: UsageRange) {
    return this.guard(who, 'usage', () => this.usage.funnel(who.token, range));
  }

  private guard(who: AdminPrincipal, area: AdminArea, call: () => Promise<UpstreamResponse>) {
    return mayUse(who.roles, area) ? call() : Promise.resolve(FORBIDDEN);
  }
}
