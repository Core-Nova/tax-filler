// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RecordPanel } from '../src/features/records';
import { renderDom } from './dom';

const FIELDS = [{ key: 'subject', label: { bg: 'Тема', en: 'Subject' }, kind: 'text' as const }];

function record(over: Partial<RecordEnvelope> = {}): RecordEnvelope {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    type: 'jobs',
    version: 7,
    firmId: '00000000-0000-4000-8000-0000000000f1',
    data: { subject: 'Hello' },
    status: { key: 'draft', label: 'Draft', tone: 'neutral' },
    actions: [],
    lock: null,
    ...over,
  };
}

const ok = () => Promise.resolve({ ok: true } as const);
const refusedWith = (code: string) =>
  Promise.resolve({ ok: false, problem: { status: 409, code } } as const);

describe('RecordPanel e-mail send check (AX08)', () => {
  it('an e-mail in send_check: both confirm actions ask first with the check-the-outbox sentence (AX08)', async () => {
    const confirmSent: RecordAction = { key: 'confirm_sent', kind: 'transition', to: 'sent' };
    const confirmNot: RecordAction = { key: 'confirm_not_sent', kind: 'transition', to: 'draft' };
    const onAction = vi.fn(ok);
    const r = record({
      type: 'jobs',
      status: { key: 'send_check', label: 'Check sending', tone: 'warning' },
      actions: [confirmSent, confirmNot],
    });
    renderDom(
      <RecordPanel record={r} fields={FIELDS} onSave={ok} onAction={onAction} language="en" />,
    );
    expect(screen.getByTestId('record-status').textContent).toBe('Check sending');
    fireEvent.click(screen.getByRole('button', { name: 'It was not sent' }));
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByTestId('record-action-form').textContent).toContain(
      "Check your provider's outbox or the recipient first. 'It was not sent' returns the e-mail to drafts so it can be sent again.",
    );
    fireEvent.click(screen.getByTestId('action-cancel'));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'It was sent' }));
    expect(screen.getByTestId('record-action-form').textContent).toContain(
      'without sending it again',
    );
    fireEvent.click(screen.getByTestId('action-confirm'));
    await waitFor(() => {
      expect(onAction).toHaveBeenCalledWith(confirmSent, {}, 7);
    });
  });

  it('the three send problems get their own plain words, in Bulgarian too', async () => {
    const codes = ['send_needs_check', 'send_in_progress', 'send_accepted'] as const;
    const texts = new Set<string>();
    for (const language of ['en', 'bg'] as const) {
      for (const code of codes) {
        const confirmNot: RecordAction = {
          key: 'confirm_not_sent',
          kind: 'transition',
          to: 'draft',
        };
        const view = renderDom(
          <RecordPanel
            record={record({ actions: [confirmNot] })}
            fields={FIELDS}
            onSave={ok}
            onAction={() => refusedWith(code)}
            language={language}
          />,
        );
        fireEvent.click(screen.getByTestId('action-confirm_not_sent'));
        fireEvent.click(screen.getByTestId('action-confirm'));
        await waitFor(() => {
          expect(screen.getByTestId('record-problem')).toBeTruthy();
        });
        const text = screen.getByTestId('record-problem').textContent;
        expect(text).not.toContain('record.conflict');
        expect(texts.has(text)).toBe(false);
        texts.add(text);
        view.unmount();
      }
    }
    expect(texts.size).toBe(6);
  });
});
