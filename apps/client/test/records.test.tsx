// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RecordPanel } from '../src/features/records';
import { actionButtons } from '../src/features/records/model/actions';
import { conflictMessage } from '../src/features/records/model/conflict';
import {
  diff,
  fromDraft,
  invalidKeys,
  mergePatch,
  toDraft,
} from '../src/features/records/model/diff';
import { fieldRows, moneyText } from '../src/features/records/model/fields';
import { lockText } from '../src/features/records/model/lock';
import { toneColor } from '../src/features/records/model/tone';
import type { FieldSpec } from '../src/features/records/model/types';
import { palette } from '../src/theme/tokens';
import { renderDom } from './dom';

const FIELDS: FieldSpec[] = [
  { key: 'title', label: { bg: 'Заглавие', en: 'Title' }, kind: 'text' },
  { key: 'due', label: { bg: 'Срок', en: 'Due' }, kind: 'date' },
  { key: 'fee', label: { bg: 'Такса', en: 'Fee' }, kind: 'money' },
  { key: 'hours', label: { bg: 'Часове', en: 'Hours' }, kind: 'number' },
];
const DATA = {
  title: 'Monthly books',
  due: '2027-02-14',
  fee: { amount: '120.00', currency: 'EUR' },
  hours: 2,
};

function record(over: Partial<RecordEnvelope> = {}): RecordEnvelope {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    type: 'jobs',
    version: 7,
    firmId: '00000000-0000-4000-8000-0000000000f1',
    data: DATA,
    status: { key: 'review', label: 'In review', tone: 'info' },
    actions: [{ key: 'edit', kind: 'edit' }],
    lock: null,
    ...over,
  };
}

const ok = async () => ({ ok: true }) as const;
const changedElsewhere = async () =>
  ({ ok: false, problem: { status: 409, code: 'record_changed' } }) as const;

