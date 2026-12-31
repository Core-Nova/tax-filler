// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canDeleteReturn,
  isDeletableStatus,
} from '../src/features/caseDeletion/model/caseDeletion';
import { HomeDeletion, ReviewDeletion } from '../src/features/caseDeletion';
import { setFlagOverride } from '../src/features/flags/useFlag';
import {
  getAnswerQueue,
  setAnswerQueue,
} from '../src/features/questionnaire/api/answerQueueInstance';
import { AnswerQueue } from '../src/features/questionnaire/model/answerQueue';
import { chooseCase, chosenCase } from '../src/features/questionnaire';
import type { CaseInfo } from '../src/interview/types';
import { createMemoryStore } from '../src/platform/keyValueStore';
import { messages } from '../src/i18n/messages';
import { useAuth } from '../src/providers';
import { renderDom } from './dom';

vi.mock('expo-router', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

const theCase: CaseInfo = {
  id: 'c1',
  taxYear: 2026,
  currency: 'EUR',
  status: 'prepared',
  version: 3,
};

type Reply = { status: number; body?: unknown } | 'offline';
let replies: Record<string, Reply[]>;
let calls: { key: string; ifMatch: string | null }[];
let me: Record<string, unknown>;

/** Answers are used in order; the last one stays. */
function nextReply(key: string): Reply {
  const list = replies[key];
  const reply = list && list.length > 1 ? list.shift() : list?.[0];
  return reply ?? { status: 404, body: { code: 'not_found' } };
}

function fakeFetch(url: string, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? 'GET';
  const key = `${method} ${new URL(url, 'http://localhost').pathname}`;
  calls.push({ key, ifMatch: new Headers(init?.headers).get('if-match') });
  const r = key === 'GET /api/v1/me' ? { status: 200, body: me } : nextReply(key);
  if (r === 'offline') return Promise.reject(new TypeError('offline'));
  return Promise.resolve(
    new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    }),
  );
}

beforeEach(() => {
  calls = [];
  me = { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' };
  replies = {
    'GET /api/v1/cases/c1': [{ status: 200, body: theCase }],
    'GET /api/v1/cases/c1/review': [{ status: 200, body: { preparation: { id: 'p1' } } }],
    'DELETE /api/v1/cases/c1': [{ status: 204 }],
  };
  vi.stubGlobal('fetch', fakeFetch);
  setAnswerQueue(new AnswerQueue(createMemoryStore()));
  setFlagOverride('privacy.draft_delete', true);
});

afterEach(() => {
  setFlagOverride('privacy.draft_delete', undefined);
  setAnswerQueue(undefined);
});

/** Shows up once the session is read and says the person acts for a client, so "nothing drawn" means something. */
function ActingProbe() {
  const { state } = useAuth();
  return state.status === 'signedIn' && state.me.acting ? (
    <span data-testid="acting-probe" />
  ) : null;
}

const deletes = () => calls.filter((c) => c.key === 'DELETE /api/v1/cases/c1');

async function openStep(onDeleted = vi.fn(), over: Partial<CaseInfo> = {}) {
  renderDom(<ReviewDeletion theCase={{ ...theCase, ...over }} onDeleted={onDeleted} />);
  fireEvent.click(await screen.findByTestId('delete-return'));
  await screen.findByTestId('delete-return-step');
  return onDeleted;
}

const keys = (lang: 'bg' | 'en') =>
  Object.keys(messages[lang]).filter((k) => k.startsWith('caseDeletion.'));

describe('which returns may be deleted (V49)', () => {
  it('offers the drafts and prepared states only', () => {
    for (const s of [
      'in_progress',
      'ready_for_review',
      'prepared',
      'awaiting_client_approval',
      'abandoned',
    ])
      expect(isDeletableStatus(s)).toBe(true);
    for (const s of ['approved', 'filing', 'filed', 'correcting', 'closed'])
      expect(isDeletableStatus(s)).toBe(false);
  });

  it('needs the flag and the person themselves', () => {
    const status = 'prepared';
    expect(canDeleteReturn({ flagOn: true, acting: false, status })).toBe(true);
    expect(canDeleteReturn({ flagOn: false, acting: false, status })).toBe(false);
    expect(canDeleteReturn({ flagOn: true, acting: true, status })).toBe(false);
  });

  it('has every text in both languages', () => {
    expect(keys('bg').length).toBeGreaterThan(10);
    expect(keys('en')).toEqual(keys('bg'));
  });
});

describe('delete this return', () => {
  it('draws nothing with the flag off', () => {
    setFlagOverride('privacy.draft_delete', false);
    renderDom(<HomeDeletion cases={[theCase]} focus={null} />);
    expect(screen.queryByTestId('home-delete-returns')).toBeNull();
  });

  it('draws nothing for a filed return', () => {
    renderDom(<ReviewDeletion theCase={{ ...theCase, status: 'filed' }} onDeleted={vi.fn()} />);
    expect(screen.queryByTestId('delete-return')).toBeNull();
  });

  it('draws nothing while acting for a client', async () => {
    me = { ...me, acting: { kind: 'grant', grantId: 'g1' } };
    renderDom(
      <>
        <ReviewDeletion theCase={theCase} onDeleted={vi.fn()} />
        <ActingProbe />
      </>,
    );
    await screen.findByTestId('acting-probe');
    expect(screen.queryByTestId('delete-return')).toBeNull();
  });

  it('asks first, says what goes, offers the copy, and deletes only on the second step', async () => {
    const onDeleted = await openStep();
    expect(deletes()).toEqual([]);
    const step = screen.getByTestId('delete-return-step');
    expect(step.textContent).toContain('подготвеното копие');
    expect(screen.getByTestId('delete-return-filed').textContent).toContain('НАП');
    // the web offers the download, a phone says where to do it
    const copy =
      screen.queryByTestId('delete-return-download') ??
      screen.queryByTestId('delete-return-download-web');
    expect(copy).not.toBeNull();
    expect(document.activeElement).toBe(step);

    fireEvent.click(screen.getByTestId('delete-return-confirm-yes'));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deletes()).toEqual([{ key: 'DELETE /api/v1/cases/c1', ifMatch: '"3"' }]);
  });

  it('cancel closes the step, deletes nothing and returns focus to the button', async () => {
    await openStep();
    fireEvent.click(screen.getByTestId('delete-return-confirm-no'));
    const button = await screen.findByTestId('delete-return');
    await waitFor(() => {
      expect(document.activeElement).toBe(button);
    });
    expect(deletes()).toEqual([]);
  });

  it('forgets the queued answers and the chosen return of that case only', async () => {
    const queued = { userId: 'u1', key: 'S1', value: 'x', version: 1 };
    await getAnswerQueue().enqueue({ ...queued, caseId: 'c1' });
    await getAnswerQueue().enqueue({ ...queued, caseId: 'c2' });
    chooseCase('u1', 'c1');
    const onDeleted = await openStep();
    fireEvent.click(screen.getByTestId('delete-return-confirm-yes'));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect((await getAnswerQueue().all()).map((p) => p.caseId)).toEqual(['c2']);
    expect(chosenCase('u1')).toBeUndefined();
  });
});

