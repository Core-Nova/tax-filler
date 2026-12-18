// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Api } from '../src/api/client';
import { ApiError } from '../src/api/client';
import { UploadTransferError, type PickedFile } from '../src/documents/io';
import { DropResults } from '../src/features/documents/components/DropResults';
import { uploadingTiles } from '../src/features/documents/model/dropQueue';
import { isFinalCode, NOT_RETRYABLE } from '../src/features/documents/model/uploadErrors';
import { parseQueue, serializeQueue } from '../src/features/documents/model/uploadPersist';
import {
  UploadQueue,
  type Uploader,
  createBlobHolder,
} from '../src/features/documents/model/uploadQueue';
import { retryReason } from '../src/features/documents/model/uploadRetry';
import { uploadLine } from '../src/features/portal/model/uploadLine';
import { errorText } from '../src/i18n/messages';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';
import { createWebFiles } from '../src/platform/web/files';
import { html } from './render';

/** L13a: the leftovers of the upload failure tests, at the level of the queue, the models and the web adapter. */

const api = {} as Api;
const file = (name: string): PickedFile => ({
  name,
  type: 'application/pdf',
  size: 100,
  blob: new Blob(['x']),
});
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function queueWith(upload: Uploader, online?: () => boolean) {
  const queue = new UploadQueue({
    store: createMemoryStore(),
    blobs: createBlobHolder(),
    upload,
    random: () => 0,
  });
  queue.attach(api, online);
  return queue;
}

describe('offline before sending', () => {
  it('fails the row with "network" and never calls the uploader; Try again goes once online', async () => {
    let online = false;
    const upload = vi.fn<Uploader>(async () => 'doc');
    const queue = queueWith(upload, () => online);
    await queue.add([file('a.pdf')], 'case-1');
    await settle();
    expect(upload).not.toHaveBeenCalled();
    expect(queue.getSnapshot()[0]).toMatchObject({ state: 'failed', code: 'network' });
    expect(isFinalCode('network')).toBe(false); // Try again is offered
    online = true;
    queue.retry(queue.getSnapshot()[0]!.id);
    await settle();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot()[0]?.state).toBe('done');
  });
});

describe('why a repeat happens', () => {
  it('names the connection for no answer and a busy server for 5xx and 429', () => {
    expect(retryReason(new UploadTransferError(0))).toBe('network');
    expect(retryReason(new ApiError(0, 'network'))).toBe('network');
    expect(retryReason(new ApiError(503, 'unavailable'))).toBe('busy');
    expect(retryReason(new ApiError(429, 'rate_limited'))).toBe('busy');
    expect(retryReason(new UploadTransferError(502))).toBe('busy');
  });

  it('keeps the reason on the waiting row and the row says it in bg and en', async () => {
    const upload = vi.fn<Uploader>().mockRejectedValueOnce(new ApiError(503, 'unavailable'));
    const queue = queueWith(upload);
    await queue.add([file('a.pdf')], 'case-1');
    await settle();
    const row = queue.getSnapshot()[0]!;
    expect(row).toMatchObject({ state: 'waiting', attempt: 1, reason: 'busy' });
    expect(html(<DropResults items={[row]} onClear={() => undefined} />)).toContain(
      'сървърът е зает, пробваме пак (опит 1)',
    );
    expect(
      html(<DropResults items={[{ ...row, reason: 'network' }]} onClear={() => undefined} />),
    ).toContain('няма връзка, пробваме пак (опит 1)');
    expect(
      html(<DropResults items={[{ ...row, reason: undefined }]} onClear={() => undefined} />),
    ).toContain('връзката прекъсна, пробваме пак (опит 1)');
  });
});

describe('a file given to a tile', () => {
  it('carries its type and the record it replaces to the uploader, and shows as uploading on its tile', async () => {
    const upload = vi.fn<Uploader>(() => new Promise(() => undefined));
    const queue = queueWith(upload);
    await queue.add([file('a.pdf')], 'case-1', { slot: 'payslip', replaceId: 'old-1' });
    await settle();
    expect(upload.mock.calls[0]?.[3]).toMatchObject({ docType: 'payslip', replaceId: 'old-1' });
    expect(uploadingTiles(queue.getSnapshot())).toEqual({ payslip: 0 });
  });

  it('files of the drop area have no slot and no tile', async () => {
    const queue = queueWith(vi.fn<Uploader>(() => new Promise(() => undefined)));
    await queue.add([file('a.pdf')], 'case-1');
    await settle();
    expect(uploadingTiles(queue.getSnapshot())).toEqual({});
  });

  it('the slot and the record to replace survive a reload (metadata only)', () => {
    const rows = [
      {
        id: 1,
        name: 'a.pdf',
        state: 'failed' as const,
        percent: 0,
        slot: 'other',
        replaceId: 'o1',
      },
    ];
    expect(parseQueue(serializeQueue(rows))[0]).toMatchObject({ slot: 'other', replaceId: 'o1' });
  });
});

describe('one list of final refusals', () => {
  it('is shared: the queue rows and the portal read the same set', () => {
    expect(NOT_RETRYABLE.has('malware_detected')).toBe(true);
    expect(isFinalCode('file_too_large')).toBe(true);
    expect(isFinalCode('network')).toBe(false);
    expect(isFinalCode(undefined)).toBe(false);
  });
});

describe('the portal line under an upload', () => {
  const texts = { copy: (k: string) => `copy:${k}`, error: (c: string) => errorText('bg', c) };
  it('gives a specific reason the queue texts, and keeps the portal copy for a plain failure', () => {
    expect(uploadLine('failed', 'network', texts)).toBe('Няма връзка. Опитай отново.');
    expect(uploadLine('refused', 'malware_detected', texts)).toBe(
      errorText('bg', 'malware_detected'),
    );
    expect(uploadLine('failed', 'upload_failed', texts)).toBe('copy:portal.upload.failed');
    expect(uploadLine('uploading', 'network', texts)).toBe('copy:portal.upload.uploading');
  });
});

describe('the web adapter', () => {
  it('reports the browser connection state', () => {
    const files = createWebFiles();
    vi.stubGlobal('navigator', { onLine: false });
    expect(files.isOnline?.()).toBe(false);
    vi.stubGlobal('navigator', { onLine: true });
    expect(files.isOnline?.()).toBe(true);
  });
});
