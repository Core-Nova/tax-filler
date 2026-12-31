import type { AdminFirmErasuresClient } from '../clients/adminFirmErasures.js';
import type { UpstreamResponse } from '../upstream.js';
import { mayUse } from './adminAccess.js';
import type { AdminPrincipal } from './adminProxy.js';

/** The BFF's own role check refused: the same deny reason the services give. */
const FORBIDDEN: UpstreamResponse = { status: 403, body: { code: 'staff_role_required' } };

/**
 * Firm and client group deletions in the admin panel (V48), read only: staff start and cancel nothing. The BFF checks
 * the role (the holders of `admin.users.read`); identity-service checks again and records the read.
 */
export class AdminFirmErasuresService {
  constructor(private readonly identity: AdminFirmErasuresClient) {}

  list(who: AdminPrincipal, status: string | undefined) {
    return this.guard(who, () => this.identity.list(who.token, status));
  }

  get(who: AdminPrincipal, id: string) {
    return this.guard(who, () => this.identity.get(who.token, id));
  }

  private guard(who: AdminPrincipal, call: () => Promise<UpstreamResponse>) {
    return mayUse(who.roles, 'erasures') ? call() : Promise.resolve(FORBIDDEN);
  }
}
