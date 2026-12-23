import { describe, expect, it } from 'vitest';
import {
  assignmentBody,
  assignmentChoices,
  assignmentForm,
  assignmentProblem,
  contactBody,
  contactProblem,
  factBody,
  inEntity,
  inactiveMemberIds,
  rolesOf,
  toggledId,
  withRole,
  withoutRole,
} from '../src/features/firm/model/clientFile';
import {
  currencyOf,
  engagementBody,
  engagementProblem,
  formTotal,
  moneyLine,
  proposalBody,
  proposalProblem,
  proposalSummary,
  serviceBody,
  serviceProblem,
  sumMoney,
} from '../src/features/firm/model/engagements';
import { overviewSections } from '../src/features/firm/model/overview';
import {
  EXPIRY_CHOICES,
  byExpiry,
  daysUntil,
  expiryState,
  registerRow,
} from '../src/features/firm/model/registers';
import {
  absenceBody,
  absenceProblem,
  absenceRows,
  awayNow,
  canManageMembers,
  coverOptions,
  handoverOptions,
  inviteBody,
  inviteProblem,
  memberRows,
  teamProblemKey,
  upcomingAbsences,
} from '../src/features/firm/model/team';
import { me, record } from './firmFixtures';

const member = (id: string, data: Record<string, unknown>, key = 'active') =>
  record({
    id,
    data,
    status: { key, label: key, tone: 'info' },
    actions: key === 'active' ? [{ key: 'deactivate', kind: 'transition', to: 'inactive' }] : [],
  });

const left = (name: string) => `${name} (left)`;
const memberOf = (userId: string, key: string, deactivatedAt: string | null = null) =>
  ({ id: `m-${userId}`, data: { userId, deactivatedAt }, status: { key } }) as never;

