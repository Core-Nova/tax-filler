// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { DocumentsScreen } from '../src/features/firm/components/DocumentsScreen';
import { RetentionLine } from '../src/features/firm/components/FileRowTools';
import {
  docStatusOf,
  dropTarget,
  isNewFile,
  moveBody,
  newCountOf,
  periodInput,
  periodsOf,
  retentionOf,
  splitPicked,
} from '../src/features/firm/model/documentStore';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform, fakeFile } from '../src/platform/testing';
import { fakeApi, record, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

beforeEach(() => vi.useRealTimers());

const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const enabled = (id: string) =>
  waitFor(() => expect(dom.getByTestId(id).getAttribute('aria-disabled')).not.toBe('true'));
const text = (id: string) => dom.getByTestId(id).textContent ?? '';
const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const edit = { key: 'edit', kind: 'edit' } as RecordAction;
const open = vi.fn();

const client = record({ id: 'c1', data: { name: 'Client One' }, status: status('client') });
const base = { clients: [client], entities: [] as RecordEnvelope[] };

const file = (id: string, data: Record<string, unknown> = {}, over = {}) =>
  record({
    id,
    version: 3,
    data: {
      name: `${id}.pdf`,
      kind: 'bank_statements',
      year: 2026,
      size: 2048,
      clientId: 'c1',
      docStatus: 'new',
      visibility: 'internal',
      revision: 1,
      ...data,
    },
    status: status('received'),
    actions: [edit],
    ...over,
  });

function lists(
  byType: Record<string, RecordEnvelope[]>,
  over: Partial<FirmApi> = {},
  first: Record<string, unknown> = {},
) {
  const list = vi.fn(async (kind: string) => ({
    items: byType[kind] ?? [],
    nextCursor: null,
    ...(kind === 'files' ? first : {}),
  }));
  return fakeApi({ list: list as unknown as FirmApi['list'], ...over });
}

function render(api: FirmApi, platform = createFakePlatform()) {
  renderFirm(
    <PlatformProvider adapters={platform}>
      <DocumentsScreen onOpen={open} />
    </PlatformProvider>,
    api,
  );
  return platform;
}

const pickClient = async () => {
  await waitFor(() => dom.getByTestId('doc-client-c1'));
  click('doc-client-c1');
};

describe('the document store model (AF11)', () => {
  it('reads periods, the new count and the retention of a file from what the service sends', () => {
    expect(
      periodsOf({
        items: [],
        periods: [
          { period: '2026-10', count: 1 },
          { period: '2026-11', count: 2 },
        ],
      } as never),
    ).toEqual([
      { period: '2026-11', count: 2 },
      { period: '2026-10', count: 1 },
    ]);
    expect(periodsOf({ items: [] } as never)).toEqual([]);
    expect(newCountOf({ items: [], newCount: 4 } as never)).toBe(4);
    const f = file('x', {
      retention: { keepUntil: '2029-12-31', held: true, verify: true },
      isNew: true,
    });
    expect(retentionOf(f)).toEqual({ keepUntil: '2029-12-31', held: true, verify: true });
    expect(retentionOf(file('y'))).toBeNull();
    expect(isNewFile(f)).toBe(true);
    expect(docStatusOf(file('z', { docStatus: 'archived' }))).toBe('archived');
  });

  it('builds the smallest patch to re-file a file and takes the kind away for "to sort"', () => {
    const f = file('x', { period: '2026-11' });
    expect(moveBody(f, { year: 2026, kind: 'bank_statements', period: '2026-11' })).toEqual({});
    expect(moveBody(f, { year: 2025, kind: 'payroll', period: null })).toEqual({
      year: 2025,
      kind: 'payroll',
      period: null,
    });
    expect(dropTarget({ year: 2025, kind: 'to_sort' })).toEqual({ year: 2025, kind: null });
    expect(dropTarget({ year: 2025, kind: 'other' })).toEqual({ year: 2025, kind: 'other' });
    expect(periodInput('2026-11')).toBe('2026-11');
    expect(periodInput('  ')).toBeNull();
    expect(periodInput('2026-13')).toBeUndefined();
  });

  it('splits a bulk pick into the files the store takes and the ones it refuses', () => {
    const { accepted, refused } = splitPicked([
      fakeFile('a.pdf', 'abc', 'application/pdf'),
      fakeFile('b.txt', 'abc', 'text/plain'),
      fakeFile('c.png', '', 'image/png'),
    ]);
    expect(accepted.map((f) => f.name)).toEqual(['a.pdf']);
    expect(refused).toEqual([
      { name: 'b.txt', reason: 'type' },
      { name: 'c.png', reason: 'size' },
    ]);
  });
});

describe('Documents: views and filters (AF11)', () => {
  it('shows the months and filters by one; new badges and the count come from the service', async () => {
    const api = lists(
      { ...base, files: [file('f1', { isNew: true, period: '2026-11' })] },
      {},
      {
        folders: [{ year: 2026, kind: 'bank_statements', count: 1 }],
        periods: [{ period: '2026-11', count: 1 }],
        newCount: 1,
      },
    );
    render(api);
    await pickClient();
    await waitFor(() => dom.getByTestId('doc-view-new'));
    expect(text('doc-view-new')).toContain('(1)');
    click('doc-view-periods');
    await waitFor(() => dom.getByTestId('period-2026-11'));
    click('period-2026-11');
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith(
        'files',
        expect.objectContaining({ client: 'c1', period: '2026-11' }),
      ),
    );
    await waitFor(() => dom.getByTestId('files-f1'));
    expect(text('files-f1')).toContain('firm.doc.newBadge'.length > 0 ? 'Нов' : '');
  });

  it('lists what is new since the last visit and marks it seen', async () => {
    const markFilesVisited = vi.fn(async () => ({ visitedAt: '2026-12-01T10:00:00Z' }));
    const api = lists(
      { ...base, files: [file('f1', { isNew: true })] },
      { markFilesVisited } as Partial<FirmApi>,
      { folders: [], newCount: 1 },
    );
    render(api);
    await pickClient();
    await waitFor(() => dom.getByTestId('doc-view-new'));
    click('doc-view-new');
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith('files', expect.objectContaining({ new: true })),
    );
    await waitFor(() => dom.getByTestId('mark-seen'));
    click('mark-seen');
    await waitFor(() => expect(markFilesVisited).toHaveBeenCalledWith('c1', undefined));
  });

  it('has no "new" view without a client and filters by document status', async () => {
    const api = lists({ ...base, files: [] }, {}, { folders: [] });
    render(api);
    await waitFor(() => dom.getByTestId('doc-views'));
    expect(dom.queryByTestId('doc-view-new')).toBeNull();
    click('doc-status-archived');
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith(
        'files',
        expect.objectContaining({ docStatus: 'archived' }),
      ),
    );
  });
});

