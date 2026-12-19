// @vitest-environment jsdom
import { cleanup, fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RunningTimerBar } from '../src/features/firm/components/RunningTimerBar';
import { TimeSettingsCard } from '../src/features/firm/components/TimeSettingsCard';
import { TimerCard } from '../src/features/firm/components/TimerControl';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import {
  clockText,
  elapsedNow,
  isOn,
  minutesOf,
  parseRate,
  timerProblemKey,
} from '../src/features/firm/model/timer';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me } from './firmFixtures';

const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

const JOB = '00000000-0000-4000-8000-0000000000b1';
const OTHER_JOB = '00000000-0000-4000-8000-0000000000b2';
const PERSON = '00000000-0000-4000-8000-0000000000a1';

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** Answers per `METHOD path`: a body, or `[status, body]`; anything else is a 404 (the flag is off). */
function bff(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push({
      method,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const answer = answers[`${method} ${path}`];
    if (answer === undefined) return new Response('{"code":"not_found"}', { status: 404 });
    if (Array.isArray(answer))
      return new Response(JSON.stringify(answer[1]), { status: answer[0] });
    if (answer === 204) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(answer), { status: 200 });
  });
  return calls;
}

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const text = (id: string) => dom.getByTestId(id).textContent ?? '';

const running = (over: Record<string, unknown> = {}) => ({
  timer: {
    jobId: JOB,
    billable: true,
    paused: false,
    startedAt: '2026-12-18T08:00:00Z',
    elapsedSeconds: 125,
    ...over,
  },
  serverTime: '2026-12-18T08:02:05Z',
});
const none = { timer: null, serverTime: '2026-12-18T08:00:00Z' };

beforeEach(() => {
  vi.useRealTimers();
  push.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const inFirm = (child: React.ReactElement) =>
  renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmProvider me={me()} api={fakeApi()}>
        {child}
      </FirmProvider>
    </PlatformProvider>,
  );

describe('timer model (AF24)', () => {
  it('shows a clock face under and over an hour, and counts on from the server reading while it runs', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(125)).toBe('2:05');
    expect(clockText(3725)).toBe('1:02:05');
    expect(minutesOf(125)).toBe(2);
    const timer = { billable: true, paused: false, startedAt: 'x', elapsedSeconds: 100 };
    expect(elapsedNow(timer, 1000, 4500)).toBe(103);
    expect(elapsedNow({ ...timer, paused: true }, 1000, 99000)).toBe(100);
    expect(elapsedNow(timer, 5000, 1000)).toBe(100);
  });

  it('knows its target, reads a typed rate and names a refusal', () => {
    expect(
      isOn(
        { billable: true, paused: false, startedAt: 'x', elapsedSeconds: 0, jobId: JOB },
        { jobId: JOB },
      ),
    ).toBe(true);
    expect(
      isOn(
        { billable: true, paused: false, startedAt: 'x', elapsedSeconds: 0, jobId: JOB },
        { jobId: OTHER_JOB },
      ),
    ).toBe(false);
    expect(isOn({ billable: true, paused: false, startedAt: 'x', elapsedSeconds: 0 }, {})).toBe(
      true,
    );
    expect(parseRate('80,5')).toBe(80.5);
    expect(parseRate(' 80.25 ')).toBe(80.25);
    expect(parseRate('')).toBeNull();
    expect(parseRate('80.256')).toBe('invalid');
    expect(parseRate('-1')).toBe('invalid');
    expect(parseRate('10001')).toBe('invalid');
    expect(parseRate('abc')).toBe('invalid');
    expect(timerProblemKey('record_locked')).toBe('firm.timer.error.record_locked');
    expect(timerProblemKey('something_else')).toBe('firm.timer.error.generic');
    expect(timerProblemKey(undefined)).toBe('firm.timer.error.generic');
  });
});

