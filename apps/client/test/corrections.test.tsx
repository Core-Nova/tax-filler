// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { Case, CorrectionState } from '@taxfiller/api-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../src/api/client';
import { CorrectionPanel } from '../src/features/corrections/components/CorrectionPanel';
import { CorrectionSection } from '../src/features/corrections/components/CorrectionSection';
import { needsState, panelOf, shortDate } from '../src/features/corrections/model/correction';
import { messages } from '../src/i18n/messages';
import { renderDom } from './dom';

vi.mock('expo-router', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

const filedCase: Case = { id: 'c1', taxYear: 2026, currency: 'EUR', status: 'filed', version: 4 };
const correctionCase: Case = {
  id: 'c2',
  taxYear: 2026,
  currency: 'EUR',
  status: 'in_progress',
  version: 1,
  kind: 'corrective',
  originalCaseId: 'c1',
  originalVersion: 4,
};
const window = {
  filingDeadline: '2027-04-30',
  correctionLimit: '2027-09-30',
  legalRef: 'ЗДДФЛ чл. 53, ал. 2',
  verify: true,
};
const state = (over: Partial<CorrectionState> = {}): CorrectionState => ({
  caseId: 'c1',
  kind: 'original',
  originalCaseId: null,
  originalVersion: null,
  openCorrectionId: null,
  canStart: true,
  blockedBy: null,
  phase: 'one_correction',
  noticeRequired: true,
  window,
  ...over,
});

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; ifMatch: string | null }[];

beforeEach(() => {
  calls = [];
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ key, ifMatch: new Headers(init?.headers).get('if-match') });
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const api = () => new Api({ baseUrl: 'http://bff.test' });

describe('correction model (PV20)', () => {
  it('asks the server only for a filed or a corrective return', () => {
    expect(needsState(filedCase)).toBe(true);
    expect(needsState(correctionCase)).toBe(true);
    expect(needsState({ status: 'prepared' })).toBe(false);
  });

  it('offers marking filed on a prepared return, starting or continuing on a filed one, a banner on a correction', () => {
    expect(panelOf({ status: 'prepared' }, null, true)).toEqual({ kind: 'markFiled' });
    expect(panelOf({ status: 'approved' }, null, true)).toEqual({ kind: 'markFiled' });
    expect(panelOf({ status: 'prepared' }, null, false)).toEqual({ kind: 'none' });
    expect(panelOf({ status: 'in_progress' }, null, true)).toEqual({ kind: 'none' });
    expect(panelOf(filedCase, null, true)).toEqual({ kind: 'none' });
    expect(panelOf(filedCase, state(), true)).toEqual({
      kind: 'filed',
      action: 'start',
      notice: true,
      window,
    });
    const open = state({
      canStart: false,
      blockedBy: 'correction_already_open',
      openCorrectionId: 'c2',
    });
    expect(panelOf(filedCase, open, true)).toMatchObject({ action: 'continue' });
    expect(
      panelOf(filedCase, state({ canStart: false, blockedBy: 'not_latest_return' }), true),
    ).toMatchObject({ action: 'none' });
    expect(panelOf(correctionCase, null, false)).toEqual({
      kind: 'corrective',
      originalCaseId: 'c1',
      originalVersion: 4,
      notice: true,
      window: null,
    });
    expect(
      panelOf(correctionCase, state({ noticeRequired: false, phase: 'replaces_original' }), false),
    ).toMatchObject({
      notice: false,
    });
  });

  it('shows the rule pack date as day, month and year', () => {
    expect(shortDate('2027-09-30')).toBe('30.09.2027');
    expect(shortDate('soon')).toBe('soon');
  });

  it('has every text in both languages', () => {
    const keys = Object.keys(messages.bg).filter((k) => k.startsWith('correction.'));
    expect(keys.length).toBeGreaterThan(10);
    for (const k of keys) expect(Object.keys(messages.en)).toContain(k);
    for (const c of [
      'case_not_filed',
      'correction_already_open',
      'not_latest_return',
      'computation_missing',
    ]) {
      expect(Object.keys(messages.bg)).toContain(`error.${c}`);
      expect(Object.keys(messages.en)).toContain(`error.${c}`);
    }
  });
});

