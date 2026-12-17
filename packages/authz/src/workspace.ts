import { PERMISSIONS, RELATIONSHIPS, type Bundle, type Condition } from './catalogue.generated.js';
import type { DenyReason, Permission } from './catalogue.generated.js';
import type { Candidate } from './firm.js';
import {
  ACCOUNTANT_TIER,
  type DecisionContext,
  type PersonSubject,
  type RelationshipKind,
  type Resource,
  type Subject,
} from './model.js';

/** Permissions refused on a closed jurisdiction for every relationship but staff (admins read draft packs). */
export const JURISDICTION_PERMISSIONS: readonly Permission[] = [
  'case.create',
  'jurisdiction.pack.read',
];

function candidate(kind: RelationshipKind, bundle: Bundle): Candidate {
  return {
    kind,
    bundle: kind,
    permissions: new Set(bundle.permissions),
    conditional: bundle.conditional,
  };
}

function isAccountantTier(subject: PersonSubject): boolean {
  return subject.tier === ACCOUNTANT_TIER;
}

/** The custodian of a managed taxpayer: an exchanged token without a grant, `sub` = the record's taxpayer. */
export function custodianCandidate(
  subject: PersonSubject,
  resource: Resource,
): Candidate | undefined {
  const ownsRecord = resource.owner !== undefined && subject.sub === resource.owner;
  const exchanged = subject.actor !== undefined && subject.grant === undefined;
  if (!exchanged || subject.ws === undefined || !ownsRecord || resource.workspace === undefined) {
    return undefined;
  }
  return candidate('custodian', RELATIONSHIPS.custodian);
}

/** A person in person in their own workspace (`ws` without `ws_roles`, never a firm). */
export function workspaceCandidate(
  subject: PersonSubject,
  resource: Resource,
): Candidate | undefined {
  const own =
    subject.ws !== undefined &&
    (subject.wsRoles ?? []).length === 0 &&
    subject.ws === resource.workspace;
  return subject.actor === undefined && own
    ? candidate('workspace', RELATIONSHIPS.workspace)
    : undefined;
}

/** Resource types that are platform reference data, the only records the everyone relationship applies to. */
export const EVERYONE_TYPES: readonly string[] = ['jurisdiction_pack'];

/**
 * Anyone, only on a reference-data record (a jurisdiction pack: no owner, firm or workspace). Never on a case,
 * document or account record, even one whose owner is missing (that stays not_found).
 */
export function everyoneCandidate(resource: Resource): Candidate | undefined {
  const unowned =
    resource.owner === undefined && resource.firm === undefined && resource.workspace === undefined;
  const platform = unowned && EVERYONE_TYPES.includes(resource.type);
  return platform ? candidate('everyone', RELATIONSHIPS.everyone) : undefined;
}

/** A personal account asking for a workspace permission needs the accountant tier first. */
export function tierRequired(subject: Subject, permission: Permission): boolean {
  return (
    subject.kind === 'person' &&
    PERMISSIONS[permission].audience === 'workspace' &&
    !isAccountantTier(subject)
  );
}

/** A custodian token naming another workspace than the one in custody of the taxpayer. */
export function mismatchReason(
  subject: PersonSubject,
  resource: Resource,
  match: Candidate,
): DenyReason | undefined {
  return match.kind === 'custodian' && subject.ws !== resource.workspace
    ? 'workspace_mismatch'
    : undefined;
}

/** case.create and pack reads need an open jurisdiction, except for staff. */
export function jurisdictionReason(
  permission: Permission,
  resource: Resource,
  match: Candidate,
): DenyReason | undefined {
  const checked = JURISDICTION_PERMISSIONS.includes(permission) && match.kind !== 'staff';
  return checked && resource.jurisdictionOpen !== true ? 'jurisdiction_not_open' : undefined;
}

/** The reason of the conditions tierAccountant and slotAvailable, or undefined when they hold. */
export function workspaceConditionReason(
  condition: Condition | undefined,
  subject: PersonSubject,
  context: DecisionContext,
): DenyReason | undefined {
  if (condition === 'tierAccountant') {
    return isAccountantTier(subject) ? undefined : 'tier_required';
  }
  if (condition === 'slotAvailable') {
    const slots = context.slots;
    const available = slots !== undefined && (slots.held === true || slots.used < slots.limit);
    return available ? undefined : 'slot_limit_reached';
  }
  return undefined;
}
