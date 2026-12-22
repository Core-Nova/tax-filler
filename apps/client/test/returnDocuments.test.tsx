// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ApiError } from '../src/api/client';
import { setFlagOverride } from '../src/features/flags/useFlag';
import {
  ReturnDocuments,
  ReturnDocumentsApiContext,
  type ReturnDocumentsApi,
} from '../src/features/returnDocuments';
import { DocumentsScreen } from '../src/features/portal/components/DocumentsScreen';
import type { ChecklistUpload } from '../src/features/portal/components/RequestChecklist';
import {
  laterProblem,
  lastLaterDay,
  problemKey,
  stateOf,
  type ReturnLine,
  type ReturnRequest,
} from '../src/features/returnDocuments/model/returnDocuments';
import { fakePortalApi, renderPortal } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

// Only the date is fixed, so a test gives the same result at any hour; timers stay real.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));

const click = (id: string) => {
  fireEvent.click(dom.getByTestId(id));
};
const type = (id: string, value: string) => {
  fireEvent.change(dom.getByTestId(id), { target: { value } });
};
const problem = (status: number, code: string) => new ApiError(status, code);

const line = (id: string, over: Partial<ReturnLine> = {}): ReturnLine => ({
  id,
  title: `Line ${id}`,
  required: true,
  received: false,
  state: 'needed',
  ...over,
});
const request = (lines: ReturnLine[], over: Partial<ReturnRequest> = {}): ReturnRequest => ({
  id: 'req-1',
  clientId: 'client-1',
  title: 'Return 2026',
  status: 'sent',
  progress: { received: 0, required: lines.length },
  lines,
  version: 7,
  kind: 'return',
  ...over,
});