describe('team model (AF03, AF05)', () => {
  it('only firm.members.manage shows the management actions', () => {
    expect(canManageMembers(me({ permissions: ['firm.read'] }))).toBe(false);
    expect(canManageMembers(me({ permissions: ['firm.members.manage'] }))).toBe(true);
    expect(canManageMembers(me({ permissions: undefined as never }))).toBe(false);
  });

  it('marks a member away until the end of the absence that covers today, with the cover', () => {
    const members = [member('m1', { displayName: 'Ana' }), member('m2', { displayName: 'Boris' })];
    const absences = absenceRows([
      record({
        id: 'a1',
        data: {
          membershipId: 'm1',
          startsOn: '2026-12-10',
          endsOn: '2026-12-20',
          coverMembershipId: 'm2',
        },
      }),
      record({
        id: 'a2',
        data: { membershipId: 'm2', startsOn: '2027-01-05', endsOn: '2027-01-09' },
      }),
    ]);
    const rows = memberRows(members, absences, '2026-12-12', (n) => `Colleague ${n}`);
    expect(rows[0]).toMatchObject({ name: 'Ana', awayUntil: '2026-12-20', coverId: 'm2' });
    expect(rows[1]?.awayUntil).toBeUndefined();
    expect(awayNow(absences, 'm2', '2027-01-06')?.id).toBe('a2');
    expect(upcomingAbsences(absences, '2026-12-25').map((a) => a.id)).toEqual(['a2']);
  });

  it('names a member without a name by number and offers only other active members for a handover', () => {
    const rows = memberRows(
      [
        member('m1', {}),
        member('m2', { name: 'Boris' }),
        member('m3', { name: 'Vera' }, 'inactive'),
      ],
      [],
      '2026-12-12',
      (n) => `Colleague ${n}`,
    );
    expect(rows[0]?.name).toBe('Colleague 1');
    expect(handoverOptions(rows, 'm1').map((r) => r.id)).toEqual(['m2']);
  });

  it('checks an invitation: an e-mail and at least one role, roles in catalogue order', () => {
    expect(inviteProblem('nobody', ['partner'])).toBe('email');
    expect(inviteProblem('a@example.bg', [])).toBe('roles');
    expect(inviteProblem('a@example.bg', ['assistant'])).toBeNull();
    expect(inviteBody(' a@example.bg ', ['assistant', 'partner'])).toEqual({
      email: 'a@example.bg',
      roles: ['partner', 'assistant'],
    });
  });

  it('checks an absence and leaves the cover out when none is chosen', () => {
    const form = { memberId: 'm1', startsOn: '2026-12-10', endsOn: '2026-12-12', coverId: '' };
    expect(absenceProblem(form)).toBeNull();
    expect(absenceProblem({ ...form, endsOn: '2026-12-01' })).toBe('dates');
    expect(absenceProblem({ ...form, startsOn: '10.12.2026' })).toBe('dates');
    expect(absenceProblem({ ...form, coverId: 'm1' })).toBe('cover');
    expect(absenceProblem({ ...form, memberId: '' })).toBe('member');
    expect(absenceBody(form)).toEqual({
      membershipId: 'm1',
      startsOn: '2026-12-10',
      endsOn: '2026-12-12',
    });
    expect(absenceBody({ ...form, coverId: 'm2' })).toMatchObject({ coverMembershipId: 'm2' });
  });

  it('offers as cover only active members with a role beyond read-only', () => {
    const rows = memberRows(
      [
        member('m1', { name: 'Ana', roles: ['partner'] }),
        member('m2', { name: 'Boris', roles: ['read-only'] }),
        member('m3', { name: 'Vera', roles: ['read-only', 'assistant'] }),
        member('m4', { name: 'Dora', roles: ['accountant'] }, 'inactive'),
        member('m5', { name: 'Ivo' }),
      ],
      [],
      '2026-12-12',
      (n) => `Colleague ${String(n)}`,
    );
    expect(coverOptions(rows).map((r) => r.id)).toEqual(['m1', 'm3']);
  });

  it('names the last partner and read-only cover refusals', () => {
    expect(teamProblemKey({ status: 409, code: 'last_partner' })).toBe('firm.team.lastPartner');
    expect(teamProblemKey({ status: 400, code: 'cover_read_only' })).toBe(
      'firm.team.absence.coverReadOnly',
    );
    expect(teamProblemKey({ status: 403 })).toBe('firm.guard.forbidden');
    expect(teamProblemKey({ status: 422 })).toBe('firm.team.invalid');
  });
});

