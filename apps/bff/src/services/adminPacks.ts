import type {
  AdminPacksClient,
  PackDecision,
  PackStatusChange,
  PublishReleased,
  PublishUpload,
} from '../clients/adminPacks.js';
import type { UpstreamResponse } from '../upstream.js';
import { mayUse } from './adminAccess.js';
import type { AdminPrincipal } from './adminProxy.js';

/** The BFF's own role check refused: the same deny reason the services give. */
const FORBIDDEN: UpstreamResponse = { status: 403, body: { code: 'staff_role_required' } };

/**
 * The pack registry in the admin panel (CY07): forwards to tax-engine with the admin's own token after the BFF's role
 * check (ADMIN). tax-engine checks `admin.rulepacks.publish` again and keeps the four eyes: a publication or status
 * change takes effect only when a second, different admin approves it.
 */
export class AdminPacksService {
  constructor(private readonly packs: AdminPacksClient) {}

  registry(who: AdminPrincipal) {
    return this.guard(who, () => this.packs.registry(who.token));
  }
  publishReleased(who: AdminPrincipal, body: PublishReleased) {
    return this.guard(who, () => this.packs.publishReleased(who.token, body));
  }
  publishUpload(who: AdminPrincipal, body: PublishUpload) {
    return this.guard(who, () => this.packs.publishUpload(who.token, body));
  }
  requestStatus(who: AdminPrincipal, packId: string, body: PackStatusChange) {
    return this.guard(who, () => this.packs.requestStatus(who.token, packId, body));
  }
  decide(who: AdminPrincipal, changeId: string, decision: PackDecision) {
    return this.guard(who, () => this.packs.decide(who.token, changeId, decision));
  }

  private guard(who: AdminPrincipal, call: () => Promise<UpstreamResponse>) {
    return mayUse(who.roles, 'packs') ? call() : Promise.resolve(FORBIDDEN);
  }
}
