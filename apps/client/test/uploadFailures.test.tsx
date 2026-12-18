// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../src/api/client';
import { sendDocument } from '../src/documents/io';
import { MAX_UPLOAD_BYTES } from '../src/documents/logic';
import { DocumentDropZone } from '../src/features/documents/components/DocumentDropZone';
import { setUploadQueue } from '../src/features/documents/hooks/uploadQueueInstance';
import { UploadQueue, createBlobHolder } from '../src/features/documents/model/uploadQueue';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { errorText } from '../src/i18n/messages';
import { renderDom } from './dom';
import {
  CASE,
  CREATE,
  completeOf,
  fakeBff,
  installFakeXhr,
  problem,
  ticket,
  transfer,
  FakeXhr,
  type Reply,
} from './uploadFixtures';

/**
 * L13: what the person sees when an upload goes wrong, on the drop area (the upload queue with the real
 * `sendDocument`, a fake BFF on `fetch` and a fake object-store PUT). Fake timers throughout.
 */

const pdf = (name: string, size?: number) => {
  const file = new File(['x'], name, { type: 'application/pdf' });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return file;
};

let uploaded = 0;
let bff: ReturnType<typeof fakeBff>;

function mount(
  script: Record<string, Reply | Reply[]>,
  apiOptions: Partial<ConstructorParameters<typeof Api>[0]> = {},
) {
  bff = fakeBff(script);
  const api = new Api({
    baseUrl: 'http://bff.test',
    fetchImpl: bff.fetchImpl,
    sleep: async () => undefined,
    random: () => 0,
    ...apiOptions,
  });
  setUploadQueue(
    new UploadQueue({
      store: createMemoryStore(),
      blobs: createBlobHolder(),
      upload: (a, c, f, signal, onProgress) => sendDocument(a, c, f, { onProgress, signal }),
      random: () => 0,
    }),
  );
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <DocumentDropZone api={api} caseId={() => CASE} onUploaded={() => (uploaded += 1)} />
    </PlatformProvider>,
  );
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function drop(...files: File[]) {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files } });
  act(() => {
    screen.getByTestId('drop-area').dispatchEvent(event);
  });
  await advance(0);
}

const row = (n = 1) => screen.getByTestId(`drop-row-${n}`).textContent ?? '';
const has = (id: string) => screen.queryByTestId(id) !== null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
  installFakeXhr();
  setUploadQueue(undefined);
  uploaded = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setUploadQueue(undefined);
});

describe('refused before sending (client checks)', () => {
  it('a file of the wrong type is named, never sent, and cannot be retried, only removed', async () => {
    mount({});
    await drop(new File(['x'], 'photo.gif', { type: 'image/gif' }));
    expect(row()).toContain('photo.gif');
    expect(row()).toContain('не е качен: Качи PDF, JPG или PNG.');
    expect(has('drop-retry-1')).toBe(false);
    expect(has('drop-cancel-1')).toBe(true);
    expect(bff.calls).toEqual([]);
    expect(FakeXhr.all).toHaveLength(0);
    // the row is only gone when the person removes it
    fireEvent.click(screen.getByTestId('drop-cancel-1'));
    expect(has('drop-row-1')).toBe(false);
  });

  it('a file over 20 MB is refused with its size rule, one good file beside it still goes', async () => {
    mount({ [CREATE]: ticket('d1'), [completeOf('d1')]: { status: 200, body: {} } });
    await drop(pdf('huge.pdf', MAX_UPLOAD_BYTES + 1), pdf('ok.pdf'));
    expect(row(1)).toContain('Файлът е по-голям от 20 MB.');
    transfer(0).respond(200);
    await advance(0);
    expect(row(2)).toContain('качен, четем го');
    expect(screen.getByTestId('drop-summary').textContent).toContain(
      'Качени: 1 от 2. Неуспешни: 1.',
    );
    expect(uploaded).toBe(1);
  });

  it('an empty file is refused as unreadable', async () => {
    mount({});
    await drop(pdf('empty.pdf', 0));
    expect(row()).toContain('Файлът не може да се прочете.');
    expect(bff.calls).toEqual([]);
  });
});

