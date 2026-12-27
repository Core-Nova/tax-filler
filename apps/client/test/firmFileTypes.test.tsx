// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { DocumentsScreen } from '../src/features/firm/components/DocumentsScreen';
import { JobRequestsCard } from '../src/features/firm/components/JobRequestsCard';
import {
  fileTypeOf,
  groupsInList,
  inGroup,
  readFields,
  setTypeCall,
} from '../src/features/firm/model/fileTypes';
import { makeTypeBook, typeOf } from '../src/features/documentTypes/model/typeBook';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import { setRemoteFlags } from '../src/features/flags/model/flagStore';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { typesPage } from './documentTypeFixtures';
import { renderDom } from './dom';
import { fakeApi, me, record } from './firmFixtures';
import { type Reply, fakeBff, problem } from './uploadFixtures';

/** TX21 in the firm: the type of a file, sorting, several files at once, papers with special data, document requests. */

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));

const FILES = '/api/firm/v1/files';
const edit = { key: 'edit', kind: 'edit' } as RecordAction;
const book = makeTypeBook(typesPage);
const file = (
  id: string,
  data: Record<string, unknown> = {},
  status = 'received',
): RecordEnvelope =>
  record({
    id,
    version: 3,
    data: { name: `${id}.pdf`, year: 2026, size: 10, clientId: 'c1', revision: 1, ...data },
    status: { key: status, label: status, tone: 'info' },
    actions: [edit],
  });
const guessed = file(
  'f1',
  { sorting: { docType: 'invoice', confidence: 0.62, reason: 'below_threshold' } },
  'to_sort',
);
const plain = file('f2', { kind: 'payroll', docType: 'payroll' });
const sick = file('f3', { kind: 'payroll', docType: 'sick_note', special: true });
const typeNamed = (key: string) => {
  const type = typeOf(book, key);
  if (!type) throw new Error(`fixture: ${key}`);
  return type;
};

describe('the type of a firm file', () => {
  it('is the member’s choice, else the guess of the rules', () => {
    expect(fileTypeOf(guessed, book)).toMatchObject({
      type: { docType: 'invoice' },
      chosen: false,
      guess: { docType: 'invoice', confidence: 0.62 },
      waiting: true,
      special: false,
    });
    expect(fileTypeOf(plain, book)).toMatchObject({ chosen: true, waiting: false });
    expect(fileTypeOf(sick, undefined)).toMatchObject({ type: undefined, special: true });
  });

  it('a file the rules looked at is sorted, another one edited; a folder that fits stays', () => {
    expect(setTypeCall(guessed, typeNamed('invoice'))).toEqual({
      via: 'sort',
      body: { kind: 'purchase_invoices', docType: 'invoice' },
    });
    const sold = file('x', { kind: 'sales_invoices' });
    expect(setTypeCall(sold, typeNamed('invoice'))).toEqual({
      via: 'edit',
      body: { docType: 'invoice' },
    });
    expect(setTypeCall(plain, typeNamed('invoice'))).toEqual({
      via: 'edit',
      body: { docType: 'invoice', kind: 'purchase_invoices' },
    });
    const byRules = file('y', { sorting: { decidedBy: 'rules', docType: 'invoice' } });
    expect(setTypeCall(byRules, typeNamed('payroll')).via).toBe('sort');
    const byPerson = file('z', { sorting: { decidedBy: 'person', docType: 'invoice' } });
    expect(setTypeCall(byPerson, typeNamed('payroll')).via).toBe('edit');
  });

  it('the list is cut down to a group of types', () => {
    const all = [guessed, plain, sick, file('none')];
    expect(groupsInList(all, book).map((g) => [g.group.key, g.count])).toEqual([
      ['purchases_sales', 1],
      ['payroll_personnel', 2],
    ]);
    expect(inGroup(all, book, 'payroll_personnel')).toEqual([plain, sick]);
    expect(inGroup(all, book, '')).toBe(all);
    expect(readFields(plain)).toEqual([]);
  });
});

let bff: ReturnType<typeof fakeBff>;
const FLAGS = { 'documents.type_registry': true };

