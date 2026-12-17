import { describe, expect, it } from 'vitest';
import { confirmInPerson } from '../src/features/approval/api/decide';
import { approvalMode, noteProblem } from '../src/features/approval/model/approval';
import {
  type ClientEntry,
  type Grant,
  SCOPES,
  actingRef,
  activeGrants,
  addMonths,
  codeFromParam,
  countryChoices,
  daysLeft,
  emptyInviteForm,
  inviteErrors,
  openInvitations,
  scopeKey,
  toInvitationBody,
  toggle,
  workQueue,
  yearChoices,
} from '../src/features/delegation/model/delegation';
import { formatLastDay, joinYears } from '../src/features/delegation/model/format';
import { delegationMessages } from '../src/i18n/delegationMessages';
import { messages } from '../src/i18n/messages';
import { reviewOf } from './finishFixtures';

const TODAY = '2026-12-10';

/** A registry row of [country]'s [taxYear] pack. */
const pack = (country: string, taxYear: number, status: 'open' | 'closed') => ({
  country,
  taxYear,
  packVersion: '1',
  status,
  currency: 'EUR',
  languages: ['bg'],
});

describe('invite form', () => {
  it('starts read-only for the working year, three months ahead', () => {
    expect(emptyInviteForm(TODAY, 2026)).toEqual({
      email: '',
      scopes: ['case:read', 'documents:read'],
      years: [2026],
      countries: ['BG'],
      lastDay: '2027-03-10',
    });
    expect(emptyInviteForm(TODAY, 2026, 'XT').countries).toEqual(['XT']);
  });

  it('toggles a choice and keeps the order of the list', () => {
    expect(toggle(['case:read'], 'documents:write', SCOPES)).toEqual([
      'case:read',
      'documents:write',
    ]);
    expect(toggle(['documents:write', 'case:read'], 'case:read', SCOPES)).toEqual([
      'documents:write',
    ]);
    expect(yearChoices(2026)).toEqual([2024, 2025, 2026]);
  });

  it('counts months to the end of a shorter month', () => {
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-12-10', 15)).toBe('2028-03-10');
  });

  it('names every problem with a message key', () => {
    const ok = { ...emptyInviteForm(TODAY, 2026), email: ' anna@example.test ' };
    expect(inviteErrors(ok, TODAY)).toEqual({});
    const bad = { email: 'nope', scopes: [], years: [], countries: [], lastDay: '2026-13-40' };
    expect(inviteErrors(bad, TODAY)).toEqual({
      email: 'delegation.invite.error.email',
      scopes: 'delegation.invite.error.scopes',
      years: 'delegation.invite.error.years',
      lastDay: 'delegation.invite.error.lastDayFormat',
    });
    expect(inviteErrors({ ...ok, lastDay: '2026-12-09' }, TODAY).lastDay).toBe(
      'delegation.invite.error.lastDayPast',
    );
    expect(inviteErrors({ ...ok, lastDay: TODAY }, TODAY)).toEqual({});
    expect(inviteErrors({ ...ok, lastDay: '2028-03-10' }, TODAY)).toEqual({});
    expect(inviteErrors({ ...ok, lastDay: '2028-03-11' }, TODAY).lastDay).toBe(
      'delegation.invite.error.lastDayFar',
    );
  });

  it('builds the request body: trimmed address, sorted years, no country without a choice', () => {
    const form = {
      email: ' anna@example.test ',
      scopes: ['case:read' as const],
      years: [2026, 2025],
      countries: ['BG'],
      lastDay: '2027-01-31',
    };
    expect(toInvitationBody(form)).toEqual({
      email: 'anna@example.test',
      scopes: ['case:read'],
      taxYears: [2025, 2026],
      lastDay: '2027-01-31',
    });
    expect(toInvitationBody(form, ['BG'])).not.toHaveProperty('countries');
    expect(
      toInvitationBody({ ...form, countries: ['XT', 'BG', 'DE'] }, ['BG', 'XT']).countries,
    ).toEqual(['BG', 'XT']);
  });

  it('offers the open countries once each, and asks for one only when there is a choice', () => {
    const registry = {
      jurisdictions: [
        pack('BG', 2025, 'open'),
        pack('BG', 2026, 'open'),
        pack('XT', 2026, 'open'),
        pack('DE', 2026, 'closed'),
      ],
      default: { country: 'BG', taxYear: 2026 },
    };
    expect(countryChoices(registry)).toEqual(['BG', 'XT']);
    expect(countryChoices(null)).toEqual([]);
    const ok = { ...emptyInviteForm(TODAY, 2026), email: 'anna@example.test' };
    expect(inviteErrors({ ...ok, countries: [] }, TODAY, ['BG']).countries).toBeUndefined();
    expect(inviteErrors({ ...ok, countries: [] }, TODAY, ['BG', 'XT']).countries).toBe(
      'delegation.invite.error.countries',
    );
    expect(inviteErrors({ ...ok, countries: ['DE'] }, TODAY, ['BG', 'XT']).countries).toBe(
      'delegation.invite.error.countries',
    );
  });
});

const client = (id: string, expiresAt: string): ClientEntry => ({
  grantId: id,
  clientUserId: `${id}-0000-0000-0000-000000000000`,
  scopes: ['case:read'],
  taxYears: [2026],
  countries: ['BG'],
  expiresAt,
});