describe('refused by the server when registering', () => {
  const cases: [string, number, string, string][] = [
    ['413 file_too_large', 413, 'file_too_large', 'Файлът е по-голям от 20 MB.'],
    ['400 unsupported_content_type', 400, 'unsupported_content_type', 'Качи PDF, JPG или PNG.'],
    ['415 unsupported_content_type', 415, 'unsupported_content_type', 'Качи PDF, JPG или PNG.'],
    ['422 unsupported_file_type', 422, 'unsupported_file_type', 'Качи PDF, JPG или PNG.'],
    ['422 unreadable_file', 422, 'unreadable_file', 'Файлът не може да се прочете.'],
  ];
  for (const [name, status, code, words] of cases) {
    it(`${name}: shows the reason, does not send the bytes, does not repeat by itself`, async () => {
      mount({ [CREATE]: problem(status, code) });
      await drop(pdf('a.pdf'));
      expect(row()).toContain(`не е качен: ${words}`);
      expect(has('drop-retry-1')).toBe(false);
      await advance(120_000);
      expect(bff.count(CREATE)).toBe(1);
      expect(FakeXhr.all).toHaveLength(0);
    });
  }
});

describe('the connection drops', () => {
  it('mid-PUT: says so, tries again from zero after the wait, and finishes', async () => {
    mount({
      [CREATE]: [ticket('d1'), ticket('d2')],
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await drop(pdf('a.pdf'));
    expect(row()).toContain('качва се, 0%');
    transfer(0).progress(60, 100);
    await advance(0);
    expect(screen.getByTestId('drop-progress-1').getAttribute('aria-valuenow')).toBe('60');
    transfer(0).dropConnection();
    await advance(0);
    expect(row()).toContain('връзката прекъсна, пробваме пак (опит 1)');
    expect(has('drop-cancel-1')).toBe(true); // the file is still in the list and can be cancelled
    await advance(499);
    expect(FakeXhr.all).toHaveLength(1);
    await advance(1); // random 0: half of the 1 s base
    expect(bff.count(CREATE)).toBe(2);
    expect(FakeXhr.all).toHaveLength(2);
    expect(transfer(1).url).toBe('https://objects.test/d2');
    transfer(1).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
    expect(bff.count(completeOf('d1'))).toBe(0); // the half-registered document is never completed
    expect(uploaded).toBe(1);
  });

  it('for good: after the automatic tries the row fails, keeps the file, and "Try again" sends it', async () => {
    mount({
      [CREATE]: [
        ticket('d1'),
        ticket('d2'),
        ticket('d3'),
        ticket('d4'),
        ticket('d5'),
        ticket('d6'),
        ticket('d7'),
      ],
      [completeOf('d7')]: { status: 200, body: {} },
    });
    await drop(pdf('a.pdf'));
    for (let n = 0; n < 6; n += 1) {
      transfer(n).dropConnection();
      await advance(30_000);
    }
    expect(FakeXhr.all).toHaveLength(6);
    expect(row()).toContain('не е качен: Качването не успя. Опитай отново.');
    expect(uploaded).toBe(0);
    await advance(300_000);
    expect(FakeXhr.all).toHaveLength(6); // it waits for the person
    fireEvent.click(screen.getByTestId('drop-retry-1'));
    await advance(0);
    expect(FakeXhr.all).toHaveLength(7);
    transfer(6).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
    expect(uploaded).toBe(1);
  });

  it('while registering: the request layer repeats its own call, then the queue tries again and gets through', async () => {
    mount({
      [CREATE]: ['offline', 'offline', 'offline', ticket('d1')],
      [completeOf('d1')]: { status: 200, body: {} },
    });
    await drop(pdf('a.pdf'));
    expect(row()).toContain('връзката прекъсна, пробваме пак');
    // three offline answers use up the request layer's own tries; the queue's next try passes
    await advance(1000);
    transfer(0).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
  });

  it('offline for the whole batch: the final text is "No connection" and Try again is offered', async () => {
    mount({ [CREATE]: 'offline' });
    await drop(pdf('a.pdf'));
    await advance(120_000);
    expect(row()).toContain('не е качен: Няма връзка. Опитай отново.');
    expect(has('drop-retry-1')).toBe(true);
    expect(FakeXhr.all).toHaveLength(0);
  });

  it('the object store refuses the PUT (403, the address ran out): failed, not repeated, retry registers again', async () => {
    mount({
      [CREATE]: [ticket('d1'), ticket('d2')],
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await drop(pdf('a.pdf'));
    transfer(0).respond(403);
    await advance(60_000);
    expect(FakeXhr.all).toHaveLength(1);
    expect(row()).toContain('не е качен: Качването не успя.');
    fireEvent.click(screen.getByTestId('drop-retry-1'));
    await advance(0);
    transfer(1).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
  });
});

describe('the complete call fails after a good PUT', () => {
  it('a gateway error: the file goes again from zero and is not lost', async () => {
    mount({
      [CREATE]: [ticket('d1'), ticket('d2')],
      [completeOf('d1')]: problem(502, 'upstream_error'),
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await drop(pdf('a.pdf'));
    transfer(0).respond(200);
    await advance(0);
    expect(row()).toContain('връзката прекъсна, пробваме пак (опит 1)');
    await advance(500);
    transfer(1).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
    expect(bff.count(completeOf('d2'))).toBe(1);
  });

  it('the service did not get the whole file (size_mismatch): says so and offers Try again', async () => {
    mount({
      [CREATE]: [ticket('d1'), ticket('d2')],
      [completeOf('d1')]: problem(422, 'size_mismatch'),
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await drop(pdf('a.pdf'));
    transfer(0).respond(200);
    await advance(0);
    expect(row()).toContain('не е качен: Файлът не се качи докрай. Опитай отново.');
    fireEvent.click(screen.getByTestId('drop-retry-1'));
    await advance(0);
    transfer(1).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
  });
});

describe('the service refuses the stored file', () => {
  for (const code of ['malware_detected', 'polyglot_file', 'active_content', 'too_many_pages']) {
    it(`${code}: a specific reason in both languages, and no pointless "Try again"`, async () => {
      mount({ [CREATE]: ticket('d1'), [completeOf('d1')]: problem(422, code) });
      await drop(pdf('a.pdf'));
      transfer(0).respond(200);
      await advance(0);
      const generic = errorText('bg', 'generic');
      expect(errorText('bg', code)).not.toBe(generic);
      expect(errorText('en', code)).not.toBe(errorText('en', 'generic'));
      expect(row()).toContain(errorText('bg', code));
      expect(has('drop-retry-1')).toBe(false);
      expect(has('drop-cancel-1')).toBe(true);
      await advance(120_000);
      expect(bff.count(CREATE)).toBe(1);
    });
  }

  it('the scan service is busy (503 malware_scan_unavailable arrives as 502): tried again by itself', async () => {
    mount({
      [CREATE]: [ticket('d1'), ticket('d2')],
      [completeOf('d1')]: problem(502, 'upstream_error'),
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await drop(pdf('a.pdf'));
    transfer(0).respond(200);
    await advance(500);
    transfer(1).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
  });
});

describe('the same file again', () => {
  it('the contract has no "already there" answer: two drops are two documents, each with its own row', async () => {
    mount({
      [CREATE]: [ticket('d1'), ticket('d2')],
      [completeOf('d1')]: { status: 200, body: {} },
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await drop(pdf('same.pdf'));
    await drop(pdf('same.pdf'));
    transfer(0).respond(200);
    transfer(1).respond(200);
    await advance(0);
    expect(screen.getAllByTestId(/^drop-row-/)).toHaveLength(2);
    expect(screen.getByTestId('drop-summary').textContent).toContain('Качени: 2 от 2.');
  });

  it('a 409 from the server is shown as a failed row with the general text, not repeated, not a crash', async () => {
    mount({ [CREATE]: problem(409, 'document_exists') });
    await drop(pdf('same.pdf'));
    expect(row()).toContain('не е качен: Нещо се обърка. Опитай отново.');
    await advance(120_000);
    expect(bff.count(CREATE)).toBe(1);
    expect(has('drop-cancel-1')).toBe(true);
  });
});

describe('the session ends during the upload', () => {
  it('a 401 on the register call renews the token once and goes on, nothing shown to the person', async () => {
    const renew = vi.fn(async () => 'token-2');
    mount(
      {
        [CREATE]: [problem(401, 'unauthorized'), ticket('d1')],
        [completeOf('d1')]: { status: 200, body: {} },
      },
      { bearer: { accessToken: async () => 'token-1', renew } },
    );
    await drop(pdf('a.pdf'));
    expect(renew).toHaveBeenCalledTimes(1);
    expect(
      bff.calls.filter((c) => c.key === CREATE).map((c) => c.headers['authorization']),
    ).toEqual(['Bearer token-1', 'Bearer token-2']);
    transfer(0).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
  });

  it('a 401 on complete (token ended during the PUT) renews and completes', async () => {
    const renew = vi.fn(async () => 'token-2');
    mount(
      {
        [CREATE]: ticket('d1'),
        [completeOf('d1')]: [problem(401, 'unauthorized'), { status: 200, body: {} }],
      },
      { bearer: { accessToken: async () => 'token-1', renew } },
    );
    await drop(pdf('a.pdf'));
    transfer(0).respond(200);
    await advance(0);
    expect(renew).toHaveBeenCalledTimes(1);
    expect(row()).toContain('качен, четем го');
  });

  it('when the renewal fails too the row fails, keeps the file, and Try again works after signing in', async () => {
    let live = false;
    mount(
      {
        [CREATE]: [problem(401, 'unauthorized'), ticket('d1')],
        [completeOf('d1')]: { status: 200, body: {} },
      },
      {
        bearer: {
          accessToken: async () => 'token-1',
          renew: async () => (live ? 'token-2' : null),
        },
      },
    );
    await drop(pdf('a.pdf'));
    expect(row()).toContain('не е качен');
    expect(has('drop-retry-1')).toBe(true);
    live = true;
    fireEvent.click(screen.getByTestId('drop-retry-1'));
    await advance(0);
    transfer(0).respond(200);
    await advance(0);
    expect(row()).toContain('качен, четем го');
  });
});

describe('a slow upload', () => {
  it('shows each file and the whole list as progress bars with values, and Cancel stops the transfer', async () => {
    mount({ [CREATE]: ticket('d1') });
    await drop(pdf('slow.pdf'));
    transfer(0).progress(25, 100);
    await advance(0);
    expect(row()).toContain('качва се, 25%');
    expect(screen.getByTestId('drop-progress-1').getAttribute('aria-valuenow')).toBe('25');
    expect(screen.getByTestId('drop-overall').getAttribute('aria-valuenow')).toBe('25');
    transfer(0).progress(80, 100);
    await advance(0);
    expect(screen.getByTestId('drop-progress-1').getAttribute('aria-valuenow')).toBe('80');
    expect(has('drop-clear')).toBe(false); // cannot clear while working
    fireEvent.click(screen.getByTestId('drop-cancel-1'));
    await advance(60_000);
    expect(transfer(0).aborted).toBe(true);
    expect(has('drop-row-1')).toBe(false);
    expect(FakeXhr.all).toHaveLength(1); // the aborted transfer is not repeated
    expect(uploaded).toBe(0);
  });
});
