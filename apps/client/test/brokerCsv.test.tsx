// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DocumentsScreen from '../src/app/documents/index';
import {
  EMPTY_TALLY,
  addSlice,
  brokerFileProblem,
  BROKER_COLUMNS,
  issuesOf,
  slices,
} from '../src/features/documents/model/brokerCsv';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { PlatformProvider } from '../src/platform';
import { type FakePlatform, createFakePlatform, fakeFile } from '../src/platform/testing';
import { renderDom } from './dom';

vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
}));

const CASE = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
const DOC_A = '8b1d2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';
const DOC_B = '8b1d2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4e';
const CSV = 'trade_date,instrument,asset_kind,currency,proceeds,cost\r\n';

type Reply = { status: number; body?: unknown; text?: string };
let replies: Record<string, Reply>;
let calls: { key: string; body: unknown; type: string | undefined }[];

beforeEach(() => {
  calls = [];
  replies = {
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
    },
    'POST /api/v1/cases': { status: 201, body: { id: CASE } },
    [`GET /api/v1/cases/${CASE}/documents`]: {
      status: 200,
      body: { required: [], documents: [] },
    },
    [`POST /api/v1/cases/${CASE}/documents/broker-csv`]: {
      status: 201,
      body: {
        layout: 'neutral_csv_v1',
        docType: 'broker_statement',
        count: 2,
        created: 2,
        documents: [
          { documentId: DOC_A, row: 2 },
          { documentId: DOC_B, row: 3 },
        ],
      },
    },
    [`POST /api/v1/cases/${CASE}/proposals/confirm-many`]: {
      status: 200,
      body: { case: {}, confirmed: [DOC_A], alreadyConfirmed: [], waiting: [DOC_B], refused: [] },
    },
    'GET /api/v1/documents/broker-csv/template': { status: 200, text: CSV },
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const raw = init?.body;
    const body: unknown = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
    calls.push({ key, body, type: headers['content-type'] });
    const r = replies[key] ?? { status: 404, body: { code: 'not_found' } };
    if (r.text !== undefined) {
      return Promise.resolve(
        new Response(r.text, { status: r.status, headers: { 'content-type': 'text/csv' } }),
      );
    }
    return Promise.resolve(
      new Response(r.body === undefined ? null : JSON.stringify(r.body), {
        status: r.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
});
afterEach(() => {
  setFlagOverride('documents.broker_csv', undefined);
});

const called = (key: string) => calls.filter((c) => c.key === key);

function show(platform: FakePlatform) {
  renderDom(
    <PlatformProvider adapters={platform}>
      <DocumentsScreen />
    </PlatformProvider>,
  );
}

describe('broker CSV model (K19)', () => {
  it('checks the file before it is sent', () => {
    expect(brokerFileProblem({ name: 'trades.csv', type: '', size: 10 })).toBeNull();
    expect(brokerFileProblem({ name: 'trades.xlsx', type: 'application/x', size: 10 })).toBe(
      'type',
    );
    expect(brokerFileProblem({ name: 'trades.csv', type: 'text/csv', size: 0 })).toBe('empty');
    expect(brokerFileProblem({ name: 'a.csv', type: 'text/csv', size: 3 * 1024 * 1024 })).toBe(
      'size',
    );
  });

  it('keeps only row, column and code of each issue', () => {
    expect(
      issuesOf({
        issues: [{ row: 2, column: 'cost', code: 'invalid_amount', cell: 'x' }, { row: 'x' }],
      }),
    ).toEqual([{ row: 2, column: 'cost', code: 'invalid_amount' }]);
    expect(issuesOf(undefined)).toEqual([]);
  });

  it('slices and adds up the bulk confirm', () => {
    expect(slices(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']]);
    const tally = addSlice(EMPTY_TALLY, {
      case: {} as never,
      confirmed: ['a'],
      alreadyConfirmed: ['b'],
      waiting: ['c'],
      refused: [{ documentId: 'd', code: 'proposal_has_warnings' }],
    });
    expect(tally).toEqual({ confirmed: 2, waiting: ['c'], refused: 1 });
  });
});

describe('the broker CSV card on the documents screen (K19)', () => {
  it('is not there while the flag is off', async () => {
    show(createFakePlatform());
    await waitFor(() => {
      expect(screen.getByTestId('add-something-else')).toBeTruthy();
    });
    expect(screen.queryByTestId('broker-csv')).toBeNull();
  });

  it('sends the chosen file as text/csv and confirms what came back', async () => {
    setFlagOverride('documents.broker_csv', true);
    const platform = createFakePlatform();
    platform.next.pickedFile = fakeFile('trades.csv', CSV, 'text/csv');
    show(platform);
    fireEvent.click(await screen.findByTestId('broker-csv-pick'));
    await waitFor(() => {
      expect(screen.getByTestId('broker-csv-notice').textContent).toContain('2');
    });
    const [sent] = called(`POST /api/v1/cases/${CASE}/documents/broker-csv`);
    expect(sent?.type).toBe('text/csv');
    expect(sent?.body).toBeInstanceOf(Blob);

    fireEvent.click(screen.getByTestId('broker-csv-confirm'));
    await waitFor(() => {
      expect(called(`POST /api/v1/cases/${CASE}/proposals/confirm-many`)).toHaveLength(1);
    });
    expect(called(`POST /api/v1/cases/${CASE}/proposals/confirm-many`)[0]?.body).toEqual({
      documentIds: [DOC_A, DOC_B],
    });
    // one was not ready yet: the button stays for it
    await waitFor(() => {
      expect(screen.getByTestId('broker-csv-confirm').textContent).toContain('1');
    });
  });

  it('explains the columns of the file only when asked, one line for each column of the service', async () => {
    setFlagOverride('documents.broker_csv', true);
    show(createFakePlatform());
    const guide = await screen.findByTestId('broker-csv-guide');
    expect(screen.getByTestId('broker-csv').textContent).not.toContain('trade_date');
    fireEvent.click(guide);
    const parser = readFileSync(
      resolve(__dirname, '../../../services/document-service/src/docscan/pipeline/brokercsv.py'),
      'utf8',
    );
    for (const [group, name] of [
      ['required', 'REQUIRED'],
      ['optional', 'OPTIONAL'],
    ] as const) {
      const columns = new RegExp(`^${name} = \\(([^)]*)\\)`, 'm').exec(parser)?.[1] ?? '';
      expect(BROKER_COLUMNS[group]).toEqual(columns.match(/\w+/g));
      for (const column of BROKER_COLUMNS[group]) {
        const line = screen.getByTestId(`broker-csv-column-${column}`).textContent;
        expect(line).toMatch(new RegExp(`^${column}: [^.]+$`));
      }
    }
    fireEvent.click(guide);
    expect(screen.queryByTestId('broker-csv-column-trade_date')).toBeNull();
  });

  it('lists the problems of a refused file without sending a wrong type', async () => {
    setFlagOverride('documents.broker_csv', true);
    replies[`POST /api/v1/cases/${CASE}/documents/broker-csv`] = {
      status: 422,
      body: {
        code: 'broker_csv_invalid',
        issues: [{ row: 3, column: 'proceeds', code: 'invalid_amount' }],
      },
    };
    const platform = createFakePlatform();
    platform.next.pickedFile = fakeFile('trades.pdf', 'x', 'application/pdf');
    show(platform);
    fireEvent.click(await screen.findByTestId('broker-csv-pick'));
    await waitFor(() => {
      expect(screen.getByTestId('broker-csv-notice')).toBeTruthy();
    });
    expect(called(`POST /api/v1/cases/${CASE}/documents/broker-csv`)).toHaveLength(0);

    platform.next.pickedFile = fakeFile('trades.csv', CSV, 'text/csv');
    fireEvent.click(screen.getByTestId('broker-csv-pick'));
    await waitFor(() => {
      expect(screen.getByTestId('broker-csv-issue-0').textContent).toContain('3');
    });
    expect(screen.getByTestId('broker-csv-issue-0').textContent).toContain('proceeds');
    expect(screen.queryByTestId('broker-csv-confirm')).toBeNull();
  });

  it('downloads the header-only template', async () => {
    setFlagOverride('documents.broker_csv', true);
    const platform = createFakePlatform();
    show(platform);
    fireEvent.click(await screen.findByTestId('broker-csv-template'));
    await waitFor(() => {
      expect(platform.calls).toContain('files.saveBlob:taxfiller-trades-template.csv');
    });
  });
});