const noop = () => undefined;
const handlers = { onMarkFiled: noop, onStart: noop, onContinue: noop, onOpenOriginal: noop };

describe('correction panel (PV20)', () => {
  it('asks before marking a return filed', () => {
    const onMarkFiled = vi.fn();
    renderDom(
      <CorrectionPanel
        model={{ kind: 'markFiled' }}
        busy={false}
        {...handlers}
        onMarkFiled={onMarkFiled}
      />,
    );
    expect(text('correction-mark')).toBe('Подадох декларацията');
    fireEvent.click(screen.getByTestId('correction-mark'));
    expect(text('correction-mark-confirm-text')).toContain('Сигурен ли си?');
    fireEvent.click(screen.getByTestId('correction-mark-confirm'));
    expect(onMarkFiled).toHaveBeenCalledTimes(1);
  });

  it('shows the deadline notice with the rule pack dates on a filed return', () => {
    renderDom(
      <CorrectionPanel
        model={{ kind: 'filed', action: 'start', notice: true, window }}
        busy={false}
        {...handlers}
      />,
    );
    expect(text('correction-start')).toBe('Коригирай тази декларация');
    expect(text('correction-notice')).toContain('Провери в НАП');
    expect(text('correction-dates')).toContain('30.04.2027');
    expect(text('correction-dates')).toContain('30.09.2027');
  });

  it('a correction links the filed return it corrects', () => {
    const onOpenOriginal = vi.fn();
    renderDom(
      <CorrectionPanel
        model={{
          kind: 'corrective',
          originalCaseId: 'c1',
          originalVersion: 4,
          notice: false,
          window,
        }}
        busy={false}
        {...handlers}
        onOpenOriginal={onOpenOriginal}
      />,
    );
    expect(text('correction-banner')).toContain('коригираща декларация');
    expect(screen.queryByTestId('correction-notice')).toBeNull();
    fireEvent.click(screen.getByTestId('correction-original'));
    expect(onOpenOriginal).toHaveBeenCalledWith('c1');
  });
});

describe('correction section (PV20)', () => {
  it('starts the correction of a filed return and hands over the new case', async () => {
    replies['GET /api/v1/cases/c1/correction'] = { status: 200, body: state() };
    replies['POST /api/v1/cases/c1/corrections'] = { status: 201, body: correctionCase };
    const onStarted = vi.fn();
    renderDom(
      <CorrectionSection
        api={api()}
        theCase={filedCase}
        hasPreparation
        onStarted={onStarted}
        onChanged={vi.fn()}
        onContinue={vi.fn()}
        onOpenOriginal={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('correction-start')).toBeTruthy());
    fireEvent.click(screen.getByTestId('correction-start'));
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(correctionCase));
  });

  it('shows the refusal the server gives', async () => {
    replies['GET /api/v1/cases/c1/correction'] = { status: 200, body: state() };
    replies['POST /api/v1/cases/c1/corrections'] = {
      status: 409,
      body: { code: 'correction_already_open' },
    };
    renderDom(
      <CorrectionSection
        api={api()}
        theCase={filedCase}
        hasPreparation
        onStarted={vi.fn()}
        onChanged={vi.fn()}
        onContinue={vi.fn()}
        onOpenOriginal={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('correction-start')).toBeTruthy());
    fireEvent.click(screen.getByTestId('correction-start'));
    await waitFor(() =>
      expect(text('correction-error')).toBe('Вече има започната корекция на тази декларация.'),
    );
  });

  it('marks a prepared return filed at the version on screen', async () => {
    replies['POST /api/v1/cases/c1/mark-filed'] = { status: 200, body: filedCase };
    const onChanged = vi.fn();
    renderDom(
      <CorrectionSection
        api={api()}
        theCase={{ ...filedCase, status: 'prepared' }}
        hasPreparation
        onStarted={vi.fn()}
        onChanged={onChanged}
        onContinue={vi.fn()}
        onOpenOriginal={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId('correction-mark'));
    fireEvent.click(screen.getByTestId('correction-mark-confirm'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const call = calls.find((c) => c.key === 'POST /api/v1/cases/c1/mark-filed');
    expect(call?.ifMatch).toBe('"4"');
    expect(calls.some((c) => c.key.endsWith('/correction'))).toBe(false);
  });
});
