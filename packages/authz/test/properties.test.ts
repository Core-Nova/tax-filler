import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  ROLES,
  decide,
  permissionForScope,
  type Decision,
  type DecisionContext,
  type Grant,
  type PersonSubject,
  type Permission,
  type Resource,
  type RoleName,
  WRITE_PERMISSIONS,
} from '../src/index.js';

const BASE = Date.parse('2026-03-01T12:00:00Z');
const DAY = 86_400_000;
const PEOPLE = ['p-1', 'p-2'];
const GRANT_IDS = ['g-1', 'g-2', 'g-3'];
const YEARS = [2023, 2024, 2025, 2026];
const SCOPES = [
  'case:read',
  'case:write',
  'documents:read',
  'documents:write',
  'filing:prepare',
  'flags:read',
];
const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];
const IN_PERSON = ALL_PERMISSIONS.filter((p) => PERMISSIONS[p].inPerson);
const ALL_ROLES = Object.keys(ROLES) as RoleName[];
const RUNS = 3000;

/** Seeded generator (mulberry32) so a failure repeats. */
class Rng {
  constructor(private state: number) {}

  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)] as T;
  }

  subset<T>(items: readonly T[]): T[] {
    return items.filter(() => this.chance(0.5));
  }

  day(): Date {
    return new Date(BASE + (Math.floor(this.next() * 181) - 90) * DAY);
  }
}

function genGrant(rng: Rng): Grant {
  return {
    id: rng.pick(GRANT_IDS),
    scopes: rng.subset(SCOPES),
    taxYears: rng.subset(YEARS),
    expiresAt: rng.chance(0.2) ? null : rng.day(),
  };
}

function genPerson(rng: Rng): PersonSubject {
  return {
    kind: 'person',
    sub: rng.pick(PEOPLE),
    actor: rng.chance(0.5) ? 'a-1' : undefined,
    roles: rng.subset(ALL_ROLES),
    grant: rng.chance(0.3) ? genGrant(rng) : undefined,
    amr: rng.subset(['pwd', 'otp', 'mfa']),
    breakGlassTicket: rng.chance(0.5) ? 't-1' : undefined,
  };
}

function genDelegated(rng: Rng): PersonSubject {
  return { ...genPerson(rng), actor: 'a-1', grant: genGrant(rng) };
}

function genResource(rng: Rng, locked?: boolean): Resource {
  return {
    type: 'case',
    id: rng.pick([...GRANT_IDS, 'case-1']),
    owner: rng.chance(0.2) ? undefined : rng.pick(PEOPLE),
    taxYear: rng.chance(0.2) ? undefined : rng.pick(YEARS),
    locked: locked ?? rng.chance(0.5),
  };
}

function genContext(rng: Rng): DecisionContext {
  const now = rng.day();
  return { now: () => now, revokedGrantIds: new Set(rng.subset(GRANT_IDS)) };
}

function isAllow(decision: Decision): boolean {
  return decision.decision === 'allow';
}

describe('decision properties (seeded)', () => {
  it('an actor never gets an in-person permission', () => {
    const rng = new Rng(20261127);
    for (let i = 0; i < RUNS; i++) {
      const decision = decide(
        genDelegated(rng),
        rng.pick(IN_PERSON),
        genResource(rng),
        genContext(rng),
      );
      expect(isAllow(decision)).toBe(false);
    }
  });

  it('no relationship never yields allow', () => {
    const rng = new Rng(20261128);
    for (let i = 0; i < RUNS; i++) {
      const person = { ...genPerson(rng), actor: undefined, roles: ['TAX_USER' as const] };
      const resource = { ...genResource(rng), owner: 'someone-else' };
      expect(isAllow(decide(person, rng.pick(ALL_PERMISSIONS), resource, genContext(rng)))).toBe(
        false,
      );
      const service = { kind: 'service' as const, name: 'billing-service' };
      expect(isAllow(decide(service, rng.pick(ALL_PERMISSIONS), resource, genContext(rng)))).toBe(
        false,
      );
    }
  });

  it('a revoked or expired grant always denies', () => {
    const rng = new Rng(20261129);
    for (let i = 0; i < RUNS; i++) {
      const subject = genDelegated(rng);
      const context = genContext(rng);
      const grant = subject.grant as Grant;
      const ended =
        grant.expiresAt !== null && context.now().getTime() >= grant.expiresAt.getTime();
      if (!ended && !context.revokedGrantIds.has(grant.id)) continue;
      expect(isAllow(decide(subject, rng.pick(ALL_PERMISSIONS), genResource(rng), context))).toBe(
        false,
      );
    }
  });

  it('allow on a delegate implies the grant covers the permission and the year', () => {
    const rng = new Rng(20261130);
    for (let i = 0; i < RUNS; i++) {
      const subject = genDelegated(rng);
      const grant = subject.grant as Grant;
      const permission = rng.pick(ALL_PERMISSIONS);
      const resource = genResource(rng);
      const decision = decide(subject, permission, resource, genContext(rng));
      if (decision.decision !== 'allow') continue;
      expect(decision.relationship).toBe('delegate');
      const mapped = grant.scopes.map(permissionForScope);
      const ownGrantRevoke =
        (permission === 'grant.revoke' || permission === 'grant.use') && resource.id === grant.id;
      expect(mapped.includes(permission) || ownGrantRevoke).toBe(true);
      expect(resource.taxYear === undefined || grant.taxYears.includes(resource.taxYear)).toBe(
        true,
      );
    }
  });

  it('staff without a second factor never gets a staff permission', () => {
    const rng = new Rng(20261131);
    for (let i = 0; i < RUNS; i++) {
      const subject = {
        ...genPerson(rng),
        actor: undefined,
        roles: [rng.pick(ALL_ROLES)],
        amr: ['pwd'],
      };
      const permission = rng.pick(ALL_PERMISSIONS);
      if (PERMISSIONS[permission].audience !== 'staff') continue;
      expect(isAllow(decide(subject, permission, genResource(rng), genContext(rng)))).toBe(false);
    }
  });

  it('nothing writes a locked case', () => {
    const rng = new Rng(20261132);
    for (let i = 0; i < RUNS; i++) {
      const subject = rng.chance(0.2)
        ? { kind: 'service' as const, name: 'filing-service' }
        : genPerson(rng);
      const decision = decide(
        subject,
        rng.pick(WRITE_PERMISSIONS),
        genResource(rng, true),
        genContext(rng),
      );
      expect(isAllow(decision)).toBe(false);
    }
  });
});