describe('the timer on a job (AF24)', () => {
  it('starts the timer on the job, shows the clock, pauses, resumes and stops into an entry', async () => {
    const calls = bff({
      'GET /api/firm/v1/timer': none,
      'POST /api/firm/v1/timer/start': running(),
      'POST /api/firm/v1/timer/pause': running({ paused: true }),
      'POST /api/firm/v1/timer/resume': running(),
      'POST /api/firm/v1/timer/stop': { entry: null, minutes: 15 },
    });
    const logged = vi.fn();
    inFirm(<TimerCard target={{ jobId: JOB }} onLogged={logged} />);
    await waitFor(() => dom.getByTestId('timer-start'));
    click('timer-start');
    await waitFor(() => dom.getByTestId('timer-clock'));
    expect(calls.find((c) => c.path.endsWith('/timer/start'))?.body).toEqual({ jobId: JOB });
    expect(text('timer-clock')).toBe('2:05');
    expect(text('timer-status')).toBeTruthy();

    click('timer-pause');
    await waitFor(() => dom.getByTestId('timer-resume'));
    expect(text('timer-clock')).toBe('2:05');
    click('timer-resume');
    await waitFor(() => dom.getByTestId('timer-pause'));

    click('timer-stop');
    await waitFor(() => dom.getByTestId('timer-start'));
    expect(logged).toHaveBeenCalled();
    expect(text('timer-status')).toContain('15');
  });

  it('offers a start on this job while another timer runs, and says it stops the other', async () => {
    bff({ 'GET /api/firm/v1/timer': running({ jobId: OTHER_JOB }) });
    inFirm(<TimerCard target={{ jobId: JOB }} />);
    await waitFor(() => dom.getByTestId('timer-start'));
    expect(text('timer-elsewhere')).toContain('2:05');
    expect(dom.queryByTestId('timer-clock')).toBeNull();
  });

  it('shows nothing at all while time tracking is off for the firm', async () => {
    const calls = bff({});
    inFirm(<TimerCard target={{ jobId: JOB }} />);
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 30));
    expect(dom.queryByTestId('timer-card')).toBeNull();
    expect(dom.queryByTestId('timer-start')).toBeNull();
  });

  it('keeps the timer and says why when the week is locked', async () => {
    bff({
      'GET /api/firm/v1/timer': running(),
      'POST /api/firm/v1/timer/stop': [409, { code: 'record_locked' }],
    });
    inFirm(<TimerCard target={{ jobId: JOB }} />);
    await waitFor(() => dom.getByTestId('timer-stop'));
    click('timer-stop');
    await waitFor(() => expect(text('timer-status')).toContain('заключени'));
    expect(dom.getByTestId('timer-clock')).toBeTruthy();
  });

  it('counts the clock on every second while it runs', async () => {
    bff({ 'GET /api/firm/v1/timer': running({ elapsedSeconds: 59 }) });
    inFirm(<TimerCard target={{ jobId: JOB }} />);
    await waitFor(() => dom.getByTestId('timer-clock'));
    expect(text('timer-clock')).toBe('0:59');
    await waitFor(() => expect(text('timer-clock')).toBe('1:00'), { timeout: 3000 });
  });
});

describe('the running-timer bar of the shell (AF24)', () => {
  it('is there on every screen while a timer exists, with pause, stop and a way to open the job', async () => {
    bff({
      'GET /api/firm/v1/timer': running(),
      'POST /api/firm/v1/timer/pause': running({ paused: true }),
      'POST /api/firm/v1/timer/stop': { entry: null, minutes: 30 },
    });
    inFirm(<RunningTimerBar />);
    await waitFor(() => dom.getByTestId('running-timer'));
    expect(text('running-timer-clock')).toBe('2:05');
    click('running-timer-open');
    expect(push).toHaveBeenCalledWith(`/firm/record/jobs/${JOB}`);
    click('running-timer-toggle');
    await waitFor(() => expect(text('running-timer-clock')).toContain('2:05 ('));
    click('running-timer-stop');
    await waitFor(() => expect(dom.queryByTestId('running-timer')).toBeNull());
  });

  it('is not there without a timer, or while the firm has time tracking off', async () => {
    bff({ 'GET /api/firm/v1/timer': none });
    inFirm(<RunningTimerBar />);
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 50));
    expect(dom.queryByTestId('running-timer')).toBeNull();
    cleanup();
    bff({});
    inFirm(<RunningTimerBar />);
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 50));
    expect(dom.queryByTestId('running-timer')).toBeNull();
  });
});