type Mocks = { [K in keyof ReturnDocumentsApi]: Mock };
function fakeApi(items: ReturnRequest[], over: Partial<Mocks> = {}): Mocks {
  return {
    list: vi.fn().mockResolvedValue({ items }),
    dontHave: vi.fn().mockResolvedValue(items[0]),
    later: vi.fn().mockResolvedValue(items[0]),
    reopen: vi.fn().mockResolvedValue(items[0]),
    ask: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

const upload = (over: Partial<ChecklistUpload> = {}): ChecklistUpload => ({
  states: {},
  canCamera: true,
  canFile: true,
  onCamera: vi.fn(),
  onFile: vi.fn(),
  ...over,
});

function show(api: Mocks, up: ChecklistUpload = upload(), tick = 0) {
  return renderPortal(
    createElement(
      ReturnDocumentsApiContext.Provider,
      { value: api },
      createElement(ReturnDocuments, { upload: up, tick }),
    ),
    fakePortalApi(),
  );
}

function UploadHarness() {
  const [tick, setTick] = useState(0);
  return (
    <>
      <button
        type="button"
        data-testid="bump"
        onClick={() => {
          setTick((n) => n + 1);
        }}
      >
        bump
      </button>
      <ReturnDocuments upload={upload()} tick={tick} />
    </>
  );
}

beforeEach(() => {
  router.push.mockClear();
  setFlagOverride('portal.return_documents', true);
});
afterEach(() => {
  setFlagOverride('portal.return_documents', undefined);
});

const portal = () =>
  fakePortalApi({
    documents: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    home: vi.fn().mockResolvedValue({ todos: [] }),
  });

describe('the flag and the Documents tab', () => {
  it('on: the return list is read and shown in the Documents tab', async () => {
    const api = fakeApi([request([line('l1')])]);
    renderPortal(
      createElement(
        ReturnDocumentsApiContext.Provider,
        { value: api },
        createElement(DocumentsScreen),
      ),
      portal(),
    );
    await dom.findByTestId('rd-line-l1');
    expect(api.list).toHaveBeenCalled();
  });

  it('off: nothing of it is read or shown', async () => {
    setFlagOverride('portal.return_documents', false);
    const api = fakeApi([request([line('l1')])]);
    renderPortal(
      createElement(
        ReturnDocumentsApiContext.Provider,
        { value: api },
        createElement(DocumentsScreen),
      ),
      portal(),
    );
    await dom.findByTestId('documents-empty');
    expect(dom.queryByTestId('rd-list')).toBeNull();
    expect(api.list).not.toHaveBeenCalled();
  });
});

describe('the lines and their states', () => {
  it('shows the state, why, where and from when', async () => {
    const api = fakeApi([
      request([
        line('l1', {
          why: { bg: 'Защото', en: 'Because we declare it' },
          where: { bg: 'Откъде', en: 'From your bank' },
          availableFrom: '2027-01-15',
        }),
        line('l2', { state: 'accepted', received: true }),
        line('l3', { state: 'sent', received: true }),
        line('l4', { state: 'withdrawn' }),
      ]),
    ]);
    show(api);
    await dom.findByTestId('rd-line-l1');
    expect(dom.getByTestId('rd-state-l1').textContent).toBe('Още липсва');
    expect(dom.getByTestId('rd-line-l1').textContent).toContain('Защо ни трябва');
    expect(dom.getByTestId('rd-line-l1').textContent).toContain('15.01.2027');
    expect(dom.getByTestId('rd-state-l2').textContent).toContain('Приет');
    expect(dom.getByTestId('rd-state-l3').textContent).toContain('Изпратен');
    expect(dom.queryByTestId('file-l2')).toBeNull();
    expect(dom.queryByTestId('rd-ask-l4')).toBeNull();
  });

  it('a rejected file shows the firm reason and the line is open for a new upload', async () => {
    const api = fakeApi([
      request([
        line('l1', {
          state: 'rejected',
          rejectReason: { code: 'unreadable', note: 'Page 2 is cut off' },
        }),
      ]),
    ]);
    const up = upload();
    show(api, up);
    const reason = await dom.findByTestId('rd-rejected-l1');
    expect(reason.textContent).toContain('не се чете');
    expect(reason.textContent).toContain('Page 2 is cut off');
    expect(reason.getAttribute('role')).toBe('alert');
    click('file-l1');
    expect(up.onFile).toHaveBeenCalledWith('req-1', 'l1');
    click('camera-l1');
    expect(up.onCamera).toHaveBeenCalledWith('req-1', 'l1');
  });

  it('an upload in progress or failed is told under the line', async () => {
    const api = fakeApi([request([line('l1')])]);
    show(api, upload({ states: { l1: 'failed' } }));
    expect((await dom.findByTestId('upload-failed-l1')).getAttribute('role')).toBe('alert');
  });

  it('a state of her own answer shows her note and the day, with a way back', async () => {
    const api = fakeApi([
      request([
        line('l1', { state: 'dont_have', stateNote: 'Lost it' }),
        line('l2', { state: 'not_available_yet', availableFrom: '2027-03-01' }),
      ]),
    ]);
    show(api);
    await dom.findByTestId('rd-line-l1');
    expect(dom.getByTestId('rd-yournote-l1').textContent).toContain('Lost it');
    expect(dom.getByTestId('rd-until-text-l2').textContent).toContain('01.03.2027');
    expect(dom.queryByTestId('file-l1')).toBeNull();
    click('rd-reopen-l1');
    await waitFor(() => {
      expect(api.reopen).toHaveBeenCalledWith('req-1', 'l1', 7);
    });
    click('rd-reopen-l2');
    await waitFor(() => {
      expect(api.reopen).toHaveBeenCalledTimes(2);
    });
  });

  it('nothing is shown for an empty list or a 404, and a failure has a retry', async () => {
    show(fakeApi([]));
    await waitFor(() => {
      expect(dom.queryByTestId('rd-list')).toBeNull();
    });
  });

  it('a 404 shows nothing', async () => {
    const api = fakeApi([], { list: vi.fn().mockRejectedValue(problem(404, 'not_found')) });
    show(api);
    await waitFor(() => {
      expect(api.list).toHaveBeenCalled();
    });
    expect(dom.queryByTestId('rd-error')).toBeNull();
  });

  it('another failure shows an alert and "Try again" reads again', async () => {
    const list = vi
      .fn()
      .mockRejectedValueOnce(problem(502, 'bad_gateway'))
      .mockResolvedValue({ items: [request([line('l1')])] });
    show(fakeApi([], { list }));
    expect((await dom.findByTestId('rd-error')).getAttribute('role')).toBe('alert');
    click('rd-retry');
    await dom.findByTestId('rd-line-l1');
  });
});

describe('her moves on a line', () => {
  it("I don't have this: with a note, and without one", async () => {
    const api = fakeApi([request([line('l1'), line('l2')])]);
    show(api);
    await dom.findByTestId('rd-line-l1');
    click('rd-dont-l1');
    type('rd-note-l1', ' Sold the car ');
    click('rd-send-dont-l1');
    await waitFor(() => {
      expect(api.dontHave).toHaveBeenCalledWith('req-1', 'l1', 7, 'Sold the car');
    });
    click('rd-dont-l2');
    click('rd-send-dont-l2');
    await waitFor(() => {
      expect(api.dontHave).toHaveBeenLastCalledWith('req-1', 'l2', 7, '');
    });
  });

  it('Not available yet: a good day is sent, a bad one is refused before sending', async () => {
    const api = fakeApi([request([line('l1')])]);
    show(api);
    await dom.findByTestId('rd-line-l1');
    click('rd-later-l1');
    for (const [text, key] of [
      ['soon', 'Напиши истинска дата'],
      ['2027-02-30', 'Напиши истинска дата'],
      ['2026-12-19', 'след днешния'],
      ['2026-12-01', 'след днешния'],
      ['2027-12-20', '12 месеца'],
    ] as const) {
      type('rd-until-l1', text);
      click('rd-send-later-l1');
      expect(dom.getByTestId('rd-form-problem-l1').textContent).toContain(key);
      expect(dom.getByTestId('rd-form-problem-l1').getAttribute('role')).toBe('alert');
    }
    expect(api.later).not.toHaveBeenCalled();
    type('rd-until-l1', '2027-12-19');
    click('rd-send-later-l1');
    await waitFor(() => {
      expect(api.later).toHaveBeenCalledWith('req-1', 'l1', 7, '2027-12-19');
    });
  });

  it('Ask about this sends the question and opens the chat', async () => {
    const api = fakeApi([request([line('l1')])]);
    show(api);
    await dom.findByTestId('rd-line-l1');
    click('rd-ask-l1');
    click('rd-send-ask-l1');
    expect(dom.getByTestId('rd-form-problem-l1').textContent).toContain('Напиши въпроса');
    type('rd-question-l1', ' Where is it? ');
    click('rd-send-ask-l1');
    await waitFor(() => {
      expect(api.ask).toHaveBeenCalledWith('req-1', 'l1', 'Where is it?');
    });
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/portal/messages');
    });
  });

  it('a stale version is told plainly and the list is read again', async () => {
    const api = fakeApi([request([line('l1')])], {
      dontHave: vi.fn().mockRejectedValue(problem(409, 'record_changed')),
    });
    show(api);
    await dom.findByTestId('rd-line-l1');
    click('rd-dont-l1');
    click('rd-send-dont-l1');
    const alert = await dom.findByTestId('rd-error-l1');
    expect(alert.textContent).toContain('променила');
    expect(alert.getAttribute('role')).toBe('alert');
    await waitFor(() => {
      expect(api.list).toHaveBeenCalledTimes(2);
    });
  });

  it('another refusal is a plain error, and asking does not open the chat', async () => {
    const api = fakeApi([request([line('l1')])], {
      ask: vi.fn().mockRejectedValue(problem(503, 'audit_unavailable')),
    });
    show(api);
    await dom.findByTestId('rd-line-l1');
    click('rd-ask-l1');
    type('rd-question-l1', 'Hello');
    click('rd-send-ask-l1');
    expect((await dom.findByTestId('rd-error-l1')).textContent).toContain('Нещо не стана');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('Cancel closes the form', async () => {
    show(fakeApi([request([line('l1')])]));
    await dom.findByTestId('rd-line-l1');
    click('rd-dont-l1');
    click('rd-cancel-dont-l1');
    expect(dom.queryByTestId('rd-form-dont-l1')).toBeNull();
  });

  it('the list is read again after an upload', async () => {
    const api = fakeApi([request([line('l1')])]);
    renderPortal(
      createElement(
        ReturnDocumentsApiContext.Provider,
        { value: api },
        createElement(UploadHarness),
      ),
      fakePortalApi(),
    );
    await dom.findByTestId('rd-line-l1');
    click('bump');
    await waitFor(() => {
      expect(api.list).toHaveBeenCalledTimes(2);
    });
  });
});

describe('the model', () => {
  it('counts 12 months from today and checks a day', () => {
    expect(lastLaterDay('2026-12-19')).toBe(Date.UTC(2027, 11, 19));
    expect(laterProblem('2027-12-19', '2026-12-19')).toBeUndefined();
    expect(laterProblem('2027-12-20', '2026-12-19')).toBe('too_far');
    expect(laterProblem('2026-12-19', '2026-12-19')).toBe('past');
    expect(laterProblem('19.12.2027', '2026-12-19')).toBe('invalid_date');
  });

  it('reads a missing state from received, and an unknown error as generic', () => {
    expect(stateOf(line('x', { state: undefined, received: true }))).toBe('sent');
    expect(stateOf(line('x', { state: undefined }))).toBe('needed');
    expect(problemKey('weird')).toBe('portal.rd.err.generic');
    expect(problemKey('record_changed')).toBe('portal.rd.err.record_changed');
  });
});