describe('model', () => {
  it('toneColor: every tone maps to theme tokens', () => {
    const c = palette.light;
    expect(toneColor('info', c)).toEqual({ fg: c.brand, bg: c.brandTint });
    expect(toneColor('success', c).fg).toBe(c.success);
    expect(toneColor('warning', c).bg).toBe(c.goodNewsTint);
    expect(toneColor('danger', c).fg).toBe(c.error);
    expect(toneColor('neutral', c).fg).toBe(c.textSecondary);
  });

  it('fieldRows: text, date, money as given, number, empty', () => {
    const rows = fieldRows({ ...DATA, hours: undefined }, FIELDS, 'en');
    expect(rows.map((r) => r.text)).toEqual(['Monthly books', '14 February 2027', '120.00 €', '']);
    expect(rows[3]?.empty).toBe(true);
    expect(fieldRows(DATA, FIELDS, 'bg')[0]?.label).toBe('Заглавие');
  });

  it('money keeps the amount text and shows the currency', () => {
    expect(moneyText({ amount: '1000000.10', currency: 'BGN' })).toBe('1000000.10 лв');
    expect(moneyText(null)).toBe('');
  });

  it('enum rows show the option label, or the raw value', () => {
    const spec: FieldSpec = {
      key: 'k',
      label: { bg: 'К', en: 'K' },
      kind: 'enum',
      options: [{ value: 'a', label: { bg: 'А', en: 'Aye' } }],
    };
    expect(fieldRows({ k: 'a' }, [spec], 'en')[0]?.text).toBe('Aye');
    expect(fieldRows({ k: 'z' }, [spec], 'en')[0]?.text).toBe('z');
  });

  it('diff and mergePatch: only changed keys, null for cleared, empty equals unset', () => {
    const after = {
      ...DATA,
      title: 'Yearly books',
      due: '',
      fee: { amount: '120.00', currency: 'EUR' },
    };
    expect(diff(DATA, after).sort()).toEqual(['due', 'title']);
    expect(mergePatch(DATA, after)).toEqual({ title: 'Yearly books', due: null });
    expect(diff({}, { a: '' })).toEqual([]);
    expect(mergePatch(DATA, DATA)).toEqual({});
  });

  it('draft round trip: unchanged draft changes nothing; numbers stay numbers; money keeps currency', () => {
    const draft = toDraft(DATA, FIELDS);
    expect(draft.fee).toBe('120.00');
    expect(diff(DATA, fromDraft(DATA, draft, FIELDS))).toEqual([]);
    const edited = fromDraft(DATA, { ...draft, hours: '3', fee: '99.90' }, FIELDS);
    expect(mergePatch(DATA, edited)).toEqual({
      hours: 3,
      fee: { amount: '99.90', currency: 'EUR' },
    });
    expect(mergePatch(DATA, fromDraft(DATA, { ...draft, fee: '' }, FIELDS))).toEqual({ fee: null });
  });

  it('invalidKeys flags text that is not a number', () => {
    const draft = { ...toDraft(DATA, FIELDS), fee: '12,x', hours: '' };
    expect(invalidKeys(draft, FIELDS)).toEqual(['fee']);
  });

  it('actionButtons: transitions, commands, delete in order; edit hidden; label fallback key', () => {
    const actions: RecordAction[] = [
      { key: 'delete', kind: 'delete' },
      { key: 'edit', kind: 'edit' },
      { key: 'note', kind: 'command', input: ['comment'] },
      { key: 'approve', kind: 'transition', to: 'approved', label: 'Sign off' },
    ];
    const buttons = actionButtons(actions);
    expect(buttons.map((b) => b.key)).toEqual(['approve', 'note', 'delete']);
    expect(buttons[0]?.label).toBe('Sign off');
    expect(buttons[1]).toMatchObject({
      label: undefined,
      labelKey: 'record.action.note',
      input: ['comment'],
    });
  });

  it('lockText: a copy key per reason, a generic one for an unknown reason', () => {
    expect(lockText({ reason: 'job_filed' })).toBe('record.lock.job_filed');
    expect(lockText({ reason: 'brand_new' as never })).toBe('record.lock.unknown');
  });

  it('conflictMessage: the five 409 codes, 428 and a fallback', () => {
    for (const code of [
      'record_locked',
      'transition_not_allowed',
      'delete_not_allowed',
      'duplicate',
      'send_needs_check',
      'send_in_progress',
      'send_accepted',
    ]) {
      expect(conflictMessage({ status: 409, code })).toEqual({
        key: `record.conflict.${code}`,
        reload: false,
      });
    }
    expect(conflictMessage({ status: 409, code: 'record_changed' })).toEqual({
      key: 'record.conflict.record_changed',
      reload: true,
    });
    expect(conflictMessage({ status: 428, code: 'if_match_required' }).key).toBe(
      'record.conflict.if_match_required',
    );
    expect(conflictMessage({ status: 500, code: 'x' }).key).toBe('record.conflict.generic');
  });
});

describe('RecordPanel', () => {
  it('shows the status label, the fields and an Edit button', () => {
    renderDom(
      <RecordPanel record={record()} fields={FIELDS} onSave={ok} onAction={ok} language="en" />,
    );
    expect(screen.getByTestId('record-status').textContent).toBe('In review');
    expect(screen.getByTestId('field-title').textContent).toContain('Monthly books');
    expect(screen.getByTestId('field-fee').textContent).toContain('120.00 €');
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('falls back to the status key when there is no label', () => {
    const r = record({ status: { key: 'waiting', tone: 'neutral' } });
    renderDom(<RecordPanel record={r} fields={FIELDS} onSave={ok} onAction={ok} language="bg" />);
    expect(screen.getByTestId('record-status').textContent).toBe('waiting');
  });

  it('a locked record shows why and has no Edit button', () => {
    const r = record({ lock: { reason: 'job_filed', since: '2026-12-01T10:00:00Z' } });
    renderDom(<RecordPanel record={r} fields={FIELDS} onSave={ok} onAction={ok} language="en" />);
    expect(screen.getByTestId('record-lock').textContent).toContain('This return is filed');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('edit, check your changes, save sends the merge patch and the version', async () => {
    const onSave = vi.fn(ok);
    renderDom(
      <RecordPanel record={record()} fields={FIELDS} onSave={onSave} onAction={ok} language="en" />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Yearly books' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check changes' }));
    expect(screen.getByTestId('change-title').textContent).toContain('Yearly books');
    expect(screen.queryByTestId('change-due')).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ title: 'Yearly books' }, 7));
    await waitFor(() => expect(screen.getByTestId('record-done')).toBeTruthy());
  });

  it('a money amount that is not a number stays on the edit step', () => {
    renderDom(
      <RecordPanel record={record()} fields={FIELDS} onSave={ok} onAction={ok} language="en" />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Fee'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check changes' }));
    expect(screen.getByText('Enter a number, for example 120.50.')).toBeTruthy();
    expect(screen.queryByTestId('record-review')).toBeNull();
  });
});

