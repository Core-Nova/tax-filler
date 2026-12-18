import type { AdminAuditClient, StaffActionQuery } from '../clients/adminAudit.js';
import type { AdminTemplatesClient } from '../clients/adminTemplates.js';
import type { UpstreamResponse } from '../upstream.js';
import { mayUse } from './adminAccess.js';
import type { AdminPrincipal } from './adminProxy.js';

/** The BFF's own role check refused: the same deny reason the services give. */
const FORBIDDEN: UpstreamResponse = { status: 403, body: { code: 'staff_role_required' } };

/**
 * The e-mail templates in the admin panel (X18): forwards to notification-service with the admin's own token after the
 * BFF's role check (ADMIN). The service checks `admin.templates.*` again, answers 404 while the flag
 * `admin.email_templates` is off, and sends a test mail only to the token's own verified address.
 */
export class AdminTemplatesService {
  constructor(private readonly templates: AdminTemplatesClient) {}

  list(who: AdminPrincipal) {
    return this.guard(who, () => this.templates.list(who.token));
  }
  preview(who: AdminPrincipal, name: string, locale: string) {
    return this.guard(who, () => this.templates.preview(who.token, name, locale));
  }
  testSend(who: AdminPrincipal, name: string, locale: string) {
    return this.guard(who, () => this.templates.testSend(who.token, name, locale));
  }

  private guard(who: AdminPrincipal, call: () => Promise<UpstreamResponse>) {
    return mayUse(who.roles, 'templates') ? call() : Promise.resolve(FORBIDDEN);
  }
}

/** What staff did (X18): audit-service's list for ADMIN, checked here and again upstream (`audit.read.all`). */
export class AdminAuditService {
  constructor(private readonly audit: AdminAuditClient) {}

  staffActions(who: AdminPrincipal, query: StaffActionQuery) {
    return mayUse(who.roles, 'audit')
      ? this.audit.staffActions(who.token, query)
      : Promise.resolve(FORBIDDEN);
  }
}
