// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { DocumentsScreen } from '../src/features/firm/components/DocumentsScreen';
import {
  MAX_STATEMENT_BYTES,
  UPLOAD_TYPES,
  takesStatements,
  uploadProblem,
  uploadTypesFor,
  withStatementType,
} from '../src/features/firm/model/documents';
import { splitPicked } from '../src/features/firm/model/documentStore';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform, fakeFile } from '../src/platform/testing';
import { fakeApi, record, renderFirm } from './firmFixtures';

// a fixed clock: the documents screen opens on the current year
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));

/** AF41e: camt.053 and MT940 files in the bank statements folder, behind `firm.bank_import`. Synthetic content only. */

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const status = (key: string) => ({ key, label: key, tone: 'info' as const });
const client = record({ id: 'c1', data: { name: 'Client One' }, status: status('client') });
const click = (id: string) => fireEvent.click(dom.getByTestId(id));

beforeEach(() => vi.useRealTimers());
afterEach(() => setFlagOverride('firm.bank_import', undefined));

describe('statement upload types (model)', () => {
  it('widens the list only for bank_statements with the flag on', () => {
    expect(uploadTypesFor('bank_statements', false)).toEqual(UPLOAD_TYPES);
    expect(uploadTypesFor('payroll', true)).toEqual(UPLOAD_TYPES);
    expect(uploadTypesFor('', true)).toEqual(UPLOAD_TYPES);
    expect(uploadTypesFor('bank_statements', true)).toEqual([
      ...UPLOAD_TYPES,
      'application/xml',
      'text/xml',
      'text/plain',
    ]);
    expect(takesStatements('bank_statements', true)).toBe(true);
    expect(takesStatements('bank_statements', false)).toBe(false);
  });

  it('accepts a statement file only where statements are taken', () => {
    const xml = { name: 'a.xml', type: 'application/xml', size: 900 };
    expect(uploadProblem(xml)).toBe('type');
    expect(uploadProblem(xml, true)).toBeNull();
    expect(uploadProblem({ name: 'a.sta', type: 'text/plain', size: 900 }, true)).toBeNull();
    expect(uploadProblem({ name: 'a.exe', type: 'text/plain', size: 900 }, true)).toBe('type');
    expect(uploadProblem({ name: 'a.html', type: 'text/html', size: 900 }, true)).toBe('type');
    expect(uploadProblem({ name: 'a.pdf', type: 'application/pdf', size: 900 }, true)).toBeNull();
  });

  it('holds statement files to 5 MB and keeps 20 MB for the old types', () => {
    const big = { name: 'a.xml', type: 'text/xml', size: MAX_STATEMENT_BYTES + 1 };
    expect(uploadProblem(big, true)).toBe('size');
    expect(uploadProblem({ ...big, size: 0 }, true)).toBe('size');
    expect(
      uploadProblem({ name: 'a.pdf', type: 'application/pdf', size: 6 * 1024 * 1024 }, true),
    ).toBeNull();
  });

  it('gives a typeless statement file the type that fits its extension', () => {
    expect(withStatementType({ name: 'x.STA', type: '' }).type).toBe('text/plain');
    expect(withStatementType({ name: 'x.xml', type: 'application/octet-stream' }).type).toBe(
      'application/xml',
    );
    expect(withStatementType({ name: 'x.png', type: '' }).type).toBe('');
    expect(withStatementType({ name: 'x.xml', type: 'text/xml' }).type).toBe('text/xml');
  });

  it('splits a bulk pick with the same rule', () => {
    const files = [fakeFile('a.xml', 'x', 'text/xml'), fakeFile('b.pdf', 'x')];
    expect(splitPicked(files).refused.map((r) => r.name)).toEqual(['a.xml']);
    expect(splitPicked(files, true).refused).toEqual([]);
  });
});

