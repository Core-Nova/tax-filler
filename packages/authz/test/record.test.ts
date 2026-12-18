import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  DENY_REASONS,
  failsClosed,
  isPermission,
  keepsRecord,
  toDecisionRecord,
  type Decision,
  type DecisionSampling,
  type RelationshipKind,
  type Resource,
  type RoleName,
  type Subject,
} from '../src/index.js';

type Raw = Record<string, unknown>;

const CASE_KEYS = [
  'name',
  'subject',
  'permission',
  'resource',
  'decision',
  'decisionId',
  'requestId',
  'traceId',
  'service',
  'time',
  'sampling',
  'draw',
  'expect',
];

function toSubject(raw: Raw): Subject {
  if (raw.service !== undefined) return { kind: 'service', name: raw.service as string };
  return {
    kind: 'person',
    sub: raw.sub as string,
    actor: raw.actor as string | undefined,
    roles: (raw.roles as RoleName[] | undefined) ?? [],
    amr: [],
    ws: raw.ws as string | undefined,
    wsRoles: (raw.wsRoles as string[] | undefined) ?? [],
  };
}

function toResource(raw: Raw): Resource {
  return {
    type: raw.type as string,
    id: raw.id as string,
    owner: raw.owner as string | undefined,
    taxYear: raw.taxYear as number | undefined,
    locked: false,
    firm: raw.firm as string | undefined,
    client: raw.client as string | undefined,
  };
}

function toDecision(raw: Raw): Decision {
  if (raw.decision === 'deny') {
    const reason = raw.reason as keyof typeof DENY_REASONS;
    if (!Object.hasOwn(DENY_REASONS, reason)) throw new Error(`unknown reason ${reason}`);
    return { decision: 'deny', reason };
  }
  return {
    decision: 'allow',
    relationship: raw.relationship as RelationshipKind,
    bundle: raw.bundle as string,
    needsSecondApprover: (raw.needsSecondApprover as boolean | undefined) ?? false,
  };
}

const url = new URL('../../../contracts/permissions/decision-records.yaml', import.meta.url);
const root = parse(readFileSync(url, 'utf8')) as Raw;
const defaults = root.defaults as Raw;
const subjects = root.subjects as Record<string, Raw>;
const resources = root.resources as Record<string, Raw>;

describe('decision records (contracts/permissions/decision-records.yaml)', () => {
  it('has a known version', () => {
    expect(root.version).toBe(1);
  });

  for (const raw of root.cases as Raw[]) {
    it(raw.name as string, () => {
      const unknown = Object.keys(raw).filter((key) => !CASE_KEYS.includes(key));
      expect(unknown).toEqual([]);
      const permission = raw.permission as string;
      if (!isPermission(permission)) throw new Error(`unknown permission ${permission}`);
      const subjectRaw = subjects[raw.subject as string];
      const resourceRaw = resources[raw.resource as string];
      if (subjectRaw === undefined || resourceRaw === undefined) throw new Error('unknown ref');
      const subject = toSubject(subjectRaw);
      const decision = toDecision(raw.decision as Raw);
      const record = toDecisionRecord({
        subject,
        permission,
        resource: toResource(resourceRaw),
        decision,
        decisionId: raw.decisionId as string,
        time: new Date((raw.time ?? defaults.time) as string),
        service: (raw.service ?? defaults.service) as string,
        requestId: raw.requestId as string | undefined,
        traceId: raw.traceId as string | undefined,
      });
      const expected = raw.expect as Raw;
      expect(JSON.parse(JSON.stringify(record))).toEqual(expected.record);
      const sampling = (raw.sampling ?? defaults.sampling) as DecisionSampling;
      expect(keepsRecord(record, raw.draw as number, sampling)).toBe(expected.recorded);
      expect(failsClosed(subject, decision)).toBe(expected.failsClosed);
    });
  }
});

function allowOf(relationship: string): Decision {
  return {
    decision: 'allow',
    relationship,
    bundle: 'case.read',
    needsSecondApprover: false,
  } as Decision;
}

describe('failsClosed for a custodian (AC01)', () => {
  const subject = toSubject({ sub: 'taxpayer-1', ws: 'ws-1', wsRoles: ['preparer'] });

  it('refuses a custodian allow whose record is lost, as for a delegate', () => {
    expect(failsClosed(subject, allowOf('custodian'))).toBe(true);
    expect(failsClosed(subject, allowOf('delegate'))).toBe(true);
  });

  it("lets an owner's allow through", () => {
    expect(failsClosed(subject, allowOf('owner'))).toBe(false);
  });
});
