import {
  FIRM_ROLES,
  RELATIONSHIPS,
  type Condition,
  type Permission,
} from './catalogue.generated.js';
import type { DecisionContext, PersonSubject, RelationshipKind, Resource } from './model.js';
import type { DenyReason, FirmRoleName } from './catalogue.generated.js';

/** One relationship the subject has to the resource, with what its bundle holds. */
export interface Candidate {
  readonly kind: RelationshipKind;
  readonly bundle: string;
  readonly permissions: ReadonlySet<Permission>;
  readonly conditional: Readonly<Partial<Record<Permission, Condition>>>;
}

/** The `ws_roles` value of a client's portal contact. */
const CONTACT_ROLE = 'contact';

const FIRM_ROLE_NAMES = Object.keys(FIRM_ROLES) as FirmRoleName[];

function memberCandidates(
  subject: PersonSubject,
  resource: Resource,
  context: DecisionContext,
): Candidate[] {
  const held = subject.wsRoles ?? [];
  const roles = FIRM_ROLE_NAMES.filter((role) => held.includes(role));
  const assigned =
    resource.client === undefined ? undefined : context.restrictedClients?.get(resource.client);
  const hidden =
    assigned !== undefined &&
    !assigned.has(subject.sub) &&
    !roles.some((role) => FIRM_ROLES[role].permissions.includes('client.restricted.read'));
  if (hidden) return [];
  return roles.map((role) => ({
    kind: 'member',
    bundle: role,
    permissions: new Set(FIRM_ROLES[role].permissions),
    conditional: FIRM_ROLES[role].conditional,
  }));
}

function contactCandidate(
  subject: PersonSubject,
  resource: Resource,
  context: DecisionContext,
): Candidate | undefined {
  if (!(subject.wsRoles ?? []).includes(CONTACT_ROLE) || resource.client === undefined) {
    return undefined;
  }
  const rights = context.portalAccess?.get(subject.sub)?.get(resource.client);
  if (rights === undefined) return undefined;
  const permissions = RELATIONSHIPS.contact.permissions.filter((key) => rights.has(key));
  return { kind: 'contact', bundle: 'contact', permissions: new Set(permissions), conditional: {} };
}

/**
 * The relationships a person has to a firm record: only a person acting in person whose active firm is the
 * record's firm has any (member per firm role in catalogue order, contact narrowed to the client's portal rights).
 */
export function firmCandidates(
  subject: PersonSubject,
  resource: Resource,
  context: DecisionContext,
): Candidate[] {
  if (subject.actor !== undefined || subject.ws === undefined || subject.ws !== resource.firm) {
    return [];
  }
  const contact = contactCandidate(subject, resource, context);
  return [...memberCandidates(subject, resource, context), ...(contact ? [contact] : [])];
}

/** Only the partner role holds the permission among the firm roles. */
export function partnerOnly(permission: Permission): boolean {
  const holders = FIRM_ROLE_NAMES.filter((role) =>
    FIRM_ROLES[role].permissions.includes(permission),
  );
  return holders.length === 1 && holders[0] === 'partner';
}

/** A member or contact deactivated after their token was issued is refused at once. */
export function inactiveReason(
  subject: PersonSubject,
  context: DecisionContext,
  match: Candidate,
): DenyReason | undefined {
  const firm = match.kind === 'member' || match.kind === 'contact';
  return firm && context.inactiveMembers?.has(subject.sub) === true ? 'member_inactive' : undefined;
}
