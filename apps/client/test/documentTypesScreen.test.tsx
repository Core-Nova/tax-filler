// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DocumentsScreen from '../src/app/documents/index';
import * as io from '../src/documents/io';
import { setRemoteFlags } from '../src/features/flags/model/flagStore';
import { setUploadQueue } from '../src/features/documents/hooks/uploadQueueInstance';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { typesPage } from './documentTypeFixtures';
import { renderDom } from './dom';
import {
  CASE,
  CREATE,
  DOCS,
  type Reply,
  fakeBff,
  installFakeXhr,
  problem,
  ticket,
} from './uploadFixtures';

/** TX21 on a person's documents page: the question on a tile, "Other documents" and the picker of types. */

vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
}));
vi.mock('../src/documents/io', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../src/documents/io')),
  pickFile: vi.fn(),
}));
const pickFile = vi.mocked(io.pickFile);

const LIST = `GET ${DOCS}`;
const TYPES = 'GET /api/v1/document-types';
const FLAGS: Record<string, boolean> = { 'documents.type_registry': true };
const me = {
  status: 200,
  body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
};
const required = [
  { docType: 'sb_45_1', required: true, title: { bg: 'Бележка', en: 'Certificate' } },
  { docType: 'donation', required: false, title: { bg: 'Дарение', en: 'Donation' } },
];
const scanned = (over: Record<string, unknown>) => ({
  documentId: 'd1',
  status: 'done',
  typeHint: 'sb_45_1',
  ...over,
});
const list = (...documents: unknown[]): Reply => ({ status: 200, body: { required, documents } });
const PLACE = `PUT ${DOCS}/d1/placement`;
const fieldsOf = (docType: string) => `GET ${DOCS}/fields/${docType}`;

let bff: ReturnType<typeof fakeBff>;

/** `placed`: the list once a placement was accepted; the page reads it more than once before that. */
function mount(
  routes: Record<string, Reply | Reply[]>,
  { flags = FLAGS, placed = undefined as Reply | undefined } = {},
) {
  setRemoteFlags(flags);
  const script: Record<string, Reply | Reply[]> = {
    'GET /api/v1/me': me,
    'GET /api/v1/flags': { status: 200, body: { flags } },
    'POST /api/v1/cases': { status: 201, body: { id: CASE } },
    [TYPES]: { status: 200, body: typesPage },
    [LIST]: list(),
    ...routes,
  };
  if (placed) {
    const before = script[LIST];
    Object.defineProperty(script, LIST, { get: () => (bff.count(PLACE) > 0 ? placed : before) });
  }
  bff = fakeBff(script);
  vi.stubGlobal('fetch', bff.fetchImpl);
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <DocumentsScreen />
    </PlatformProvider>,
  );
}

const press = async (id: string) => fireEvent.click(await screen.findByTestId(id));
const bodyOf = (key: string) => bff.calls.find((c) => c.key === key)?.body;

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  installFakeXhr();
  setUploadQueue(undefined);
  pickFile.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a document read as another type than its tile', () => {
  const asDonation = scanned({ docType: 'donation' });

  it('stays on the tile, says what it looks like, and "Move it" files it under the type read', async () => {
    mount(
      {
        [LIST]: list(asDonation),
        [PLACE]: { status: 200, body: { documentId: 'd1', docType: 'donation' } },
      },
      { placed: list(scanned({ docType: 'donation', placedType: 'donation' })) },
    );
    const question = await screen.findByTestId('tile-sb_45_1:0-sort');
    expect(question.textContent).toContain('Това прилича на „Дарение“, а го добави при „Бележка“.');
    expect(screen.getByTestId('tile-sb_45_1:0').getAttribute('aria-label')).toBe(
      'Бележка, провери вида',
    );
    const move = within(question).getByTestId('tile-sb_45_1:0-sort-move');
    expect(move.textContent).toBe('Премести в „Дарение“');
    fireEvent.click(move);
    await waitFor(() => {
      expect(screen.getByTestId('tile-donation:0').getAttribute('aria-label')).toContain(
        'провери стойностите',
      );
    });
    expect(bodyOf(PLACE)).toEqual({ docType: 'donation' });
    expect(screen.getByTestId('documents-status').textContent).toBe(
      'Преместихме документа в „Дарение“.',
    );
  });

  it('"Keep it here" leaves it and asks for the values by hand', async () => {
    mount(
      {
        [LIST]: list(asDonation),
        [PLACE]: { status: 200, body: { documentId: 'd1', docType: 'sb_45_1' } },
        [fieldsOf('sb_45_1')]: {
          status: 200,
          body: {
            docType: 'sb_45_1',
            scanned: true,
            fields: [{ key: 'income', label: { bg: 'Доход', en: 'Income' }, type: 'money' }],
          },
        },
      },
      { placed: list(scanned({ docType: 'donation', placedType: 'sb_45_1' })) },
    );
    const keep = await screen.findByTestId('tile-sb_45_1:0-sort-keep');
    expect(keep.getAttribute('aria-label')).toBe('Остави го тук: Бележка');
    fireEvent.click(keep);
    await waitFor(() => {
      expect(screen.queryByTestId('tile-sb_45_1:0-sort')).toBeNull();
    });
    expect(bodyOf(PLACE)).toEqual({ docType: 'sb_45_1' });
    await press('tile-sb_45_1:0');
    expect(await screen.findByTestId('manual-income')).toBeTruthy();
  });

  it('a type outside the return goes to "Other documents"; a refusal is told under the tile', async () => {
    mount({
      [LIST]: list(scanned({ docType: 'invoice', outsideReturn: true })),
      [PLACE]: problem(409, 'proposal_already_confirmed'),
    });
    const move = await screen.findByTestId('tile-sb_45_1:0-sort-move');
    expect(move.textContent).toBe('Премести в „Други документи“');
    await waitFor(() => {
      expect(screen.getByTestId('tile-sb_45_1:0-sort').textContent).toContain('„Фактура“');
    });
    fireEvent.click(move);
    expect((await screen.findByTestId('tile-sb_45_1:0-sort-error')).textContent).toContain(
      'вече са записани',
    );
    expect(screen.getByTestId('tile-sb_45_1:0')).toBeTruthy();
  });

  it('works the same while the registry is off: nothing is asked of it and the type has no name', async () => {
    mount({ [LIST]: list(scanned({ docType: 'invoice', outsideReturn: true })) }, { flags: {} });
    const question = await screen.findByTestId('tile-sb_45_1:0-sort');
    expect(question.textContent).toContain('Това прилича на друг документ');
    expect(bff.count(TYPES)).toBe(0);
    expect(screen.getByTestId('add-something-else').textContent).toBe('Добави нещо друго');
  });
});