describe('client file model (AF04, AF06, AF39)', () => {
  it('adds a role once and removes one by position', () => {
    const roles = withRole([], 'owner', 'e1');
    expect(withRole(roles, 'owner', 'e1')).toHaveLength(1);
    expect(withRole(roles, 'billing', undefined)).toEqual([
      { role: 'owner', entityId: 'e1' },
      { role: 'billing' },
    ]);
    expect(withoutRole(roles, 0)).toEqual([]);
    expect(rolesOf(record({ data: { roles: [{ role: 'director' }, { nope: 1 }] } }))).toEqual([
      { role: 'director' },
    ]);
  });

  it('filters by company: a contact by a role for it, group-wide records stay', () => {
    const contact = record({ data: { roles: [{ role: 'owner', entityId: 'e1' }] } });
    const fact = record({ data: { text: 'x', entityId: 'e2' } });
    const groupFact = record({ data: { text: 'y' } });
    expect(inEntity(contact, 'e1')).toBe(true);
    expect(inEntity(contact, 'e2')).toBe(false);
    expect(inEntity(fact, 'e2')).toBe(true);
    expect(inEntity(fact, 'e1')).toBe(false);
    expect(inEntity(groupFact, 'e1')).toBe(true);
    expect(inEntity(fact, undefined)).toBe(true);
  });

  it('applies the entity filter to the overview lists but never to the companies', () => {
    const e1 = record({ id: 'e1' });
    const e2 = record({ id: 'e2' });
    const j1 = record({ data: { entityId: 'e1' } });
    const j2 = record({ data: { entityId: 'e2' } });
    const screen = {
      sections: [
        { key: 'entities', items: [e1, e2] },
        { key: 'jobs', items: [j1, j2] },
      ],
    } as never;
    const sections = overviewSections(screen, 'e1');
    expect(sections.find((s) => s.key === 'entities')?.items).toHaveLength(2);
    expect(sections.find((s) => s.key === 'jobs')?.items).toEqual([j1]);
  });

  it('offers active members and the leavers already on the assignment (AF04)', () => {
    const people = [
      { id: 'u1', name: 'Ana' },
      { id: 'u2', name: 'Boris' },
      { id: 'u3', name: 'Vera' },
    ];
    const saved = { leadId: 'u1', backupId: '', teamIds: ['u3'], restricted: false };
    expect(assignmentChoices(people, new Set(['u3']), saved, left)).toEqual([
      { value: 'u1', label: 'Ana' },
      { value: 'u2', label: 'Boris' },
      { value: 'u3', label: 'Vera (left)' },
    ]);
    const empty = { leadId: '', backupId: '', teamIds: [], restricted: false };
    expect(assignmentChoices(people, new Set(['u3']), empty, left).map((c) => c.value)).toEqual([
      'u1',
      'u2',
    ]);
    expect([
      ...inactiveMemberIds([
        memberOf('u1', 'active'),
        memberOf('u2', 'inactive'),
        memberOf('u3', 'active', '2026-12-01T00:00:00Z'),
      ]),
    ]).toEqual(['u2', 'u3']);
  });

  it('checks an assignment and keeps lead and backup out of the team', () => {
    const form = { leadId: 'u1', backupId: 'u2', teamIds: ['u1', 'u2', 'u3'], restricted: true };
    expect(assignmentProblem({ ...form, leadId: '' })).toBe('lead');
    expect(assignmentProblem({ ...form, backupId: 'u1' })).toBe('backup');
    expect(assignmentProblem(form)).toBeNull();
    expect(assignmentBody('c1', form)).toEqual({
      clientId: 'c1',
      leadId: 'u1',
      backupId: 'u2',
      teamIds: ['u3'],
      restricted: true,
    });
    expect(assignmentBody('c1', { ...form, backupId: '' })).not.toHaveProperty('backupId');
    expect(assignmentForm(undefined)).toEqual({
      leadId: '',
      backupId: '',
      teamIds: [],
      restricted: false,
    });
    expect(toggledId(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggledId(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('builds a fact and a contact with one role', () => {
    expect(factBody('c1', ' Pays late ', 'e1')).toEqual({
      clientId: 'c1',
      text: 'Pays late',
      entityId: 'e1',
    });
    expect(factBody('c1', 'x', undefined)).not.toHaveProperty('entityId');
    const form = { name: ' Ivan ', email: '', phone: '', role: 'billing', entityId: '' };
    expect(contactProblem({ ...form, name: ' ' })).toBe('name');
    expect(contactProblem({ ...form, email: 'bad' })).toBe('email');
    expect(contactBody('c1', form, 'bg')).toEqual({
      clientId: 'c1',
      name: 'Ivan',
      language: 'bg',
      roles: [{ role: 'billing' }],
    });
  });
});

const line = (from: string, amount: string) => ({
  serviceKey: 'vat_monthly',
  entityId: '',
  from,
  amount,
});

describe('engagements model (AF07, AF32)', () => {
  it('follows the tax year for the currency: BGN up to 2025, EUR from 2026', () => {
    expect(currencyOf('2025-12-31')).toBe('BGN');
    expect(currencyOf('2026-01-01')).toBe('EUR');
    expect(currencyOf('soon')).toBeUndefined();
  });

  it('sums decimal money exactly and only within one currency', () => {
    expect(
      sumMoney([
        { amount: '0.10', currency: 'EUR' },
        { amount: '0.20', currency: 'EUR' },
      ]),
    ).toEqual({ amount: '0.30', currency: 'EUR' });
    expect(
      sumMoney([
        { amount: '1', currency: 'EUR' },
        { amount: '1', currency: 'BGN' },
      ]),
    ).toBeUndefined();
    expect(sumMoney([])).toBeUndefined();
    expect(moneyLine({ amount: '5.00', currency: 'EUR' })).toBe('5.00 EUR');
  });

  it('checks a catalogue entry and an engagement, with the fee in the period currency', () => {
    const service = {
      key: 'vat_monthly',
      name: 'VAT',
      recurrence: 'monthly',
      amount: '40',
      currency: 'EUR' as const,
    };
    expect(serviceProblem({ ...service, key: 'VAT' })).toBe('key');
    expect(serviceProblem({ ...service, amount: '4,5' })).toBe('amount');
    expect(serviceBody({ ...service, amount: '' })).not.toHaveProperty('defaultFee');
    const eng = {
      entityId: 'e1',
      serviceKey: 'vat_monthly',
      from: '2026-01-01',
      to: '',
      amount: '120.50',
      feeUnit: 'per_period',
    };
    expect(engagementProblem(eng)).toBeNull();
    expect(engagementProblem({ ...eng, to: '2025-01-01' })).toBe('to');
    expect(engagementProblem({ ...eng, entityId: '' })).toBe('entity');
    expect(engagementBody(eng).fee).toEqual({ amount: '120.50', currency: 'EUR' });
    expect(engagementBody({ ...eng, from: '2025-06-01' }).fee.currency).toBe('BGN');
  });

  it('builds a proposal with lines and its total only when the currencies agree', () => {
    const form = {
      title: 'Offer',
      validUntil: '',
      lines: [line('2026-01-01', '10.10'), line('2026-02-01', '5')],
    };
    expect(proposalProblem(form)).toBeNull();
    expect(proposalProblem({ ...form, lines: [] })).toBe('lines');
    expect(proposalProblem({ ...form, lines: [line('2026-01-01', 'x')] })).toBe('line');
    expect(formTotal(form)).toEqual({ amount: '15.10', currency: 'EUR' });
    expect(
      formTotal({ ...form, lines: [line('2025-01-01', '1'), line('2026-01-01', '1')] }),
    ).toBeUndefined();
    expect(proposalBody('c1', form).lines[0]).toMatchObject({
      fee: { amount: '10.10', currency: 'EUR' },
    });
  });

  it('summarises a proposal: server total, lock, and send only when the server offers it', () => {
    const signed = record({
      status: { key: 'signed', label: 'Signed', tone: 'success' },
      lock: { reason: 'proposal_signed' } as never,
      data: { title: 'Offer', total: { amount: '20.00', currency: 'EUR' }, lines: [{}, {}] },
    });
    expect(proposalSummary(signed)).toMatchObject({
      title: 'Offer',
      total: '20.00 EUR',
      lines: 2,
      signed: true,
      canSend: false,
    });
    const draft = record({ actions: [{ key: 'send', kind: 'command', to: 'sent' }] });
    expect(proposalSummary(draft).canSend).toBe(true);
  });
});

describe('registers model (AF33)', () => {
  it('counts days to expiry and names the state', () => {
    expect(daysUntil('2026-12-20', '2026-12-12')).toBe(8);
    expect(daysUntil('2026-12-01', '2026-12-12')).toBe(-11);
    expect(daysUntil(undefined, '2026-12-12')).toBeUndefined();
    expect(expiryState(-1)).toBe('expired');
    expect(expiryState(30)).toBe('soon');
    expect(expiryState(31)).toBe('ok');
    expect(expiryState(undefined)).toBe('none');
    expect(EXPIRY_CHOICES).toContain(30);
  });

  it('sorts by soonest expiry with undated rows last', () => {
    const rows = [
      registerRow(
        record({ data: { provider: 'B', expiresOn: '2027-01-01' } }),
        'kep',
        '2026-12-12',
      ),
      registerRow(record({ data: { provider: 'N' } }), 'kep', '2026-12-12'),
      registerRow(
        record({ data: { provider: 'A', expiresOn: '2026-12-15' } }),
        'kep',
        '2026-12-12',
      ),
    ];
    expect(byExpiry(rows).map((r) => r.detail)).toEqual(['A', 'B', 'N']);
  });
});
