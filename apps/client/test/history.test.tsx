// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { CaseTimeline } from '@taxfiller/api-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryScreen } from '../src/features/history/components/HistoryScreen';
import {
  answerText,
  defaultSelection,
  pairOf,
  pointsOf,
  restoreTarget,
  toggleSelection,
} from '../src/features/history/model/history';
import { messages } from '../src/i18n/messages';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useFocusEffect: () => undefined }));

const entry = (seq: number, caseVersion: number, extra: Record<string, unknown> = {}) => ({
  seq,
  kind: 'answer_set' as const,
  at: `2026-12-0${seq}T10:00:00Z`,
  caseVersion,
  subject: `Q${seq}`,
  actorRole: 'owner' as const,
  ...extra,
});

const timeline = (extra: Partial<CaseTimeline> = {}): CaseTimeline => ({
  caseVersion: 3,
  complete: true,
  entries: [
    entry(1, 1),
    entry(2, 2, { actorRole: 'delegate' }),
    entry(3, 3),
    entry(4, 3, {
      kind: 'status_changed',
      subject: 'status',
      statusFrom: 'approved',
      statusTo: 'in_progress',
    }),
  ],
  ...extra,
});

const comparison = (from: number, to: number, extra: Record<string, unknown> = {}) => ({
  from,
  to,
  complete: true,
  answers: [{ key: 'Q3', change: 'changed', before: 'a', after: 'b' }],
  formRows: [
    {
      code: 'main.IV.result',
      label: { bg: 'Резултат', en: 'Result' },
      change: 'changed',
      before: '10.00',
      after: '12.50',
    },
  ],
  versionsWithoutComputation: [],
  ...extra,
});

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply>;
let calls: { key: string; body: unknown; ifMatch: string | null }[];

beforeEach(() => {
  calls = [];
  router.replace.mockClear();
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'POST /api/v1/cases': {
      status: 200,
      body: { id: 'c1', taxYear: 2026, currency: 'EUR', status: 'in_progress', version: 3 },
    },
    'GET /api/v1/cases/c1/history': { status: 200, body: timeline() },
    'GET /api/v1/cases/c1/versions/2/compare/3': { status: 200, body: comparison(2, 3) },
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    const headers = new Headers(init?.headers);
    calls.push({
      key,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      ifMatch: headers.get('if-match'),
    });
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  });
});

const text = (id: string) => screen.getByTestId(id).textContent ?? '';
const called = (key: string) => calls.filter((c) => c.key === key);

describe('history model (PV19)', () => {
  it('groups the timeline by version, newest first, with the start and the current version', () => {
    const points = pointsOf(timeline());
    expect(points.map((p) => p.version)).toEqual([3, 2, 1, 0]);
    expect(points[0]?.entries).toHaveLength(2);
    expect(points[0]?.at).toBe('2026-12-04T10:00:00Z');
    expect(points[3]?.at).toBeUndefined();
    expect(
      pointsOf({ caseVersion: 5, complete: false, entries: [] }).map((p) => p.version),
    ).toEqual([5, 0]);
    expect(defaultSelection(points)).toEqual([2, 3]);
    expect(defaultSelection(pointsOf({ caseVersion: 0, complete: true, entries: [] }))).toEqual([]);
  });

  it('picks at most two versions, compares the earlier against the later and restores the earlier', () => {
    expect(toggleSelection([2, 3], 3)).toEqual([2]);
    expect(toggleSelection([2, 3], 0)).toEqual([3, 0]);
    expect(pairOf([3, 0])).toEqual({ from: 0, to: 3 });
    expect(pairOf([3])).toBeUndefined();
    expect(restoreTarget({ from: 1, to: 3 }, timeline())).toBe(1);
    expect(restoreTarget({ from: 1, to: 3 }, timeline({ complete: false }))).toBeUndefined();
    expect(restoreTarget(undefined, timeline())).toBeUndefined();
  });

  it('shows an answer as one line whatever its shape', () => {
    expect(answerText('text', 'Да', 'Не')).toBe('text');
    expect(answerText(true, 'Да', 'Не')).toBe('Да');
    expect(answerText(['a', 'b'], 'Да', 'Не')).toBe('a, b');
    expect(answerText({ amount: '10.00', eik: '1' }, 'Да', 'Не')).toBe('amount: 10.00; eik: 1');
    expect(answerText(undefined, 'Да', 'Не')).toBe('—');
  });

  it('has every kind, role and status of the contract in both languages', () => {
    const kinds = [
      'answer_set',
      'answer_cleared',
      'answer_obsoleted',
      'details_changed',
      'document_confirmed',
      'document_removed',
      'status_changed',
      'computation_stored',
      'document_requested',
      'document_request_cancelled',
      'document_request_item_dismissed',
      'version_restored',
      'correction_started',
    ];
    for (const lang of ['bg', 'en'] as const) {
      const keys = Object.keys(messages[lang]);
      for (const k of kinds) expect(keys).toContain(`history.kind.${k}`);
      for (const r of ['owner', 'delegate', 'staff', 'system'])
        expect(keys).toContain(`history.role.${r}`);
      for (const c of ['nothing_to_restore', 'history_incomplete', 'version_not_found']) {
        expect(keys).toContain(`error.${c}`);
      }
    }
  });
});