describe('RecordPanel actions and history', () => {
  it('an action that asks for a comment collects it before calling onAction', async () => {
    const note: RecordAction = { key: 'comment', kind: 'command', input: ['comment'] };
    const onAction = vi.fn(ok);
    const r = record({ actions: [note] });
    renderDom(
      <RecordPanel record={r} fields={FIELDS} onSave={ok} onAction={onAction} language="en" />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add a comment' }));
    expect(onAction).not.toHaveBeenCalled();
    const confirm = screen.getByTestId('action-confirm');
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByLabelText('Comment'), { target: { value: 'Called the client' } });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(onAction).toHaveBeenCalledWith(note, { comment: 'Called the client' }, 7),
    );
  });

  it('a 409 record_changed shows the reload message and a Reload button', async () => {
    const onReload = vi.fn();
    const onSave = changedElsewhere;
    renderDom(
      <RecordPanel
        record={record()}
        fields={FIELDS}
        onSave={onSave}
        onAction={ok}
        onReload={onReload}
        language="en"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check changes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(screen.getByTestId('record-problem').textContent).toContain('Someone else changed'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalled();
  });

  it('history: an approval without a second reviewer is explained, a typed note is shown as written', () => {
    const line = { actorId: 'member-1', kind: 'transition' as const, from: 'review' };
    const history = [
      { ...line, at: '2026-12-02T10:00:00Z', to: 'ready_to_file', note: 'no_second_reviewer' },
      { ...line, at: '2026-12-01T10:00:00Z', to: 'in_progress', note: 'Check the totals' },
    ];
    renderDom(
      <RecordPanel
        record={record()}
        fields={FIELDS}
        history={history}
        onSave={ok}
        onAction={ok}
        language="bg"
      />,
    );
    const lines = screen.getAllByTestId('history-line').map((l) => l.textContent ?? '');
    expect(lines[0]).toContain('Без втори проверяващ');
    expect(lines[0]).not.toContain('no_second_reviewer');
    expect(lines[1]).toContain('Check the totals');
  });

  it('history: newest first with who, kind, status move and changed field names', () => {
    const history = [
      { at: '2026-12-01T09:00:00Z', actorId: 'system', kind: 'created' as const },
      {
        at: '2026-12-02T09:00:00Z',
        actorId: 'member-1',
        kind: 'edited' as const,
        changes: ['title'],
      },
      {
        at: '2026-12-03T09:00:00Z',
        actorId: 'member-2',
        kind: 'transition' as const,
        from: 'draft',
        to: 'review',
      },
    ];
    renderDom(
      <RecordPanel
        record={record()}
        fields={FIELDS}
        history={history}
        onSave={ok}
        onAction={ok}
        language="en"
      />,
    );
    const lines = screen.getAllByTestId('history-line').map((l) => l.textContent ?? '');
    expect(lines[0]).toContain('Status change');
    expect(lines[0]).toContain('draft → review');
    expect(lines[1]).toContain('Changed: Title');
    expect(lines[2]).toContain('The system');
  });
});