describe('Documents: the file under its row (AF11)', () => {
  it('downloads the bytes through the platform', async () => {
    const downloadFile = vi.fn(async () => ({ blob: new Blob(['%PDF']), fileName: 'x.pdf' }));
    const platform = render(
      lists({ ...base, files: [file('f1')] }, { downloadFile } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('download-f1'));
    click('download-f1');
    await waitFor(() => expect(downloadFile).toHaveBeenCalledWith('f1', undefined));
    await waitFor(() => expect(platform.calls).toContain('files.saveBlob:f1.pdf'));
  });

  it('lists the versions, downloads an old one and uploads a new one in three steps', async () => {
    const fileVersions = vi.fn(async () => ({
      items: [
        { number: 2, current: true, name: 'f1.pdf', contentType: 'application/pdf', size: 3 },
        { number: 1, current: false, name: 'f1.pdf', contentType: 'application/pdf', size: 2048 },
      ],
    }));
    const steps: string[] = [];
    const startFileVersion = vi.fn(
      async () => (
        steps.push('start'),
        {
          fileId: 'f1',
          number: 2,
          upload: { uploadUrl: 'https://store.example/v2', method: 'PUT', headers: {} },
        }
      ),
    );
    const putFileBytes = vi.fn(async () => void steps.push('put'));
    const completeFileVersion = vi.fn(async () => (steps.push('complete'), file('f1')));
    const downloadFile = vi.fn(async () => ({ blob: new Blob(['x']), fileName: 'x.pdf' }));
    const platform = createFakePlatform();
    platform.next.pickedFile = fakeFile('new.pdf', 'abc', 'application/pdf');
    render(
      lists({ ...base, files: [file('f1', { revision: 2 })] }, {
        fileVersions,
        startFileVersion,
        putFileBytes,
        completeFileVersion,
        downloadFile,
      } as Partial<FirmApi>),
      platform,
    );
    await waitFor(() => dom.getByTestId('file-versions-f1'));
    click('file-versions-f1');
    await waitFor(() => dom.getByTestId('version-f1-1'));
    expect(text('version-f1-2')).toContain('v2');
    click('download-f1-1');
    await waitFor(() => expect(downloadFile).toHaveBeenCalledWith('f1', 1));
    await enabled('version-add-f1');
    click('version-add-f1');
    await waitFor(() => expect(steps).toEqual(['start', 'put', 'complete']));
    expect(startFileVersion).toHaveBeenCalledWith('f1', {
      contentType: 'application/pdf',
      size: 3,
    });
    expect(completeFileVersion).toHaveBeenCalledWith('f1', 2);
    await waitFor(() => dom.getByTestId('version-note-f1'));
  });

  it('refuses a new version of a type the store would not take, before any call', async () => {
    const startFileVersion = vi.fn();
    const platform = createFakePlatform();
    platform.next.pickedFile = fakeFile('x.txt', 'abc', 'text/plain');
    render(
      lists({ ...base, files: [file('f1')] }, {
        fileVersions: vi.fn(async () => ({ items: [] })),
        startFileVersion,
      } as Partial<FirmApi>),
      platform,
    );
    await waitFor(() => dom.getByTestId('file-versions-f1'));
    click('file-versions-f1');
    await waitFor(() => dom.getByTestId('version-add-f1'));
    click('version-add-f1');
    await waitFor(() => dom.getByTestId('version-note-f1'));
    expect(startFileVersion).not.toHaveBeenCalled();
  });
});

describe('Documents: moving, sharing and the bin (AF11)', () => {
  it('re-files with "Move to…": changes kind, year and period in one patch with the version read', async () => {
    const editCall = vi.fn(async () => file('f1'));
    render(
      lists({ ...base, files: [file('f1', { period: '2026-11' })] }, {
        edit: editCall,
      } as Partial<FirmApi>),
    );
    await waitFor(() => dom.getByTestId('file-move-f1'));
    click('file-move-f1');
    await waitFor(() => dom.getByTestId('move-f1'));
    click('move-kind-f1-payroll');
    fireEvent.change(dom.getByTestId('move-period-f1'), { target: { value: '2026-12' } });
    click('move-apply-f1');
    await waitFor(() =>
      expect(editCall).toHaveBeenCalledWith(
        'files',
        'f1',
        { kind: 'payroll', period: '2026-12' },
        3,
      ),
    );
  });

  it('refuses a malformed period in "Move to…" without a call', async () => {
    const editCall = vi.fn();
    render(lists({ ...base, files: [file('f1')] }, { edit: editCall } as Partial<FirmApi>));
    await waitFor(() => dom.getByTestId('file-move-f1'));
    click('file-move-f1');
    fireEvent.change(dom.getByTestId('move-period-f1'), { target: { value: 'abc' } });
    expect(dom.getByTestId('move-apply-f1').getAttribute('aria-disabled')).toBe('true');
    expect(editCall).not.toHaveBeenCalled();
  });

  it('shares with the client and archives', async () => {
    const editCall = vi.fn(async () => file('f1'));
    render(lists({ ...base, files: [file('f1')] }, { edit: editCall } as Partial<FirmApi>));
    await waitFor(() => dom.getByTestId('file-share-f1'));
    click('file-share-f1');
    await waitFor(() => expect(editCall).toHaveBeenCalledWith('files', 'f1', { shared: true }, 3));
    await enabled('file-archive-f1');
    click('file-archive-f1');
    await waitFor(() =>
      expect(editCall).toHaveBeenCalledWith('files', 'f1', { docStatus: 'archived' }, 3),
    );
  });

  it('restores from the bin and shows until when a rule keeps the file', async () => {
    const binned = file(
      'f1',
      {
        deletedAt: '2026-12-01T00:00:00Z',
        retention: { keepUntil: '2076-12-31', held: true, verify: true },
      },
      { actions: [{ key: 'restore', kind: 'command' } as RecordAction] },
    );
    const restoreFile = vi.fn(async () => file('f1'));
    const api = lists({ ...base, files: [binned] }, { restoreFile } as Partial<FirmApi>);
    render(api);
    await waitFor(() => dom.getByTestId('doc-bin'));
    click('doc-bin');
    await waitFor(() => dom.getByTestId('file-restore-f1'));
    expect(text('retention-f1')).toContain('2076-12-31');
    click('file-restore-f1');
    await waitFor(() => expect(restoreFile).toHaveBeenCalledWith('f1', 3));
  });
});

const created = (n: number) => ({
  ...record({ id: `n${n}`, data: {}, status: status('uploading') }),
  upload: { uploadUrl: `https://store.example/${n}`, method: 'PUT', headers: {} },
});

describe('Documents: bulk upload (AF11)', () => {
  it('uploads each picked file as its own record and reports a line per file', async () => {
    let n = 0;
    const create = vi.fn(async () => created(++n));
    const putFileBytes = vi.fn(async () => undefined);
    const completeFile = vi.fn(async () => file('x'));
    const platform = createFakePlatform();
    platform.next.pickedFiles = [
      fakeFile('a.pdf', 'abc', 'application/pdf'),
      fakeFile('b.txt', 'abc', 'text/plain'),
      fakeFile('c.png', 'abc', 'image/png'),
    ];
    render(lists(base, { create, putFileBytes, completeFile } as Partial<FirmApi>), platform);
    await pickClient();
    click('bulk-pick');
    await waitFor(() => expect(completeFile).toHaveBeenCalledTimes(2));
    expect(create).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenNthCalledWith(1, 'files', expect.objectContaining({ name: 'a.pdf' }));
    expect(create).toHaveBeenNthCalledWith(2, 'files', expect.objectContaining({ name: 'c.png' }));
    await waitFor(() => expect(text('bulk-line-2')).toContain('c.png'));
    expect(text('bulk-line-1')).toContain('b.txt');
  });

  it('goes on after a file that fails', async () => {
    let n = 0;
    const create = vi.fn(async () => {
      n += 1;
      if (n === 1) throw new Error('boom');
      return {
        ...record({ id: 'n2', data: {}, status: status('uploading') }),
        upload: { uploadUrl: 'https://store.example/2', method: 'PUT', headers: {} },
      };
    });
    const completeFile = vi.fn(async () => file('x'));
    const platform = createFakePlatform();
    platform.next.pickedFiles = [
      fakeFile('a.pdf', 'abc', 'application/pdf'),
      fakeFile('b.pdf', 'abc', 'application/pdf'),
    ];
    render(
      lists(base, {
        create,
        putFileBytes: vi.fn(async () => undefined),
        completeFile,
      } as Partial<FirmApi>),
      platform,
    );
    await pickClient();
    click('bulk-pick');
    await waitFor(() => expect(completeFile).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(text('bulk-line-0')).toContain('a.pdf'));
  });
});

describe('a file on hold with no end date (V43)', () => {
  it('says it is kept, and never why', () => {
    const held = record({
      id: 'h',
      data: { retention: { keepUntil: null, held: true, rule: 'hold' } },
    });
    renderFirm(<RetentionLine record={held} />, fakeApi());
    expect(dom.getByTestId('retention-h').textContent).toBe('Файлът се пази и няма да се изтрие.');
  });
});
