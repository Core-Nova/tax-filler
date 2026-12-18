// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Api } from '../src/api/client';
import { ApiError } from '../src/api/client';
import { DocumentDropZone } from '../src/features/documents/components/DocumentDropZone';
import { DropResults } from '../src/features/documents/components/DropResults';
import { dragHasFiles, pickedFromList } from '../src/features/documents/model/dragTypes';
import {
  type DropItem,
  dropReducer,
  itemsFor,
  summarize,
} from '../src/features/documents/model/dropQueue';
import { codeOf } from '../src/features/documents/model/uploadErrors';
import { MAX_UPLOAD_BYTES } from '../src/documents/logic';
import { setUploadQueue } from '../src/features/documents/hooks/uploadQueueInstance';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { html } from './render';
import { renderDom } from './dom';

const uploads = vi.hoisted(() => ({ calls: [] as { name: string; docType: unknown }[], fail: '' }));
vi.mock('../src/documents/io', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../src/documents/io')),
  sendDocument: async (
    _api: unknown,
    _caseId: string,
    file: { name: string },
    options: { docType?: unknown; onProgress: (p: number) => void },
  ) => {
    uploads.calls.push({ name: file.name, docType: options.docType });
    options.onProgress(50);
    if (uploads.fail && file.name === uploads.fail) throw new ApiError(422, 'upload_failed');
    return 'doc-1';
  },
}));

const pdf = { name: 'a.pdf', type: 'application/pdf', size: 1000 };
const picked = (f: { name: string; type: string; size: number }) => ({
  ...f,
  blob: new Blob(['x']),
});

describe('items for new files', () => {
  it("fails a file of the wrong type, an empty one and one that is too large, with the input's codes", () => {
    const rows = itemsFor(
      [
        picked(pdf),
        picked({ name: 'b.gif', type: 'image/gif', size: 10 }),
        picked({ name: 'c.pdf', type: 'application/pdf', size: MAX_UPLOAD_BYTES + 1 }),
        picked({ name: 'd.pdf', type: 'application/pdf', size: 0 }),
      ],
      5,
    );
    expect(rows.map((r) => [r.id, r.state, r.code])).toEqual([
      [5, 'waiting', undefined],
      [6, 'failed', 'unsupported_content_type'],
      [7, 'failed', 'file_too_large'],
      [8, 'failed', 'unreadable_file'],
    ]);
  });
});

describe('drop reducer', () => {
  const base: DropItem[] = [
    { id: 1, name: 'a.pdf', state: 'waiting', percent: 0 },
    { id: 2, name: 'b.pdf', state: 'failed', percent: 0, code: 'file_too_large' },
  ];

  it('tracks one file without touching the others', () => {
    let rows = dropReducer(base, { type: 'state', id: 1, state: 'uploading' });
    rows = dropReducer(rows, { type: 'progress', id: 1, percent: 41.6 });
    expect(rows[0]).toMatchObject({ state: 'uploading', percent: 42 });
    rows = dropReducer(rows, { type: 'state', id: 1, state: 'done' });
    expect(rows[0]).toMatchObject({ state: 'done', percent: 100 });
    expect(rows[1]).toEqual(base[1]);
  });

  it('counts rows and clears the finished ones only', () => {
    const rows = dropReducer(base, { type: 'state', id: 1, state: 'uploading' });
    expect(summarize(rows)).toEqual({ total: 2, done: 0, failed: 1, working: 1 });
    expect(dropReducer(rows, { type: 'clear' }).map((r) => r.id)).toEqual([1]);
  });
});

describe('drag helpers', () => {
  it('tells a drag of files from a drag of text', () => {
    expect(dragHasFiles(['Files'])).toBe(true);
    expect(dragHasFiles(['text/plain', 'text/uri-list'])).toBe(false);
    expect(dragHasFiles(null)).toBe(false);
  });

  it('turns a file list into picked files', () => {
    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    const [one] = pickedFromList([file]);
    expect(one).toMatchObject({ name: 'a.pdf', type: 'application/pdf', size: 1 });
    expect(pickedFromList(undefined)).toEqual([]);
  });
});

