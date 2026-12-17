import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  DENY_REASONS,
  FIRM_ROLES,
  PERMISSIONS,
  ROLES,
  SERVICE_SETS,
  WORKFLOW_DENY_REASONS,
  decide,
  isPermission,
  type Decision,
  type Grant,
  type DecisionContext,
  type Permission,
  type RelationshipKind,
  type Resource,
  type RoleName,
  type Subject,
} from '../src/index.js';

type Raw = Record<string, unknown>;

interface Vector {
  readonly name: string;
  readonly subject: Subject;
  readonly permission: Permission;
  readonly resource: Resource;
  readonly context: DecisionContext;
  readonly expected: Decision;
}

const SUBJECT_KEYS = [
  'sub',
  'actor',
  'roles',
  'grant',
  'amr',
  'azp',
  'breakGlassTicket',
  'breakGlassSubject',
  'service',
  'ws',
  'wsRoles',
  'tier',
];
const RESOURCE_KEYS = [
  'type',
  'id',
  'owner',
  'taxYear',
  'locked',
  'firm',
  'client',
  'country',
  'workspace',
  'jurisdictionOpen',
];
const CASE_KEYS = ['name', 'subject', 'permission', 'resource', 'context', 'expect'];
const GRANT_KEYS = ['id', 'scopes', 'taxYears', 'expiresAt', 'countries'];
const SLOT_KEYS = ['used', 'limit', 'held'];

function checkKeys(raw: Raw, allowed: string[], what: string): void {
  const unknown = Object.keys(raw).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) throw new Error(`unknown key ${unknown.join(',')} in ${what}`);
}

function strings(raw: unknown): string[] {
  return (raw as string[] | undefined) ?? [];
}

function toGrant(raw: Raw | undefined): Grant | undefined {
  if (raw === undefined) return undefined;
  checkKeys(raw, GRANT_KEYS, 'grant');
  const expiresAt = raw.expiresAt as string | undefined;
  return {
    id: raw.id as string,
    scopes: strings(raw.scopes),
    taxYears: (raw.taxYears as number[] | undefined) ?? [],
    expiresAt: expiresAt === undefined ? null : new Date(expiresAt),
    countries: raw.countries === undefined ? undefined : strings(raw.countries),
  };
}

function toSubject(raw: Raw): Subject {
  checkKeys(raw, SUBJECT_KEYS, `subject ${JSON.stringify(raw)}`);
  if (raw.service !== undefined) return { kind: 'service', name: raw.service as string };
  const roles = strings(raw.roles);
  const unknown = roles.filter((role) => !Object.hasOwn(ROLES, role));
  if (unknown.length > 0) throw new Error(`unknown role ${unknown.join(',')}`);
  return {
    kind: 'person',
    sub: raw.sub as string,
    actor: raw.actor as string | undefined,
    roles: roles as RoleName[],
    grant: toGrant(raw.grant as Raw | undefined),
    amr: strings(raw.amr),
    azp: raw.azp as string | undefined,
    breakGlassTicket: raw.breakGlassTicket as string | undefined,
    breakGlassSubject: raw.breakGlassSubject as string | undefined,
    ws: raw.ws as string | undefined,
    wsRoles: strings(raw.wsRoles),
    tier: raw.tier as string | undefined,
  };
}

function toResource(raw: Raw): Resource {
  checkKeys(raw, RESOURCE_KEYS, `resource ${JSON.stringify(raw)}`);
  return {
    type: raw.type as string,
    id: raw.id as string,
    owner: raw.owner as string | undefined,
    taxYear: raw.taxYear as number | undefined,
    locked: (raw.locked as boolean | undefined) ?? false,
    firm: raw.firm as string | undefined,
    client: raw.client as string | undefined,
    country: raw.country as string | undefined,
    workspace: raw.workspace as string | undefined,
    jurisdictionOpen: (raw.jurisdictionOpen as boolean | undefined) ?? false,
  };
}

function toContext(raw: Raw): DecisionContext {
  checkKeys(
    raw,
    ['now', 'revokedGrants', 'inactiveMembers', 'restrictedClients', 'portalAccess', 'slots'],
    'context',
  );
  const now = new Date(raw.now as string);
  const slots = raw.slots as Raw | undefined;
  if (slots !== undefined) checkKeys(slots, SLOT_KEYS, 'slots');
  const restricted = (raw.restrictedClients as Record<string, string[]> | undefined) ?? {};
  const portal = (raw.portalAccess as Record<string, Record<string, string[]>> | undefined) ?? {};
  return {
    now: () => now,
    revokedGrantIds: new Set(strings(raw.revokedGrants)),
    slots:
      slots === undefined
        ? undefined
        : {
            used: slots.used as number,
            limit: slots.limit as number,
            held: (slots.held as boolean | undefined) ?? false,
          },
    inactiveMembers: new Set(strings(raw.inactiveMembers)),
    restrictedClients: new Map(
      Object.entries(restricted).map(([client, subs]) => [client, new Set(subs)]),
    ),
    portalAccess: new Map(
      Object.entries(portal).map(([sub, clients]) => [
        sub,
        new Map(
          Object.entries(clients).map(([client, rights]) => [
            client,
            new Set(rights.filter(isPermission)),
          ]),
        ),
      ]),
    ),
  };
}