describe('statement upload in the documents screen', () => {
  const statementFolder = {
    folders: [{ year: 2026, kind: 'bank_statements', count: 0 }],
  };
  const created = {
    ...record({ id: 'n1', data: {}, status: status('uploading') }),
    upload: { uploadUrl: 'https://store.example/1', method: 'PUT', headers: {} },
  };

  function mount(file: ReturnType<typeof fakeFile>) {
    const create = vi.fn(async () => created);
    const completeFile = vi.fn(async () => record({ id: 'n1', data: {} }));
    const list = vi.fn(async (kind: string) => ({
      items: kind === 'clients' ? [client] : [],
      nextCursor: null,
      ...(kind === 'files' ? statementFolder : {}),
    }));
    const platform = createFakePlatform();
    platform.next.pickedFile = file;
    renderFirm(
      <PlatformProvider adapters={platform}>
        <DocumentsScreen onOpen={vi.fn()} />
      </PlatformProvider>,
      fakeApi({
        list: list as unknown as FirmApi['list'],
        create,
        putFileBytes: vi.fn(async () => undefined),
        completeFile,
      } as Partial<FirmApi>),
    );
    return { create, platform };
  }

  async function openFolder() {
    await waitFor(() => dom.getByTestId('doc-client-c1'));
    click('doc-client-c1');
    await waitFor(() =>
      dom.getByTestId(`folder-${statementFolder.folders[0]!.year}-bank_statements`),
    );
    click(`folder-${statementFolder.folders[0]!.year}-bank_statements`);
  }

  it('sends a camt.053 file to bank_statements with the flag on', async () => {
    setFlagOverride('firm.bank_import', true);
    const { create } = mount(fakeFile('stmt.xml', '<Document/>', 'application/xml'));
    await openFolder();
    expect(dom.getByTestId('upload-bank-hint')).toBeTruthy();
    click('upload-pick');
    await waitFor(() => dom.getByTestId('upload-done'));
    expect(create).toHaveBeenCalledWith(
      'files',
      expect.objectContaining({ kind: 'bank_statements', contentType: 'application/xml' }),
    );
  });

  it('takes a photo with the camera app on a phone and files it like a chosen picture', async () => {
    const { create, platform } = mount(fakeFile('unused.pdf', 'x', 'application/pdf'));
    platform.next.photo = fakeFile('IMG_0002.jpg', 'jpeg', 'image/jpeg');
    await openFolder();
    click('upload-photo');
    await waitFor(() => dom.getByTestId('upload-done'));
    expect(platform.calls).toContain('camera.capturePhoto');
    expect(create).toHaveBeenCalledWith(
      'files',
      expect.objectContaining({ contentType: 'image/jpeg' }),
    );
  });

  it('types an MT940 file picked with no type as text', async () => {
    setFlagOverride('firm.bank_import', true);
    const { create } = mount({ ...fakeFile('stmt.sta', ':20:X', ''), type: '' });
    await openFolder();
    click('upload-pick');
    await waitFor(() => dom.getByTestId('upload-done'));
    expect(create).toHaveBeenCalledWith(
      'files',
      expect.objectContaining({ contentType: 'text/plain' }),
    );
  });

  it('refuses a wrong type there with the folder-specific message and no call', async () => {
    setFlagOverride('firm.bank_import', true);
    const { create } = mount(fakeFile('page.html', '<p/>', 'text/html'));
    await openFolder();
    click('upload-pick');
    await waitFor(() => dom.getByTestId('upload-refused'));
    expect(dom.getByTestId('upload-refused').textContent).toContain('camt.053');
    expect(create).not.toHaveBeenCalled();
  });

  it('keeps the old list with the flag off: the XML is refused, no hint', async () => {
    const { create } = mount(fakeFile('stmt.xml', '<Document/>', 'application/xml'));
    await openFolder();
    expect(dom.queryByTestId('upload-bank-hint')).toBeNull();
    click('upload-pick');
    await waitFor(() => dom.getByTestId('upload-refused'));
    expect(dom.getByTestId('upload-refused').textContent).not.toContain('camt.053');
    expect(create).not.toHaveBeenCalled();
  });
});