describe('upload error codes', () => {
  it('uses the api code, upload_failed for a failed transfer, else generic', () => {
    expect(codeOf(new ApiError(413, 'file_too_large'))).toBe('file_too_large');
    expect(codeOf(new Error('upload_failed'))).toBe('upload_failed');
    expect(codeOf(new Error('boom'))).toBe('generic');
  });
});

describe('results list', () => {
  it('shows each file with its state in words and the reason of a failed one', () => {
    const rows: DropItem[] = [
      { id: 1, name: 'a.pdf', state: 'done', percent: 100 },
      { id: 2, name: 'b.gif', state: 'failed', percent: 0, code: 'unsupported_content_type' },
      { id: 3, name: 'c.pdf', state: 'uploading', percent: 30 },
    ];
    const out = html(<DropResults items={rows} onClear={() => undefined} />);
    expect(out).toContain('a.pdf');
    expect(out).toContain('качен, четем го');
    expect(out).toContain('не е качен');
    expect(out).toContain('качва се, 30%');
    expect(out).toContain('aria-live="polite"');
    // something is still working, so the list cannot be cleared yet
    expect(out).not.toContain('drop-clear');
  });

  it('shows nothing without files', () => {
    expect(html(<DropResults items={[]} onClear={() => undefined} />)).not.toContain(
      'drop-results',
    );
  });
});

const api = {} as Api;
const counts = { uploaded: 0 };

function drop(target: Element | Window, files: File[]) {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files } });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function mount() {
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <DocumentDropZone
        api={api}
        caseId={() => 'case-1'}
        onUploaded={() => (counts.uploaded += 1)}
      />
    </PlatformProvider>,
  );
}

describe('the drop zone', () => {
  beforeEach(() => {
    setUploadQueue(undefined);
    uploads.calls = [];
    uploads.fail = '';
    counts.uploaded = 0;
  });

  it('uploads several dropped files with no type chosen and shows each result', async () => {
    mount();
    const area = screen.getByTestId('drop-area');
    uploads.fail = 'two.pdf';
    drop(area, [
      new File(['1'], 'one.pdf', { type: 'application/pdf' }),
      new File(['2'], 'two.pdf', { type: 'application/pdf' }),
      new File(['3'], 'three.gif', { type: 'image/gif' }),
    ]);
    await waitFor(() => expect(screen.getAllByTestId(/^drop-row-/)).toHaveLength(3));
    await waitFor(() =>
      expect(screen.getByTestId('drop-summary').textContent).toContain(
        'Качени: 1 от 3. Неуспешни: 2.',
      ),
    );
    // the gif never leaves the browser; the others go the way the file input's files go
    expect(uploads.calls.map((c) => c.name).sort()).toEqual(['one.pdf', 'two.pdf']);
    expect(uploads.calls.every((c) => c.docType === undefined)).toBe(true);
    expect(screen.getByTestId('drop-results').textContent).toContain('three.gif');
    expect(counts.uploaded).toBe(1);
  });

  it('refuses a drop elsewhere on the page so the browser does not open the file', () => {
    mount();
    const event = drop(window, [new File(['1'], 'one.pdf', { type: 'application/pdf' })]);
    expect(event.defaultPrevented).toBe(true);
    expect(uploads.calls).toEqual([]);
    expect(screen.queryByTestId('drop-results')).toBeNull();
  });

  it('leaves a drag of text alone', () => {
    mount();
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { types: ['text/plain'], files: [] } });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
  });

  it('has a real button to choose files', () => {
    mount();
    const button = screen.getByTestId('drop-choose');
    expect(button.getAttribute('role') ?? button.tagName.toLowerCase()).toMatch(/button/);
    expect(button.textContent).toContain('Избери от компютъра');
    fireEvent.focus(button);
  });
});