describe('history screen (PV19)', () => {
  it('shows the timeline with roles and compares the last two versions by answer and form row', async () => {
    renderDom(<HistoryScreen />);
    await waitFor(() => expect(screen.getByTestId('diff')).toBeTruthy());
    expect(text('history-title')).toBe('История на промените');
    expect(text('entry-2')).toContain('Счетоводител');
    expect(text('entry-4')).toContain('в процес');
    expect(text('diff-title')).toBe('Версия 2 спрямо версия 3');
    expect(text('diff-answer-Q3')).toContain('a→b');
    expect(text('diff-row-main.IV.result')).toContain('Резултат');
    expect(text('diff-row-main.IV.result')).toContain('12.50');
    expect(screen.getByTestId('point-3').getAttribute('aria-checked')).toBe('true');
    expect(text('restore')).toBe('Възстанови версия 2');
  });

  it('compares the two versions picked and says when form rows were never calculated', async () => {
    replies['GET /api/v1/cases/c1/versions/0/compare/3'] = {
      status: 200,
      body: comparison(0, 3, { formRows: undefined, versionsWithoutComputation: [0], answers: [] }),
    };
    renderDom(<HistoryScreen />);
    await waitFor(() => expect(screen.getByTestId('diff')).toBeTruthy());
    fireEvent.click(screen.getByTestId('point-0'));
    await waitFor(() => expect(text('diff-title')).toBe('Версия 0 спрямо версия 3'));
    expect(text('diff-rows-unavailable')).toContain('версия 0');
    expect(screen.getByTestId('diff-answers-none')).toBeTruthy();
    fireEvent.click(screen.getByTestId('point-3'));
    await waitFor(() => expect(screen.queryByTestId('diff')).toBeNull());
    expect(screen.queryByTestId('restore')).toBeNull();
  });

  it('restores only after the confirm step, with the version on screen as If-Match, then loads again', async () => {
    replies['POST /api/v1/cases/c1/restore'] = {
      status: 200,
      body: {
        case: { id: 'c1', taxYear: 2026, currency: 'EUR', status: 'in_progress', version: 4 },
        fromVersion: 2,
        changed: 1,
      },
    };
    renderDom(<HistoryScreen />);
    await waitFor(() => expect(screen.getByTestId('restore')).toBeTruthy());
    fireEvent.click(screen.getByTestId('restore'));
    expect(text('restore-confirm')).toContain('нищо не се изтрива');
    expect(called('POST /api/v1/cases/c1/restore')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('restore-no'));
    expect(screen.queryByTestId('restore-confirm')).toBeNull();

    replies['GET /api/v1/cases/c1/history'] = {
      status: 200,
      body: timeline({
        caseVersion: 4,
        entries: [...timeline().entries, entry(5, 4, { kind: 'version_restored', subject: '2' })],
      }),
    };
    replies['GET /api/v1/cases/c1/versions/3/compare/4'] = { status: 200, body: comparison(3, 4) };
    fireEvent.click(screen.getByTestId('restore'));
    fireEvent.click(screen.getByTestId('restore-yes'));
    await waitFor(() => expect(text('restore-done')).toContain('Версия 2 е възстановена'));
    const [post] = called('POST /api/v1/cases/c1/restore');
    expect(post?.body).toEqual({ version: 2 });
    expect(post?.ifMatch).toBe('"3"');
    await waitFor(() => expect(text('diff-title')).toBe('Версия 3 спрямо версия 4'));
    expect(text('entry-5')).toContain('Възстановена по-ранна версия');
  });

  it('says why a restore was refused and hides restore when the history is incomplete', async () => {
    replies['POST /api/v1/cases/c1/restore'] = {
      status: 409,
      body: { code: 'nothing_to_restore' },
    };
    const view = renderDom(<HistoryScreen />);
    await waitFor(() => expect(screen.getByTestId('restore')).toBeTruthy());
    fireEvent.click(screen.getByTestId('restore'));
    fireEvent.click(screen.getByTestId('restore-yes'));
    await waitFor(() =>
      expect(text('restore-error')).toBe('Тази версия има същите отговори като сега.'),
    );
    view.unmount();

    replies['GET /api/v1/cases/c1/history'] = { status: 200, body: timeline({ complete: false }) };
    renderDom(<HistoryScreen />);
    await waitFor(() => expect(screen.getByTestId('history-incomplete')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('diff')).toBeTruthy());
    expect(screen.queryByTestId('restore')).toBeNull();
  });

  it('offers to try again when the history does not load', async () => {
    replies['GET /api/v1/cases/c1/history'] = { status: 502, body: { code: 'upstream_error' } };
    renderDom(<HistoryScreen />);
    await waitFor(() => expect(screen.getByTestId('history-error')).toBeTruthy());
    replies['GET /api/v1/cases/c1/history'] = { status: 200, body: timeline() };
    fireEvent.click(screen.getByTestId('history-retry'));
    await waitFor(() => expect(screen.getByTestId('diff')).toBeTruthy());
  });
});
