import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type FunnelStep,
  buildCsv,
  defaultRange,
  funnelRows,
  monthRange,
  validateRange,
} from '../src/features/usage/model/usage';
import { type Handler, type Recorded, mockFetch, renderApp, signedInAs } from './helpers';

vi.mock('../src/features/session/api/navigation', () => ({ goTo: vi.fn() }));

const SLOW = { timeout: 4000 };

let summary: unknown;
let days: { day: string; metrics: Record<string, number> }[];
let steps: { step: string; count: number }[];
let failWith: number | undefined;
let calls: Recorded[] = [];

const usageApi: Handler = (url) => {
  if (!url.startsWith('/api/admin/usage/')) return undefined;
  if (failWith) return { status: failWith, body: { code: 'range_too_long' } };
  if (url.startsWith('/api/admin/usage/summary')) return { status: 200, body: summary };
  if (url.startsWith('/api/admin/usage/daily')) return { status: 200, body: { days } };
  return { status: 200, body: { steps } };
};

const FUNNEL: FunnelStep[] = [
  { step: 'signups', count: 200 },
  { step: 'verified', count: 150 },
  { step: 'first_answers', count: 75 },
  { step: 'documents_started', count: 30 },
  { step: 'review_opened', count: 0 },
  { step: 'prepared', count: 0 },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 16, 12) });
  failWith = undefined;
  summary = {
    periods: {
      today: { signups: 3, scans_read: 1, scans_failed: 1 },
      '7d': { signups: 20, verified: 15, scans_read: 5, scans_needs_review: 2, scans_failed: 1 },
      '30d': { signups: 1234, cases_started: 80, emails_sent: 500, emails_failed: 4 },
    },
  };
  days = [
    {
      day: '2026-11-01',
      metrics: {
        signups: 2,
        cases_started: 1,
        scans_read: 6,
        scans_needs_review: 3,
        scans_failed: 1,
      },
    },
    { day: '2026-11-02', metrics: { signups: 5, fields_confirmed: 40, fields_corrected: 10 } },
  ];
  steps = FUNNEL;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function start(role: string, path: string) {
  calls = mockFetch(signedInAs(role), usageApi);
  return renderApp(path);
}

/** One period of product analytics as admin-service sends it (OP03). */
function period(pageviews: number, visitors: number) {
  return {
    pageviews,
    visitors,
    topRoutes: [
      { route: '/cases/[id]', views: 1200 },
      { route: '(other)', views: 7 },
    ],
  };
}

function usageCalls(): Recorded[] {
  return calls.filter((c) => c.url.startsWith('/api/admin/usage'));
}