describe('other documents', () => {
  it('any type is found by a word, and the sheet says what the app does with it before a file is chosen', async () => {
    mount({
      [fieldsOf('rent_receipt')]: problem(404, 'document_type_unknown'),
      [CREATE]: ticket('new-1'),
    });
    await press('add-something-else');
    expect(await screen.findByTestId('types-groups')).toBeTruthy();
    fireEvent.change(screen.getByTestId('type-search'), { target: { value: 'наем' } });
    expect(screen.getByTestId('types-count').textContent).toBe('Намерени видове: 1');
    await press('type-found-rent_receipt');
    expect(screen.getByTestId('type-found-rent_receipt').getAttribute('aria-pressed')).toBe('true');
    expect((await screen.findByTestId('type-use-keeps')).textContent).toContain('Само пазим');
    await press('type-confirm');
    const sheet = await screen.findByTestId('capture-sheet');
    expect(sheet.getAttribute('aria-label')).toBe('Разписка за наем');
    expect(within(sheet).getByTestId('type-use-keeps')).toBeTruthy();
    // there are no values to type for a document that is only kept
    expect(within(sheet).queryByTestId('capture-none')).toBeNull();
    pickFile.mockResolvedValueOnce({
      name: 'rent.pdf',
      type: 'application/pdf',
      size: 10,
      blob: new Blob(['x']),
    });
    await press('capture-choose');
    await waitFor(() => {
      expect(bff.count(CREATE)).toBe(1);
    });
    expect(bodyOf(CREATE)).toMatchObject({ docTypeHint: 'rent_receipt' });
    // the next time it is offered first
    await press('add-something-else');
    expect(await screen.findByTestId('type-recent-rent_receipt')).toBeTruthy();
  });

  it('a group opens and closes; a type with special data is marked in words', async () => {
    mount({});
    await press('add-something-else');
    const group = await screen.findByTestId('type-group-payroll_personnel');
    expect(group.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(group);
    expect(group.getAttribute('aria-expanded')).toBe('true');
    const row = screen.getByTestId('type-payroll_personnel-sick_note');
    // read out as it is shown, without other words of its own
    expect(row.getAttribute('aria-label')).toBeNull();
    expect(row.textContent).toContain('Болничен лист');
    expect(row.textContent).toContain('Чувствителни данни');
    fireEvent.click(group);
    expect(screen.queryByTestId('type-payroll_personnel-sick_note')).toBeNull();
  });

  it('nothing found, and "I do not know" lets the scan say what it is', async () => {
    mount({});
    await press('add-something-else');
    fireEvent.change(await screen.findByTestId('type-search'), { target: { value: 'zzz' } });
    expect(screen.getByTestId('types-none')).toBeTruthy();
    await press('type-unsure');
    expect((await screen.findByTestId('capture-sheet')).getAttribute('aria-label')).toBe(
      'Добави документ',
    );
  });

  it('the type of a kept document is changed with the recognised type chosen from the start', async () => {
    const kept = scanned({
      typeHint: 'other',
      docType: 'invoice',
      outsideReturn: true,
    });
    mount({
      [LIST]: list(kept),
      [PLACE]: { status: 200, body: { documentId: 'd1', docType: 'rent_receipt' } },
    });
    await waitFor(() => {
      expect(screen.getByTestId('tile-d1').getAttribute('aria-label')).toBe(
        'Фактура, запазен, не променя декларацията',
      );
    });
    await press('tile-d1-change-type');
    const seen = await screen.findByTestId('type-recognised-invoice');
    expect(seen.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('type-group-personal_income'));
    await press('type-personal_income-rent_receipt');
    await press('type-confirm');
    await waitFor(() => {
      expect(screen.queryByTestId('type-sheet')).toBeNull();
    });
    expect(bodyOf(PLACE)).toEqual({ docType: 'rent_receipt' });
  });

  it.each([
    ['error', problem(500, 'internal')],
    ['offline', 'offline' as const],
  ])('types that cannot be read (%s): the picker says so and asks again', async (state, reply) => {
    mount({ [TYPES]: reply });
    await press('add-something-else');
    expect(await screen.findByTestId(`types-${state}`)).toBeTruthy();
    const asked = bff.count(TYPES);
    await press('types-retry');
    await waitFor(() => {
      expect(bff.count(TYPES)).toBeGreaterThan(asked);
    });
    await press('type-close');
    expect(screen.queryByTestId('type-sheet')).toBeNull();
  });
});
