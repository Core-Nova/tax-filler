import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { describe, expect, it } from 'vitest';
import {
  cardsIn,
  columnsOf,
  onboardingCards,
  stageTotals,
} from '../src/features/firm/model/onboarding';
import { record, screen } from './firmFixtures';

const CLIENT_A = '00000000-0000-4000-8000-00000000c0a1';
const CLIENT_B = '00000000-0000-4000-8000-00000000c0b1';

const stage = (key: string) => ({ key, label: key, tone: 'info' as const });
const win: RecordAction = { key: 'win', kind: 'transition', to: 'won' };
const send: RecordAction = { key: 'send', kind: 'command' };

const lead = (status: string, data: Record<string, unknown> = {}, actions: RecordAction[] = []) =>
  record({ type: 'lead', status: stage(status), data: { name: 'Sample Lead', ...data }, actions });
const ofClient = (type: string, status: string, clientId: string, actions: RecordAction[] = []) =>
  record({ type, status: stage(status), data: { clientId }, actions });

function board(lists: Record<string, RecordEnvelope[]>, partial?: string[]) {
  const sections = Object.entries(lists).map(([key, items]) => ({
    key,
    count: items.length,
    items,
  }));
  return screen(sections, partial);
}

describe('onboarding stages', () => {
  it('maps each lead to the furthest step its client group has reached', () => {
    const enquiry = lead('new', {}, [win]);
    const taken = lead('won', { clientId: CLIENT_A });
    const active = lead('won', { clientId: CLIENT_B });
    const lost = lead('lost');
    const cards = onboardingCards(
      board({
        leads: [enquiry, taken, active, lost],
        prospects: [record({ id: CLIENT_A, type: 'client', status: stage('prospect') })],
        meetings: [ofClient('meeting', 'scheduled', CLIENT_A)],
      }),
    );
    const byId = new Map(cards.map((c) => [c.id, c]));
    expect(byId.get(enquiry.id)?.stage).toBe('enquiry');
    expect(byId.get(enquiry.id)?.next).toEqual({ kind: 'prospect', action: win });
    expect(byId.get(taken.id)?.stage).toBe('meeting');
    expect(byId.get(taken.id)?.next).toEqual({ kind: 'startAml' });
    expect(byId.get(taken.id)?.open.type).toBe('meetings');
    expect(byId.get(active.id)?.stage).toBe('active');
    expect(byId.get(active.id)?.open).toEqual({ type: 'clients', id: CLIENT_B });
    expect(byId.get(lost.id)?.stage).toBe('lost');
    expect(byId.get(lost.id)?.next).toBeNull();
  });

  it('a taken-on enquiry books the first meeting; a cancelled meeting does not count', () => {
    const taken = lead('won', { clientId: CLIENT_A });
    const [card] = onboardingCards(
      board({
        leads: [taken],
        prospects: [record({ id: CLIENT_A, type: 'client', status: stage('prospect') })],
        meetings: [ofClient('meeting', 'cancelled', CLIENT_A)],
      }),
    );
    expect(card?.stage).toBe('enquiry');
    expect(card?.next).toEqual({ kind: 'book' });
    expect(card?.open).toEqual({ type: 'leads', id: taken.id });
  });

  it('an enquiry the member may not take on offers no step', () => {
    const [card] = onboardingCards(board({ leads: [lead('new')] }));
    expect(card?.next).toBeNull();
  });

  it('AML: open the checks until approved, then draft the proposal', () => {
    const taken = lead('won', { clientId: CLIENT_A });
    const prospects = [record({ id: CLIENT_A, type: 'client', status: stage('prospect') })];
    const draft = ofClient('aml-file', 'draft', CLIENT_A);
    const [working] = onboardingCards(board({ leads: [taken], prospects, 'aml-files': [draft] }));
    expect(working?.stage).toBe('aml');
    expect(working?.next).toEqual({ kind: 'openAml', id: draft.id });
    const approved = ofClient('aml-file', 'approved', CLIENT_A);
    const [ready] = onboardingCards(
      board({ leads: [taken], prospects, 'aml-files': [draft, approved] }),
    );
    expect(ready?.aml?.id).toBe(approved.id);
    expect(ready?.next).toEqual({ kind: 'draftProposal' });
  });

  it('proposals: a draft is sent, a sent one opened, a signed one waits for AML; closed ones are ignored', () => {
    const taken = lead('won', { clientId: CLIENT_A });
    const prospects = [record({ id: CLIENT_A, type: 'client', status: stage('prospect') })];
    const draft = ofClient('proposal', 'draft', CLIENT_A, [send]);
    const declined = ofClient('proposal', 'declined', CLIENT_A);
    let [card] = onboardingCards(
      board({ leads: [taken], prospects, proposals: [declined, draft] }),
    );
    expect(card?.stage).toBe('proposal');
    expect(card?.next).toEqual({ kind: 'sendProposal', proposal: draft });
    expect(card?.open).toEqual({ type: 'proposals', id: draft.id });
    const sent = ofClient('proposal', 'sent', CLIENT_A);
    [card] = onboardingCards(board({ leads: [taken], prospects, proposals: [draft, sent] }));
    expect(card?.next).toEqual({ kind: 'openProposal', id: sent.id });
    const signed = ofClient('proposal', 'signed', CLIENT_A);
    const aml = ofClient('aml-file', 'submitted', CLIENT_A);
    [card] = onboardingCards(
      board({ leads: [taken], prospects, proposals: [sent, signed], 'aml-files': [aml] }),
    );
    expect(card?.stage).toBe('signed');
    expect(card?.next).toEqual({ kind: 'openAml', id: aml.id });
  });

  it('takes nobody for active when the prospects list failed, is hidden or was cut', () => {
    const taken = lead('won', { clientId: CLIENT_B });
    const failed = onboardingCards(board({ leads: [taken] }, ['prospects']));
    expect(failed[0]?.stage).toBe('enquiry');
    const cut = screen([
      { key: 'leads', items: [taken] },
      { key: 'prospects', count: 150, items: [] },
    ]);
    expect(onboardingCards(cut)[0]?.stage).toBe('enquiry');
  });

  it('counts every stage and lays out the columns of a filter', () => {
    const cards = onboardingCards(board({ leads: [lead('new'), lead('new'), lead('lost')] }));
    const totals = stageTotals(cards);
    expect(totals.enquiry).toBe(2);
    expect(totals.lost).toBe(1);
    expect(totals.active).toBe(0);
    expect(cardsIn(cards, 'enquiry')).toHaveLength(2);
    expect(columnsOf('open')).toEqual(['enquiry', 'meeting', 'aml', 'proposal', 'signed']);
    expect(columnsOf('all')).toEqual([
      'enquiry',
      'meeting',
      'aml',
      'proposal',
      'signed',
      'active',
      'lost',
    ]);
    expect(columnsOf('aml')).toEqual(['aml']);
  });
});