describe('model', () => {
  it('validates the range like the BFF', () => {
    expect(validateRange('2026-11-10', '2026-11-01', '')).toMatch(/before the start/);
    expect(validateRange('2025-01-01', '2026-01-02', '')).toMatch(/at most 366/);
    expect(validateRange('2025-01-01', '2026-01-01', '')).toBeNull();
    expect(validateRange('', '2026-01-01', '')).toMatch(/both dates/);
    expect(validateRange('2026-01-01', '2026-01-02', '1999')).toMatch(/tax year/);
  });

  it('defaults to the last 30 days and finds month ends', () => {
    expect(defaultRange(new Date(2026, 10, 16))).toEqual({ from: '2026-10-18', to: '2026-11-16' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('x')).toBeNull();
  });

  it('computes funnel widths and shares', () => {
    const rows = funnelRows(FUNNEL);
    expect(rows.map((r) => r.width)).toEqual([100, 75, 37.5, 15, 0, 0]);
    expect(rows.map((r) => r.ofPrevious)).toEqual(['', '75%', '50%', '40%', '0%', '–']);
  });
});

describe('Overview', () => {
  it('shows tiles with today, 7d and 30d for ANALYST', async () => {
    start('ANALYST', '/');
    const tile = await screen.findByTestId('tile-signups', {}, SLOW);
    expect(within(tile).getByLabelText('Sign-ups today').textContent).toBe('3');
    expect(tile.textContent).toContain('7d: 20');
    expect(tile.textContent).toContain('30d: 1,234');
    expect(screen.getByTestId('tile-scanned').textContent).toContain('7d: 8');
    expect(screen.getByTestId('tile-failed').textContent).toContain('30d: 4');
    expect(screen.queryByText(/error rate/i)).toBeNull();
  });

  it('does not ask SUPPORT for usage numbers', async () => {
    start('SUPPORT', '/');
    await screen.findByRole('heading', { name: 'Overview' }, SLOW);
    expect(screen.queryByTestId('tile-signups')).toBeNull();
    expect(usageCalls()).toHaveLength(0);
  });

  it('says so when everything is zero', async () => {
    summary = { periods: { today: {}, '7d': {}, '30d': {} } };
    start('ADMIN', '/');
    expect(await screen.findByText('No activity in this period.', {}, SLOW)).toBeTruthy();
  });

  it('shows an error', async () => {
    failWith = 500;
    start('ADMIN', '/');
    expect(await screen.findByRole('alert', {}, SLOW)).toBeTruthy();
  });
});

describe('Usage', () => {
  it('is closed to SUPPORT', async () => {
    start('SUPPORT', '/usage');
    expect(await screen.findByText('Your role cannot open this section.', {}, SLOW)).toBeTruthy();
    expect(usageCalls()).toHaveLength(0);
  });

  it('asks for the last 30 days and draws funnel, scanner and corrections', async () => {
    start('ANALYST', '/usage');
    const bar = await screen.findByTestId('funnel-bar-first_answers', {}, SLOW);
    expect(bar.style.width).toBe('37.5%');
    expect(screen.getByTestId('funnel-bar-verified').style.width).toBe('75%');
    expect(screen.getByTestId('funnel-verified').textContent).toContain('75% of previous step');
    expect(screen.getByTestId('scan-scans_read').textContent).toContain('60%');
    expect(screen.getByTestId('scan-scans_failed').textContent).toContain('10%');
    expect(screen.getByTestId('corrections').textContent).toContain('(25%)');
    expect(screen.getByRole('img', { name: /Daily sign-ups and returns started/ })).toBeTruthy();
    const daily = usageCalls().find((c) => c.url.startsWith('/api/admin/usage/daily'));
    expect(daily?.url).toBe('/api/admin/usage/daily?from=2026-10-18&to=2026-11-16');
  });

  it('sends the tax year', async () => {
    start('ANALYST', '/usage');
    await screen.findByTestId('funnel-bar-signups', {}, SLOW);
    fireEvent.change(screen.getByLabelText('Tax year (optional)'), { target: { value: '2025' } });
    await waitFor(
      () =>
        expect(
          usageCalls().some(
            (c) => c.url.startsWith('/api/admin/usage/funnel') && c.url.endsWith('&taxYear=2025'),
          ),
        ).toBe(true),
      SLOW,
    );
  });

  it('refuses an end before the start and a range over 366 days without calling', async () => {
    start('ANALYST', '/usage');
    await screen.findByTestId('funnel-bar-signups', {}, SLOW);
    const before = usageCalls().length;
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-10-01' } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/before the start/);
    expect(screen.queryByTestId('funnel-bar-signups')).toBeNull();
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-11-16' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-01-01' } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/at most 366/);
    expect(usageCalls().filter((c) => c.url.includes('from=2025-01-01'))).toHaveLength(0);
    expect(usageCalls().filter((c) => c.url.includes('to=2026-10-01'))).toHaveLength(0);
    expect(usageCalls().length).toBeGreaterThanOrEqual(before);
  });

  it('says so when there is no activity', async () => {
    days = [{ day: '2026-11-01', metrics: {} }];
    steps = FUNNEL.map((s) => ({ ...s, count: 0 }));
    start('ADMIN', '/usage');
    expect(await screen.findByText('No activity in this period.', {}, SLOW)).toBeTruthy();
  });

  it('shows the problem in words', async () => {
    failWith = 400;
    start('ADMIN', '/usage');
    expect((await screen.findByRole('alert', {}, SLOW)).textContent).toMatch(/at most 366/);
  });

  it.each([
    ['missing', undefined],
    ['off', { status: 'off', periods: {} }],
  ])('says the analytics source is unavailable when analytics are %s', async (_, analytics) => {
    summary = { ...(summary as object), analytics };
    start('ANALYST', '/usage');
    const note = await screen.findByTestId('analytics-unavailable', {}, SLOW);
    expect(note.textContent).toMatch(/source unavailable: it is not set up or is switched off/);
    expect(await screen.findByTestId('funnel-bar-signups', {}, SLOW)).toBeTruthy();
  });

  it('says so when Umami did not answer and keeps the counters', async () => {
    summary = { ...(summary as object), analytics: { status: 'unavailable', periods: {} } };
    start('ANALYST', '/usage');
    const note = await screen.findByTestId('analytics-unavailable', {}, SLOW);
    expect(note.textContent).toMatch(/did not answer/);
    expect(await screen.findByTestId('funnel-bar-signups', {}, SLOW)).toBeTruthy();
  });

  it('shows page views, visitors and top route templates when available', async () => {
    summary = {
      ...(summary as object),
      analytics: {
        status: 'available',
        periods: { today: period(12, 5), '7d': period(80, 30), '30d': period(1500, 400) },
      },
    };
    start('ANALYST', '/usage');
    const views = await screen.findByTestId('analytics-pageviews', {}, SLOW);
    expect(views.textContent).toBe('Page views12801,500');
    expect(screen.getByTestId('analytics-visitors').textContent).toBe('Visitors (estimate)530400');
    expect(screen.getByTestId('route-/cases/[id]').textContent).toBe('/cases/[id]1,200');
    expect(screen.getByTestId('route-(other)').textContent).toContain('Other pages');
    expect(screen.queryByTestId('analytics-unavailable')).toBeNull();
  });
});