const grant = (id: string, status: Grant['status']): Grant => ({
  id,
  clientUserId: 'c',
  accountantUserId: 'a',
  scopes: [],
  taxYears: [2026],
  countries: [],
  expiresAt: '2027-01-01T00:00:00Z',
  status,
  createdAt: '2026-12-01T00:00:00Z',
  revokedAt: null,
});

const invitation = (status: 'open' | 'accepted' | 'cancelled') => ({
  id: status,
  status,
  scopes: [],
  taxYears: [],
  countries: [],
  grantExpiresAt: '',
  expiresAt: '',
  createdAt: '',
});

describe('grants, clients and the work queue', () => {
  const now = new Date('2026-12-10T10:00:00Z');

  it('counts whole days left, never below zero', () => {
    expect(daysLeft('2026-12-20T10:00:00Z', now)).toBe(10);
    expect(daysLeft('2026-12-10T10:00:01Z', now)).toBe(1);
    expect(daysLeft('2026-11-01T00:00:00Z', now)).toBe(0);
    expect(daysLeft('soon', now)).toBeNull();
  });

  it('puts the grants that end first at the top and marks those ending within 30 days', () => {
    const rows = workQueue(
      [
        client('b-late', '2027-06-30T21:00:00Z'),
        client('a-soon', '2026-12-31T22:00:00Z'),
        client('c-mid', '2027-02-01T22:00:00Z'),
      ],
      now,
    );
    expect(rows.map((r) => r.client.grantId)).toEqual(['a-soon', 'c-mid', 'b-late']);
    expect(rows.map((r) => r.endsSoon)).toEqual([true, false, false]);
  });

  it('keeps only active grants and open invitations', () => {
    const grants = [grant('1', 'revoked'), grant('2', 'active'), grant('3', 'expired')];
    expect(activeGrants(grants).map((g) => g.id)).toEqual(['2']);
    const list = [invitation('open'), invitation('accepted'), invitation('cancelled')];
    expect(openInvitations(list).map((i) => i.id)).toEqual(['open']);
  });

  it('reads the code from the link and shortens ids', () => {
    expect(codeFromParam(' abc ')).toBe('abc');
    expect(codeFromParam(['x', 'y'])).toBe('x');
    expect(codeFromParam(undefined)).toBe('');
    expect(actingRef({ clientUserId: '0b7c4a52-2f1e-4d8a-9b3c-5e6f7a8b9c0d' })).toBe('0b7c4a52');
  });

  it('shows a grant by its last day: it ends at the start of the next day in Sofia', () => {
    // last day 2027-03-31 ends 2027-03-31T21:00:00Z (EEST, UTC+3)
    expect(formatLastDay('2027-03-31T21:00:00Z', 'en')).toBe('31 March 2027');
    expect(formatLastDay('2027-03-31T21:00:00Z', 'bg')).toContain('31');
    expect(formatLastDay('garbage', 'en')).toBe('garbage');
    expect(joinYears([2026, 2025])).toBe('2025, 2026');
  });

  it('every scope has text in both languages', () => {
    for (const scope of SCOPES) {
      const key = scopeKey(scope)!;
      expect(messages.bg[key]).toBeTruthy();
      expect(messages.en[key]).toBeTruthy();
    }
    expect(scopeKey('other')).toBeUndefined();
  });

  it('has the same keys in Bulgarian and English', () => {
    expect(Object.keys(delegationMessages.en).sort()).toEqual(
      Object.keys(delegationMessages.bg).sort(),
    );
  });
});

/** A fake biometrics adapter that records every reason it was asked with. */
const deviceOf =
  (asked: string[]) =>
  (ok: boolean, enrolled = true) => ({
    available: true,
    isEnrolled: () => Promise.resolve(enrolled),
    authenticate: (r: string) => {
      asked.push(r);
      return Promise.resolve(ok);
    },
  });

describe('approval model', () => {
  const waiting = reviewOf({ case: { ...reviewOf().case, status: 'awaiting_client_approval' } });

  it('lets only the client in person decide on a return that waits for them', () => {
    expect(approvalMode(waiting, false)).toBe('decide');
    expect(approvalMode(waiting, true)).toBe('actingNote');
    expect(approvalMode(reviewOf(), false)).toBe('notWaiting');
  });

  it('wants a note of 1 to 500 characters', () => {
    expect(noteProblem('   ')).toBe('approval.sendBack.error.empty');
    expect(noteProblem('Проверете IBAN')).toBeNull();
    expect(noteProblem('x'.repeat(500))).toBeNull();
    expect(noteProblem('x'.repeat(501))).toBe('approval.sendBack.error.long');
  });

  it('asks the device when it can, and goes on where there are no biometrics', async () => {
    const asked: string[] = [];
    const device = deviceOf(asked);
    expect(await confirmInPerson(device(true), 'why')).toBe(true);
    expect(await confirmInPerson(device(false), 'why')).toBe(false);
    expect(asked).toEqual(['why', 'why']);
    expect(await confirmInPerson(device(false, false), 'why')).toBe(true);
    expect(await confirmInPerson({ ...device(false), available: false }, 'why')).toBe(true);
  });
});
