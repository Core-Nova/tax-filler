import {
  DELEGATE_SCOPES,
  PERMISSIONS,
  RELATIONSHIPS,
  ROLES,
  SERVICE_SETS,
  STAFF_CLIENTS,
  type DenyReason,
  type Permission,
  type RoleName,
} from './catalogue.generated.js';
import type {
  Decision,
  DecisionContext,
  Grant,
  PersonSubject,
  Resource,
  Subject,
} from './model.js';
import { firmCandidates, inactiveReason, partnerOnly, type Candidate } from './firm.js';

/** Permissions that change a case; refused once the case is locked (being filed or filed; PV11). */
export const WRITE_PERMISSIONS: readonly Permission[] = [
  'case.write',
  'document.upload',
  'filing.prepare',
];

/** `amr` values that prove a second factor (RFC 8176). */
const SECOND_FACTOR_METHODS: readonly string[] = ['otp', 'mfa'];

function deny(reason: DenyReason): Decision {
  return { decision: 'deny', reason };
}

function covers(candidate: Candidate, permission: Permission): boolean {
  return candidate.permissions.has(permission) || Object.hasOwn(candidate.conditional, permission);
}

function serviceCandidate(name: string): Candidate | undefined {
  if (!Object.hasOwn(SERVICE_SETS, name)) return undefined;
  const set = SERVICE_SETS[name as keyof typeof SERVICE_SETS];
  return { kind: 'service', bundle: name, permissions: new Set(set.permissions), conditional: {} };
}

function ownerCandidate(): Candidate {
  const owner = RELATIONSHIPS.owner;
  return {
    kind: 'owner',
    bundle: 'owner',
    permissions: new Set(owner.permissions),
    conditional: owner.conditional,
  };
}

function delegateCandidate(grant: Grant): Candidate {
  const delegate = RELATIONSHIPS.delegate;
  const permissions = new Set<Permission>(delegate.permissions);
  for (const scope of grant.scopes) {
    if (Object.hasOwn(DELEGATE_SCOPES, scope))
      permissions.add(DELEGATE_SCOPES[scope] as Permission);
  }
  return { kind: 'delegate', bundle: 'delegate', permissions, conditional: delegate.conditional };
}

function staffCandidates(subject: PersonSubject): Candidate[] {
  const candidates: Candidate[] = [];
  for (const role of Object.keys(ROLES) as RoleName[]) {
    const bundle = ROLES[role];
    if (bundle.kind !== 'staff' || !subject.roles.includes(role)) continue;
    candidates.push({
      kind: 'staff',
      bundle: role,
      permissions: new Set(bundle.permissions),
      conditional: bundle.conditional,
    });
  }
  return candidates;
}

function personCandidates(subject: PersonSubject, resource: Resource): Candidate[] {
  const ownsRecord = resource.owner !== undefined && subject.sub === resource.owner;
  if (subject.actor !== undefined) {
    if (!ownsRecord || subject.grant === undefined) return [];
    return [delegateCandidate(subject.grant)];
  }
  return [...(ownsRecord ? [ownerCandidate()] : []), ...staffCandidates(subject)];
}

function relationshipsOf(
  subject: Subject,
  resource: Resource,
  context: DecisionContext,
): Candidate[] {
  if (subject.kind === 'service') {
    const candidate = serviceCandidate(subject.name);
    return candidate === undefined ? [] : [candidate];
  }
  if (resource.firm !== undefined) return firmCandidates(subject, resource, context);
  return personCandidates(subject, resource);
}

function noRelationshipReason(subject: Subject, permission: Permission): DenyReason {
  return subject.kind === 'person' && PERMISSIONS[permission].audience === 'staff'
    ? 'staff_role_required'
    : 'not_found';
}

function missingPermissionReason(
  subject: Subject,
  permission: Permission,
  first: Candidate,
): DenyReason {
  if (subject.kind !== 'person') return 'permission_missing';
  const notInPerson = subject.actor !== undefined || first.kind === 'staff';
  if (PERMISSIONS[permission].inPerson && notInPerson) return 'owner_in_person_required';
  if (PERMISSIONS[permission].audience === 'staff') return 'staff_role_required';
  if (first.kind === 'member' && partnerOnly(permission)) return 'partner_only';
  return 'permission_missing';
}

