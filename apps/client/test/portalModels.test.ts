import { describe, expect, it } from 'vitest';
import { fileProblem, documentRow } from '../src/features/portal/model/documents';
import {
  clientIds,
  clientOf,
  groupLabel,
  needsChoice,
} from '../src/features/portal/model/entities';
import { SCORES, canChange, shownFeedback, titleKey } from '../src/features/portal/model/feedback';
import { invoiceRow } from '../src/features/portal/model/invoices';
import { chatOf, sendable, threadOf } from '../src/features/portal/model/messages';
import { isClientRequired, isComingSoon } from '../src/features/portal/model/problems';
import {
  homeParts,
  monthLabel,
  partialOf,
  targetOf,
  uploadSlots,
} from '../src/features/portal/model/todos';
import { CLIENT_A, CLIENT_B, entity, envelope, todo } from './portalFixtures';

describe('entities', () => {
  const one = [entity('Sample Trade', CLIENT_A), entity('Sample Shop', CLIENT_A)];
  const two = [...one, entity('Other Ltd', CLIENT_B)];

  it('sends no client while the contact has one client group', () => {
    expect(needsChoice(one)).toBe(false);
    expect(clientOf(one, CLIENT_A)).toBeUndefined();
    expect(clientIds(one)).toEqual([CLIENT_A]);
  });

  it('with several groups takes the chosen one, else the first; a stranger id is ignored', () => {
    expect(needsChoice(two)).toBe(true);
    expect(clientOf(two)).toBe(CLIENT_A);
    expect(clientOf(two, CLIENT_B)).toBe(CLIENT_B);
    expect(clientOf(two, 'someone-else')).toBe(CLIENT_A);
    expect(groupLabel(two, CLIENT_A)).toBe('Sample Trade, Sample Shop');
  });
});

describe('to-dos', () => {
  it('takes the order from the BFF: first and waiting as sent, never sorted again', () => {
    const late = todo({ kind: 'pay', id: 'late', due: '2026-12-30' });
    const soon = todo({ kind: 'approve', id: 'soon', due: '2026-12-01' });
    expect(homeParts({ todos: [late, soon], first: late, waiting: [soon] })).toEqual({
      first: late,
      waiting: [soon],
    });
    expect(homeParts({ todos: [] })).toEqual({ waiting: [] });
  });

  it('writes the month of the filing line in the app language', () => {
    expect(monthLabel('2026-12', 'en')).toBe('December 2026');
    expect(monthLabel('2026-12', 'bg')).toContain('2026');
    expect(monthLabel('nonsense', 'en')).toBe('nonsense');
  });

  it('knows where each kind leads and which parts failed', () => {
    expect(targetOf(todo({ kind: 'pay', id: '1' }))).toBe('invoice');
    expect(targetOf(todo({ kind: 'request_item', id: '1' }))).toBe('documents');
    expect(targetOf(todo({ kind: 'approve', id: '1' }))).toBe('approve');
    expect(targetOf(todo({ kind: 'meeting', id: '1' }))).toBe('later');
    expect(targetOf(todo({ kind: 'invitation', id: '1' }))).toBe('later');
    expect(partialOf({ todos: [], partial: ['pay'] })).toEqual(['pay']);
    expect(partialOf({ todos: [] })).toEqual([]);
  });

  it('offers an upload only for a requested item that names its item', () => {
    const withItem = { ...todo({ kind: 'request_item', id: 'r1' }), itemId: 'i1' };
    const home = {
      todos: [withItem, todo({ kind: 'request_item', id: 'r2' }), todo({ kind: 'pay', id: 'p' })],
    };
    expect(uploadSlots(home).map((s) => s.itemId)).toEqual(['i1']);
  });
});