describe('Reports', () => {
  it('is closed to SUPPORT', async () => {
    start('SUPPORT', '/reports');
    expect(await screen.findByText('Your role cannot open this section.', {}, SLOW)).toBeTruthy();
  });

  it('sums the month and asks for its first and last day', async () => {
    start('ANALYST', '/reports');
    const table = await screen.findByRole('table', {}, SLOW);
    expect(within(table).getByRole('row', { name: /Sign-ups/ }).textContent).toContain('7');
    expect(within(table).getByRole('row', { name: /Fields corrected/ }).textContent).toContain(
      '10',
    );
    expect(usageCalls().find((c) => c.url.startsWith('/api/admin/usage/daily'))?.url).toBe(
      '/api/admin/usage/daily?from=2026-11-01&to=2026-11-30',
    );
  });

  it('builds the exact CSV text', () => {
    expect(buildCsv(days).split('\n').slice(0, 2).join('\n')).toBe(
      'day,signups,verified,cases_started,first_answers,documents_started,review_opened,prepared,' +
        'scans_read,scans_needs_review,scans_failed,proposals_confirmed,fields_confirmed,fields_corrected,' +
        'emails_sent,emails_failed\n2026-11-01,2,0,1,0,0,0,0,6,3,1,0,0,0,0,0',
    );
  });

  it('downloads taxfiller-usage-YYYY-MM.csv from the daily rows', async () => {
    let blob: Blob | undefined;
    const create = vi.fn((b: Blob) => {
      blob = b;
      return 'blob:x';
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    let name = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      name = this.download;
    });
    start('ADMIN', '/reports');
    const button = await screen.findByRole('button', { name: 'Download CSV' }, SLOW);
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false), SLOW);
    fireEvent.click(button);
    expect(name).toBe('taxfiller-usage-2026-11.csv');
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob as Blob);
    });
    expect(text).toBe(buildCsv(days));
    click.mockRestore();
  });

  it('says so when the month is empty', async () => {
    days = [{ day: '2026-11-01', metrics: {} }];
    start('ADMIN', '/reports');
    expect(await screen.findByText('No activity in this period.', {}, SLOW)).toBeTruthy();
  });

  it('shows an error', async () => {
    failWith = 500;
    start('ADMIN', '/reports');
    expect(await screen.findByRole('alert', {}, SLOW)).toBeTruthy();
  });
});