function grantReason(
  subject: PersonSubject,
  resource: Resource,
  context: DecisionContext,
  match: Candidate,
): DenyReason | undefined {
  const grant = subject.grant;
  if (match.kind !== 'delegate' || grant === undefined) return undefined;
  const ended = grant.expiresAt !== null && context.now().getTime() >= grant.expiresAt.getTime();
  if (ended || context.revokedGrantIds.has(grant.id)) return 'grant_expired';
  if (resource.taxYear !== undefined && !grant.taxYears.includes(resource.taxYear)) {
    return 'grant_year_mismatch';
  }
  return undefined;
}

function secondFactorReason(subject: PersonSubject, match: Candidate): DenyReason | undefined {
  const hasFactor = subject.amr.some((method) => SECOND_FACTOR_METHODS.includes(method));
  const needed = match.kind === 'staff' || match.kind === 'member';
  return needed && !hasFactor ? 'second_factor_required' : undefined;
}

/** Staff permissions only through a staff client (the admin panel): `azp` must be one of STAFF_CLIENTS. */
function staffClientReason(subject: PersonSubject, match: Candidate): DenyReason | undefined {
  const viaStaffClient = subject.azp !== undefined && STAFF_CLIENTS.includes(subject.azp);
  return match.kind === 'staff' && !viaStaffClient ? 'staff_client_required' : undefined;
}

/** A break-glass session counts only with its ticket and only on records of the user it was opened for. */
function breakGlassReason(subject: PersonSubject, resource: Resource): DenyReason | undefined {
  const ticket = subject.breakGlassTicket?.trim() ?? '';
  const user = subject.breakGlassSubject?.trim() ?? '';
  const open = ticket !== '' && user !== '';
  return open && resource.owner === subject.breakGlassSubject ? undefined : 'break_glass_required';
}

function conditionalReason(
  subject: PersonSubject,
  permission: Permission,
  resource: Resource,
  match: Candidate,
): DenyReason | undefined {
  const condition = match.conditional[permission];
  if (condition === 'breakGlass') {
    return breakGlassReason(subject, resource);
  }
  if (condition === 'ownGrant') {
    return resource.id === subject.grant?.id ? undefined : 'permission_missing';
  }
  return undefined;
}

function conditionReason(
  subject: Subject,
  permission: Permission,
  resource: Resource,
  context: DecisionContext,
  match: Candidate,
): DenyReason | undefined {
  if (subject.kind === 'person') {
    const personReason =
      grantReason(subject, resource, context, match) ??
      inactiveReason(subject, context, match) ??
      secondFactorReason(subject, match) ??
      staffClientReason(subject, match) ??
      conditionalReason(subject, permission, resource, match);
    if (personReason !== undefined) return personReason;
  }
  return WRITE_PERMISSIONS.includes(permission) && resource.locked ? 'case_locked' : undefined;
}

/**
 * The permission decision, mirroring the Kotlin `CataloguePolicyDecider`. Pure: no I/O, time from the context.
 * Order: relationships (service, owner, delegate, staff roles; on a firm record member and contact; the first
 * whose bundle holds the permission wins), then the reason when none does, then the conditions of the winner, then allow.
 */
export function decide(
  subject: Subject,
  permission: Permission,
  resource: Resource,
  context: DecisionContext,
): Decision {
  const candidates = relationshipsOf(subject, resource, context);
  const first = candidates[0];
  if (first === undefined) return deny(noRelationshipReason(subject, permission));
  const match = candidates.find((candidate) => covers(candidate, permission));
  if (match === undefined) return deny(missingPermissionReason(subject, permission, first));
  const refused = conditionReason(subject, permission, resource, context, match);
  if (refused !== undefined) return deny(refused);
  return {
    decision: 'allow',
    relationship: match.kind,
    bundle: match.bundle,
    needsSecondApprover: match.conditional[permission] === 'secondApprover',
  };
}