describe('delete this return: when it does not go through at once', () => {
  it('a lost answer and a repeat that finds nothing counts as deleted', async () => {
    replies['DELETE /api/v1/cases/c1'] = [
      'offline',
      { status: 404, body: { code: 'case_not_found' } },
    ];
    const onDeleted = await openStep();
    fireEvent.click(screen.getByTestId('delete-return-confirm-yes'));
    await waitFor(
      () => {
        expect(onDeleted).toHaveBeenCalled();
      },
      { timeout: 5000 },
    );
    expect(deletes()).toHaveLength(2);
  });

  it('a changed version reloads and asks again, then deletes at the new one', async () => {
    replies['GET /api/v1/cases/c1'] = [
      { status: 200, body: theCase },
      { status: 200, body: { ...theCase, version: 4 } },
    ];
    replies['DELETE /api/v1/cases/c1'] = [
      { status: 409, body: { code: 'case_changed' } },
      { status: 204 },
    ];
    const onDeleted = await openStep();
    fireEvent.click(screen.getByTestId('delete-return-confirm-yes'));
    const error = await screen.findByTestId('delete-return-error');
    expect(error.textContent).toContain('потвърди отново');
    expect(onDeleted).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('delete-return-confirm-yes'));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deletes().map((c) => c.ifMatch)).toEqual(['"3"', '"4"']);
  });

  it.each([
    ['case_held_by_workspace', 'счетоводител'],
    ['case_not_deletable', 'вече не може'],
    ['audit_unavailable', 'Нищо не е изтрито'],
  ])('says what %s means and keeps the step', async (code, words) => {
    const status = code === 'audit_unavailable' ? 503 : 409;
    replies['DELETE /api/v1/cases/c1'] = [{ status, body: { code } }];
    const onDeleted = await openStep();
    fireEvent.click(screen.getByTestId('delete-return-confirm-yes'));
    const error = await screen.findByTestId('delete-return-error', {}, { timeout: 5000 });
    expect(error.textContent).toContain(words);
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('lists one button per deletable return on Home, named by year', async () => {
    renderDom(
      <HomeDeletion
        cases={[
          { ...theCase, id: 'c1', status: 'abandoned' },
          { ...theCase, id: 'c2', taxYear: 2025, status: 'filed' },
        ]}
        focus={null}
      />,
    );
    expect((await screen.findByTestId('delete-return-2026')).textContent).toContain('2026');
    expect(screen.queryByTestId('delete-return-2025')).toBeNull();
  });
});