function toExpected(raw: Raw): Decision {
  if (raw.decision === 'deny') {
    checkKeys(raw, ['decision', 'reason'], 'expect');
    const reason = raw.reason as keyof typeof DENY_REASONS;
    if (!Object.hasOwn(DENY_REASONS, reason)) throw new Error(`unknown reason ${reason}`);
    return { decision: 'deny', reason };
  }
  if (raw.decision !== 'allow') throw new Error(`unknown decision ${String(raw.decision)}`);
  checkKeys(raw, ['decision', 'relationship', 'bundle', 'needsSecondApprover'], 'expect');
  return {
    decision: 'allow',
    relationship: raw.relationship as RelationshipKind,
    bundle: raw.bundle as string,
    needsSecondApprover: (raw.needsSecondApprover as boolean | undefined) ?? false,
  };
}

function loadVectors(): Vector[] {
  const url = new URL('../../../contracts/permissions/vectors.yaml', import.meta.url);
  const root = parse(readFileSync(url, 'utf8')) as Raw;
  if (root.version !== 1) throw new Error(`unknown vectors version ${String(root.version)}`);
  checkKeys(root, ['version', 'context', 'subjects', 'resources', 'cases'], 'vectors');
  const defaults = root.context as Raw;
  const subjects = root.subjects as Record<string, Raw>;
  const resources = root.resources as Record<string, Raw>;
  return (root.cases as Raw[]).map((raw) => {
    checkKeys(raw, CASE_KEYS, `case ${String(raw.name)}`);
    const permission = raw.permission as string;
    if (!isPermission(permission)) throw new Error(`unknown permission ${permission}`);
    const subject = subjects[raw.subject as string];
    const resource = resources[raw.resource as string];
    if (subject === undefined || resource === undefined)
      throw new Error(`unknown ref in ${String(raw.name)}`);
    return {
      name: raw.name as string,
      subject: toSubject(subject),
      permission,
      resource: toResource(resource),
      context: toContext({ ...defaults, ...((raw.context as Raw | undefined) ?? {}) }),
      expected: toExpected(raw.expect as Raw),
    };
  });
}

const vectors = loadVectors();

describe('decision vectors', () => {
  it.each(vectors.map((v) => [v.name, v] as const))('%s', (_, vector) => {
    const actual = decide(vector.subject, vector.permission, vector.resource, vector.context);
    expect(actual).toEqual(vector.expected);
  });

  it('has unique names and enough cases', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(40);
    expect(new Set(vectors.map((v) => v.name)).size).toBe(vectors.length);
  });

  it('covers every deny reason and every relationship', () => {
    const reasons = new Set<string>();
    const relationships = new Set<string>();
    for (const { expected } of vectors) {
      if (expected.decision === 'deny') reasons.add(expected.reason);
      else relationships.add(expected.relationship);
    }
    const decidable = Object.keys(DENY_REASONS).filter(
      (reason) => !(WORKFLOW_DENY_REASONS as readonly string[]).includes(reason),
    );
    expect([...reasons].sort()).toEqual(decidable.sort());
    expect([...relationships].sort()).toEqual([
      'contact',
      'custodian',
      'delegate',
      'everyone',
      'member',
      'owner',
      'service',
      'staff',
      'workspace',
    ]);
  });

  it('tries every firm role as a member allow bundle', () => {
    const bundles = new Set(
      vectors.flatMap((v) =>
        v.expected.decision === 'allow' && v.expected.relationship === 'member'
          ? [v.expected.bundle]
          : [],
      ),
    );
    expect([...bundles].sort()).toEqual(Object.keys(FIRM_ROLES).sort());
  });

  it('tries every in-person permission with an actor', () => {
    const tried = new Set<string>();
    for (const v of vectors) {
      const actor = v.subject.kind === 'person' && v.subject.actor !== undefined;
      if (
        actor &&
        v.expected.decision === 'deny' &&
        v.expected.reason === 'owner_in_person_required'
      ) {
        tried.add(v.permission);
      }
    }
    const inPerson = Object.entries(PERMISSIONS)
      .filter(([, info]) => info.inPerson)
      .map(([key]) => key);
    expect(inPerson.filter((key) => !tried.has(key))).toEqual([]);
  });

  it('includes a second-approver allow, a locked case and every service set', () => {
    expect(
      vectors.some((v) => v.expected.decision === 'allow' && v.expected.needsSecondApprover),
    ).toBe(true);
    expect(
      vectors.some(
        (v) =>
          v.resource.locked &&
          v.expected.decision === 'deny' &&
          v.expected.reason === 'case_locked',
      ),
    ).toBe(true);
    const services = new Set(
      vectors.flatMap((v) => (v.subject.kind === 'service' ? [v.subject.name] : [])),
    );
    expect(Object.keys(SERVICE_SETS).filter((name) => !services.has(name))).toEqual([]);
  });
});