function mount(
  files: RecordEnvelope[],
  routes: Record<string, Reply> = {},
  options: { flags?: Record<string, boolean>; permissions?: string[]; ui?: ReactElement } = {},
) {
  const flags = options.flags ?? FLAGS;
  setRemoteFlags(flags);
  bff = fakeBff({
    'GET /api/v1/me': {
      status: 200,
      body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'c' },
    },
    'GET /api/v1/flags': { status: 200, body: { flags } },
    'GET /api/firm/v1/document-types': { status: 200, body: typesPage },
    ...routes,
  });
  vi.stubGlobal('fetch', bff.fetchImpl);
  const list = vi.fn((kind: string) =>
    Promise.resolve({
      items: kind === 'files' ? files : [],
      nextCursor: null,
      ...(kind === 'files'
        ? { folders: [{ year: 2026, kind: 'to_sort', count: 1 }], periods: [], newCount: 0 }
        : {}),
    }),
  );
  const platform = createFakePlatform();
  const saveBlob = vi.fn(() => Promise.resolve(true));
  platform.files = { ...platform.files, saveBlob };
  renderDom(
    <PlatformProvider adapters={platform}>
      <FirmProvider
        me={me({ permissions: options.permissions ?? ['client.read', 'client.special.read'] })}
        api={fakeApi({ list: list as unknown as FirmApi['list'] })}
      >
        {options.ui ?? <DocumentsScreen onOpen={vi.fn()} />}
      </FirmProvider>
    </PlatformProvider>,
  );
  return { list, saveBlob };
}
const press = async (id: string) => fireEvent.click(await dom.findByTestId(id));
const text = (id: string) => dom.getByTestId(id).textContent;
const callsTo = (key: string) => bff.calls.filter((c) => c.key === key);

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the files of a firm', () => {
  it('say what they are, how sure the rules were and what uses them; the picker starts on the guess', async () => {
    mount([guessed], { [`POST ${FILES}/f1/sort`]: { status: 200, body: guessed } });
    await waitFor(() => {
      expect(text('file-type-words-f1')).toBe('Разпознат като: Фактура (сигурност 62%)');
    });
    expect(text('file-type-f1')).toContain('Месечно ДДС обслужване');
    await press('file-set-type-f1');
    const seen = await dom.findByTestId('type-recognised-invoice');
    expect(seen.getAttribute('aria-pressed')).toBe('true');
    expect(text('type-facts')).toContain('11 пълни години');
    expect(text('type-facts')).toContain('Покупки');
    await press('type-confirm');
    await waitFor(() => {
      expect(text('types-done')).toBe('Видът е записан. Файлове: 1');
    });
    const [call] = callsTo(`POST ${FILES}/f1/sort`);
    expect(call?.body).toEqual({ kind: 'purchase_invoices', docType: 'invoice' });
    expect(call?.headers['If-Match'] ?? call?.headers['if-match']).toBe('"3"');
  });

  it('several get one type at once; one that is refused is named and the rest are done', async () => {
    mount([guessed, plain], {
      [`POST ${FILES}/f1/sort`]: problem(409, 'transition_not_allowed'),
      [`PATCH ${FILES}/f2`]: { status: 200, body: plain },
    });
    await press('types-many');
    expect(dom.getByTestId('types-set').getAttribute('aria-disabled')).toBe('true');
    await press('types-all');
    expect(dom.getByTestId('file-pick-f1').getAttribute('aria-pressed')).toBe('true');
    await press('types-set');
    await press('type-group-purchases_sales');
    await press('type-purchases_sales-invoice');
    expect(text('type-confirm')).toBe('Запази вида на 2 файла');
    await press('type-confirm');
    await waitFor(() => {
      expect(text('types-failed')).toContain('f1.pdf');
    });
    expect(text('types-done')).toContain('1');
  });

  it('the sorting view lists only what still waits', async () => {
    const { list } = mount([guessed]);
    await press('doc-view-sort');
    await waitFor(() => {
      expect(list).toHaveBeenCalledWith('files', { limit: 100, status: 'to_sort' });
    });
    expect(text('sort-count')).toContain('1');
  });

  it('without the registry the screen is as it was', async () => {
    mount([plain], {}, { flags: {} });
    await dom.findByTestId('download-f2');
    expect(dom.queryByTestId('file-type-f2')).toBeNull();
    expect(dom.queryByTestId('doc-view-sort')).toBeNull();
    expect(callsTo('GET /api/firm/v1/document-types')).toHaveLength(0);
  });
});

describe('a paper with special data', () => {
  it('stays closed for a member whose role may not open it', async () => {
    mount([sick], {}, { permissions: ['client.read'] });
    expect((await dom.findByTestId('special-no-access-f3')).textContent).toContain('счетоводител');
    expect(dom.queryByTestId('special-f3-ask')).toBeNull();
    expect(dom.queryByTestId('special-file-f3-ask')).toBeNull();
  });

  const opened = {
    ...sick,
    data: { ...sick.data, sorting: { docType: 'sick_note', fields: { number: 'TEST-1' } } },
  };

  it('is marked and shows its values only after a press that says what is shown and that it is recorded', async () => {
    mount([sick], { [`GET ${FILES}/f3`]: { status: 200, body: opened } });
    expect((await dom.findByTestId('file-special-f3')).textContent).toContain('Чувствителни данни');
    await press('special-f3-ask');
    expect(text('special-f3-question')).toContain('Записваме кой и кога');
    expect(callsTo(`GET ${FILES}/f3`)).toHaveLength(0);
    await press('special-f3-confirm');
    await waitFor(() => {
      expect(text('special-values-f3')).toContain('Номер: TEST-1');
    });
    await press('special-hide-f3');
    expect(dom.queryByTestId('special-values-f3')).toBeNull();
  });

  it('is downloaded the same way; a refusal is told', async () => {
    const { saveBlob } = mount([sick], { [`GET ${FILES}/f3/content`]: problem(403, 'forbidden') });
    await press('special-file-f3-ask');
    expect(dom.queryByTestId('download-f3')).toBeNull();
    await press('special-file-f3-confirm');
    expect((await dom.findByTestId('special-file-f3-error')).textContent).toBe(
      'Нямаш право да отвориш този документ.',
    );
    expect(saveBlob).not.toHaveBeenCalled();
  });
});

describe('a document request', () => {
  it('a line takes its name and folder from a picked type', async () => {
    mount(
      [],
      { 'GET /api/firm/v1/requests': { status: 200, body: { items: [], nextCursor: null } } },
      { ui: <JobRequestsCard job={{ id: 'j1', clientId: 'c1' }} /> },
    );
    await press('jobreq-open');
    await press('jobreq-type-0');
    fireEvent.change(await dom.findByTestId('type-search'), { target: { value: 'ведомост' } });
    await press('type-found-payroll');
    await press('type-confirm');
    expect(dom.getByTestId<HTMLInputElement>('jobreq-line-title-0').value).toBe('Ведомост');
    expect(dom.getByTestId('jobreq-kind-0-payroll').getAttribute('aria-pressed')).toBe('true');
  });
});
