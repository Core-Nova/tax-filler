import { ROLES, SERVICE_SETS } from './catalogue.generated.js';
import type { Decision, Permission, Resource, Subject } from './model.js';

/**
 * One access decision as the audit trail keeps it: event `audit.decision.v1` (contracts/events/audit.md). Same shape as
 * Kotlin `DecisionRecords` and Python `to_decision_record`, checked against contracts/permissions/decision-records.yaml.
 */
export interface DecisionRecord {
  readonly schemaVersion: 1;
  readonly decisionId: string;
  readonly time: string;
  readonly service: string;
  readonly subject: string;
  readonly actor: string | null;
  readonly relationship: string | null;
  readonly bundle: string | null;
  readonly permission: Permission;
  readonly resourceType: string;
  readonly resourceId: string | null;
  /** Whose data it is (`Resource.owner`); null for platform records. Added to schemaVersion 1 (minor, additive). */
  readonly owner: string | null;
  /** The firm the record belongs to (`Resource.firm`); null outside a firm. Added to schemaVersion 1 (AX11, additive). */
  readonly firmId: string | null;
  /** The client group the record belongs to (`Resource.client`, a UUID); null outside a client. Added to schemaVersion 1 (AF28, additive). */
  readonly clientId: string | null;
  readonly result: 'allow' | 'deny';
  readonly reason: string | null;
  readonly needsSecondApprover: boolean;
  readonly requestId: string | null;
  readonly traceId: string | null;
}

/** What was decided and where: the decision function's inputs and answer, plus the record id, time and request. */
export interface DecisionRecordInput {
  readonly subject: Subject;
  readonly permission: Permission;
  readonly resource: Resource;
  readonly decision: Decision;
  readonly decisionId: string;
  readonly time: Date;
  readonly service: string;
  readonly requestId?: string | undefined;
  readonly traceId?: string | undefined;
}

/** Which allows of an owner on their own data are kept; everything else always is. */
export interface DecisionSampling {
  readonly ownerReadRate: number;
  readonly ownerWriteRate: number;
}

/** Owners' reads are not kept, their writes all are (the default of every service). */
export const DEFAULT_SAMPLING: DecisionSampling = { ownerReadRate: 0, ownerWriteRate: 1 };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** The token `sub`; a service is named by its client id (what its token's `sub` is). */
function subjectId(subject: Subject): string {
  if (subject.kind === 'person') return subject.sub;
  const set = (SERVICE_SETS as Record<string, { clientId: string } | undefined>)[subject.name];
  return set?.clientId ?? subject.name;
}

/** Builds the record; a resource id that is not a UUID is dropped (it could be anything a caller typed). */
export function toDecisionRecord(input: DecisionRecordInput): DecisionRecord {
  const allow = input.decision.decision === 'allow' ? input.decision : undefined;
  const deny = input.decision.decision === 'deny' ? input.decision : undefined;
  return {
    schemaVersion: 1,
    decisionId: input.decisionId,
    time: input.time.toISOString(),
    service: input.service,
    subject: subjectId(input.subject),
    actor: input.subject.kind === 'person' ? (input.subject.actor ?? null) : null,
    relationship: allow?.relationship ?? null,
    bundle: allow?.bundle ?? null,
    permission: input.permission,
    resourceType: input.resource.type,
    resourceId: UUID_PATTERN.test(input.resource.id) ? input.resource.id : null,
    owner: input.resource.owner ?? null,
    firmId: input.resource.firm ?? null,
    clientId:
      input.resource.client !== undefined && UUID_PATTERN.test(input.resource.client)
        ? input.resource.client
        : null,
    result: allow ? 'allow' : 'deny',
    reason: deny?.reason ?? null,
    needsSecondApprover: allow?.needsSecondApprover ?? false,
    requestId: input.requestId ?? null,
    traceId: input.traceId ?? null,
  };
}

/** A read has a `read` segment after the resource (`case.read`, `audit.read.own`); the rest, reveal included, are writes. */
export function isReadPermission(permission: string): boolean {
  return permission.split('.').slice(1).includes('read');
}

/** True when the record is kept for a draw in [0, 1): always, unless it is an owner's allow, then draw < rate. */
export function keepsRecord(
  record: DecisionRecord,
  draw: number,
  sampling: DecisionSampling = DEFAULT_SAMPLING,
): boolean {
  if (record.result !== 'allow' || record.relationship !== 'owner') return true;
  const rate = isReadPermission(record.permission)
    ? sampling.ownerReadRate
    : sampling.ownerWriteRate;
  return draw < rate;
}

const FAIL_CLOSED_ALLOWS: readonly string[] = ['delegate', 'staff', 'member', 'custodian'];

/**
 * True when a record that cannot be written must refuse the request (503 `audit_unavailable`): staff, a delegate, a custodian (AC01), or a
 * firm member (AX05). A portal contact on their own client's data is like an owner: recorded, but does not refuse.
 */
export function failsClosed(subject: Subject, decision: Decision): boolean {
  if (decision.decision === 'allow') return FAIL_CLOSED_ALLOWS.includes(decision.relationship);
  if (subject.kind !== 'person') return false;
  const member =
    subject.ws !== undefined && (subject.wsRoles ?? []).some((role) => role !== 'contact');
  return (
    subject.actor !== undefined ||
    subject.roles.some((role) => ROLES[role].kind === 'staff') ||
    member
  );
}