describe('chat', () => {
  const mine = envelope('message', {
    body: 'Hello',
    authorKind: 'contact',
    threadId: 't1',
    sentAt: '2026-12-01T08:00:00Z',
  });
  const theirs = envelope('message', {
    body: 'Hi',
    authorKind: 'member',
    direction: 'out',
    threadId: 't1',
  });

  it('marks the contact own lines and finds the thread of the latest message', () => {
    const lines = chatOf([mine, theirs]);
    expect(lines.map((l) => l.mine)).toEqual([true, false]);
    expect(threadOf([mine, theirs])).toBe('t1');
    expect(threadOf([])).toBeUndefined();
  });

  it('sends a trimmed, non-empty draft of at most 5000 characters', () => {
    expect(sendable('  hi  ')).toBe('hi');
    expect(sendable('   ')).toBeUndefined();
    expect(sendable('x'.repeat(5001))).toBeUndefined();
  });
});

describe('invoices and documents', () => {
  it('shows number, regrouped total and due date; only an open status can be paid', () => {
    const invoice = envelope('invoice', {
      number: '0000000012',
      total: { amount: '1200.50', currency: 'EUR' },
      dueDate: '2026-12-31',
      lines: [{ description: 'Bookkeeping, December' }],
    });
    const row = invoiceRow(invoice, 'en');
    expect(row).toMatchObject({ number: '0000000012', due: '31/12/2026', payable: true });
    expect(row.total).toContain('€');
    expect(row.lines).toEqual([{ text: 'Bookkeeping, December' }]);
    const paid = envelope('invoice', { number: '1' }, { status: { key: 'paid', tone: 'success' } });
    expect(invoiceRow(paid, 'bg').payable).toBe(false);
  });

  it('names a document and refuses a file of another type or without bytes', () => {
    const doc = envelope(
      'document',
      { fileName: 'statement.pdf' },
      { createdAt: '2026-12-02T10:00:00Z' },
    );
    expect(documentRow(doc, 'bg')).toMatchObject({ name: 'statement.pdf', uploaded: '02.12.2026' });
    expect(fileProblem({ type: 'application/pdf', size: 10 })).toBeUndefined();
    expect(fileProblem({ type: 'image/gif', size: 10 })).toBe('type');
    expect(fileProblem({ type: 'image/png', size: 0 })).toBe('empty');
  });

  it('reads the BFF problem codes', () => {
    expect(isComingSoon('not_implemented')).toBe(true);
    expect(isClientRequired('client_required')).toBe(true);
    expect(isComingSoon('client_required')).toBe(false);
  });
});

const at = (iso: string) => Date.parse(iso);

describe('feedback model (AF43)', () => {
  const asked = {
    id: 'f1',
    kind: 'job',
    subjectId: 's',
    clientId: 'c',
    requestedAt: '2026-12-09T09:00:00Z',
  } as const;
  const rated = { ...asked, score: 4, changeableUntil: '2026-12-16T09:00:00Z' };

  it('offers the scale 1 to 5 and a question per kind', () => {
    expect([...SCORES]).toEqual([1, 2, 3, 4, 5]);
    expect(titleKey(asked)).toBe('portal.feedback.title.job');
    expect(titleKey({ ...asked, kind: 'message' })).toBe('portal.feedback.title.message');
  });

  it('an answer can be changed until its 7 days end, an unanswered request always', () => {
    expect(canChange(asked, at('2027-01-01T00:00:00Z'))).toBe(true);
    expect(canChange(rated, at('2026-12-16T09:00:00Z'))).toBe(true);
    expect(canChange(rated, at('2026-12-16T09:00:01Z'))).toBe(false);
  });

  it('shows the pending request first, else the latest answer while it can change, else nothing', () => {
    const now = at('2026-12-10T09:00:00Z');
    expect(shownFeedback(undefined, now)).toBeNull();
    expect(shownFeedback({ pending: asked, recent: rated }, now)).toBe(asked);
    expect(shownFeedback({ pending: null, recent: rated }, now)).toBe(rated);
    expect(shownFeedback({ pending: null, recent: rated }, at('2026-12-20T00:00:00Z'))).toBeNull();
    expect(shownFeedback({ pending: null, recent: null }, now)).toBeNull();
  });
});
