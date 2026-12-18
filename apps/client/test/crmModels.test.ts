import type { RecordEnvelope } from '@taxfiller/api-types';
import { describe, expect, it } from 'vitest';
import { CONTACT_ROLES } from '../src/features/firm/model/clientFile';
import {
  EMPTY_LEAD,
  crmOff,
  inStage,
  leadBody,
  leadProblem,
  leadView,
  referralOf,
  referralPatch,
  relatedBody,
  sortLeads,
  stageCounts,
  stepOverdue,
} from '../src/features/firm/model/crm';
import { record } from './firmFixtures';

const lead = (stage: string, data: Record<string, unknown>): RecordEnvelope =>
  record({ type: 'lead', status: { key: stage, label: stage, tone: 'info' }, data });

describe('CRM models (AF39)', () => {
  it('offers the manager and payroll roles beside the older ones', () => {
    expect(CONTACT_ROLES).toEqual(expect.arrayContaining(['owner', 'manager', 'payroll']));
  });

  it('orders leads by stage, then the nearest next step (none last), then name', () => {
    const a = lead('contacted', { name: 'B Example', nextStepOn: '2027-02-01' });
    const b = lead('new', { name: 'Z Example' });
    const c = lead('contacted', { name: 'A Example', nextStepOn: '2027-03-01' });
    const d = lead('new', { name: 'A Example', nextStepOn: '2027-01-01' });
    expect(sortLeads([a, b, c, d]).map((l) => l.data.name)).toEqual([
      'A Example',
      'Z Example',
      'B Example',
      'A Example',
    ]);
    expect(stageCounts([a, b, c, d])).toEqual({ new: 2, contacted: 2 });
    expect(inStage([a, b, c, d], 'new')).toHaveLength(2);
    expect(inStage([a, b], '')).toHaveLength(2);
  });

  it('reads a lead and marks only an open lead with a past next step as overdue', () => {
    const open = leadView(lead('contacted', { nextStepOn: '2026-12-01', ownerId: 'u1' }));
    expect(open.ownerId).toBe('u1');
    expect(stepOverdue(open, '2026-12-18')).toBe(true);
    expect(stepOverdue(open, '2026-11-30')).toBe(false);
    expect(stepOverdue(leadView(lead('lost', { nextStepOn: '2026-12-01' })), '2026-12-18')).toBe(
      false,
    );
    expect(stepOverdue(leadView(lead('new', {})), '2026-12-18')).toBe(false);
  });

  it('checks a lead form and sends only what was filled in', () => {
    expect(leadProblem(EMPTY_LEAD)).toBe('name');
    expect(leadProblem({ ...EMPTY_LEAD, name: 'X', email: 'nope' })).toBe('email');
    expect(leadProblem({ ...EMPTY_LEAD, name: 'X', nextStepOn: '15.01.2027' })).toBe('date');
    expect(leadProblem({ ...EMPTY_LEAD, name: 'X', nextStepOn: '2027-01-15' })).toBeNull();
    expect(
      leadBody({
        ...EMPTY_LEAD,
        name: ' Example Prospect ',
        kind: 'company',
        referralSource: 'web',
      }),
    ).toEqual({ name: 'Example Prospect', kind: 'company', referralSource: 'web' });
  });

  it('builds links and referral patches', () => {
    expect(relatedBody('c1', 'c2', 'spouse', ' ')).toEqual({
      clientId: 'c1',
      relatedClientId: 'c2',
      relation: 'spouse',
    });
    expect(relatedBody('c1', 'c2', 'child', 'son')).toMatchObject({ label: 'son' });
    expect(referralPatch('', ' ')).toEqual({ referralSource: null, referralNote: null });
    expect(referralPatch('web', ' via search ')).toEqual({
      referralSource: 'web',
      referralNote: 'via search',
    });
    expect(referralOf(record({ data: { referralSource: 'partner' } }))).toEqual({
      source: 'partner',
      note: '',
    });
  });

  it('reads a 404 of the list as the flag being off', () => {
    expect(crmOff('not_found')).toBe(true);
    expect(crmOff('generic')).toBe(false);
  });
});