const settings = (over: Record<string, unknown> = {}) => ({
  roundingMinutes: 15,
  roundingMode: 'up',
  currency: 'EUR',
  canManage: true,
  members: [{ memberId: PERSON, billableRate: '80.00', costRate: '30.00' }],
  services: [{ serviceKey: 'vat', billableRate: '70.00', billable: true }],
  ...over,
});

describe('rounding and rates card (AF24)', () => {
  const people = [{ id: PERSON, name: 'Sample Member' }];

  it('shows the rates and sets rounding, a member’s rates and a service', async () => {
    const calls = bff({
      'GET /api/firm/v1/time-settings': settings(),
      'PUT /api/firm/v1/time-settings/rounding': 204,
      [`PUT /api/firm/v1/time-settings/members/${PERSON}`]: 204,
      'PUT /api/firm/v1/time-settings/services/vat': 204,
    });
    inFirm(<TimeSettingsCard people={people} />);
    await waitFor(() => dom.getByTestId('time-settings'));
    expect((dom.getByTestId(`rates-member-${PERSON}-billable`) as HTMLInputElement).value).toBe(
      '80.00',
    );
    expect((dom.getByTestId(`rates-member-${PERSON}-cost`) as HTMLInputElement).value).toBe(
      '30.00',
    );

    click('rounding-30');
    await waitFor(() =>
      expect(calls.find((c) => c.path.endsWith('/rounding'))?.body).toEqual({
        minutes: 30,
        mode: 'up',
      }),
    );
    click('rounding-mode-nearest');
    await waitFor(() =>
      expect(calls.filter((c) => c.path.endsWith('/rounding')).at(-1)?.body).toEqual({
        minutes: 15,
        mode: 'nearest',
      }),
    );

    type(`rates-member-${PERSON}-billable`, '85,5');
    type(`rates-member-${PERSON}-cost`, '');
    click(`rates-member-${PERSON}-save`);
    await waitFor(() =>
      expect(calls.find((c) => c.path.includes('/members/'))?.body).toEqual({
        billableRate: 85.5,
        costRate: null,
      }),
    );

    click('rates-service-vat-default');
    click('rates-service-vat-save');
    await waitFor(() =>
      expect(calls.find((c) => c.path.endsWith('/services/vat'))?.body).toEqual({
        billableRate: 70,
        billable: false,
      }),
    );
  });

  it('refuses a bad rate before asking the service, and shows the service’s refusal', async () => {
    const calls = bff({
      'GET /api/firm/v1/time-settings': settings(),
      [`PUT /api/firm/v1/time-settings/members/${PERSON}`]: [403, { code: 'permission_missing' }],
    });
    inFirm(<TimeSettingsCard people={people} />);
    await waitFor(() => dom.getByTestId('time-settings'));
    type(`rates-member-${PERSON}-billable`, '12.345');
    click(`rates-member-${PERSON}-save`);
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    type(`rates-member-${PERSON}-billable`, '12');
    click(`rates-member-${PERSON}-save`);
    await waitFor(() => dom.getByTestId('rates-problem'));
  });

  it('adds a service by key, and is hidden for a member who may not manage and while the flag is off', async () => {
    const calls = bff({
      'GET /api/firm/v1/time-settings': settings(),
      'PUT /api/firm/v1/time-settings/services/payroll': 204,
    });
    inFirm(<TimeSettingsCard people={people} />);
    await waitFor(() => dom.getByTestId('time-settings'));
    type('rates-service-new', 'Not valid');
    expect(dom.getByTestId('rates-service-add').getAttribute('aria-disabled')).toBe('true');
    type('rates-service-new', 'payroll');
    click('rates-service-add');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/services/payroll'))).toBe(true));
    cleanup();

    bff({
      'GET /api/firm/v1/time-settings': settings({
        canManage: false,
        members: [{ memberId: PERSON, billableRate: '80.00' }],
      }),
    });
    inFirm(<TimeSettingsCard people={people} />);
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 50));
    expect(dom.queryByTestId('time-settings')).toBeNull();
    cleanup();
    bff({});
    inFirm(<TimeSettingsCard people={people} />);
    // test-quality: allow-sleep proves an absence: no element appears that could be awaited, a short real wait lets the pending request finish
    await new Promise((r) => setTimeout(r, 50));
    expect(dom.queryByTestId('time-settings')).toBeNull();
  });
});
