// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DocumentsScreen from '../src/app/documents/index';
import type { PickedFile } from '../src/documents/io';
import * as io from '../src/documents/io';
import { MAX_UPLOAD_BYTES } from '../src/documents/logic';
import { errorText } from '../src/i18n/messages';
import { setUploadQueue } from '../src/features/documents/hooks/uploadQueueInstance';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform, type FakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import {
  CASE,
  CREATE,
  DOCS,
  FakeXhr,
  completeOf,
  fakeBff,
  installFakeXhr,
  problem,
  ticket,
  transfer,
  type Reply,
} from './uploadFixtures';

/**
 * L13 / L13a: the documents page, one tile at a time (the capture sheet's file input path): what the person is told when
 * picking or sending a file goes wrong, and that the file is never lost without a word. The file goes through the upload
 * queue, so a failed row keeps it with Try again (when a second try can help) and Cancel. Real `Api`, real queue.
 */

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
const TILE = 'tile-payslip:0';
const LIST = `GET ${DOCS}`;
const me = {
  status: 200,
  body: { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'csrf-1' },
};
const required = [{ docType: 'payslip', required: true, title: { bg: 'Фиш', en: 'Payslip' } }];
const failedDoc = { documentId: 'old-1', status: 'failed', docType: 'payslip' };

let bff: ReturnType<typeof fakeBff>;
let platform: FakePlatform;

function picked(name: string, type = 'application/pdf', size = 1000): PickedFile {
  return { name, type, size, blob: new Blob(['x']) };
}

function mount(
  routes: Record<string, Reply | Reply[]> = {},
  documents: unknown[] = [],
  options: { cameraAvailable?: boolean } = {},
) {
  bff = fakeBff({
    'GET /api/v1/me': me,
    'POST /api/v1/cases': { status: 201, body: { id: CASE } },
    [LIST]: { status: 200, body: { required, documents } },
    ...routes,
  });
  vi.stubGlobal('fetch', bff.fetchImpl);
  platform = createFakePlatform();
  if (options.cameraAvailable === false) platform.camera = { ...platform.camera, available: false };
  return renderDom(
    <PlatformProvider adapters={platform}>
      <DocumentsScreen />
    </PlatformProvider>,
  );
}

async function openSheet() {
  fireEvent.click(await screen.findByTestId(TILE));
  await screen.findByTestId('capture-sheet');
}

async function chooseFile(file: PickedFile | null) {
  pickFile.mockResolvedValueOnce(file);
  fireEvent.click(screen.getByTestId('capture-choose'));
}

/** The reason on the newest failed row of the tile uploads (what the person is told), or undefined. */
const banner = () => {
  const alerts = document.querySelectorAll('[data-testid^="drop-row-"] [role="alert"]');
  return alerts[alerts.length - 1]?.textContent?.split(': ').slice(1).join(': ');
};
const has = (id: string) => screen.queryByTestId(id) !== null;
const tile = () => screen.getByTestId(TILE).getAttribute('aria-label') ?? '';

/** Waits for the newest transfer to start and finishes it with a 200. */
async function sendOk() {
  await waitFor(() => expect(FakeXhr.all.length).toBeGreaterThan(0));
  act(() => transfer(FakeXhr.all.length - 1).respond(200));
}

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0); // no wait between the request layer's own repeats
  installFakeXhr();
  setUploadQueue(undefined);
  pickFile.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('picking the file', () => {
  it('numbers the tiles of the list from 0 for the phone flows, next to the key-based id', async () => {
    mount();
    const first = await screen.findByTestId('document-tile-0');
    expect(first.contains(screen.getByTestId(TILE))).toBe(true);
    expect(has('document-tile-1')).toBe(false);
  });

  it('cancelling the chooser changes nothing: the sheet stays, no message, nothing sent', async () => {
    mount();
    await openSheet();
    await chooseFile(null);
    await waitFor(() => expect(pickFile).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('capture-sheet')).toBeTruthy();
    expect(screen.queryByTestId('capture-error')).toBeNull();
    expect(banner()).toBeUndefined();
    expect(bff.count(CREATE)).toBe(0);
  });

  it('"Take a photo" opens the camera app through the platform and sends the photo like a chosen file', async () => {
    mount({ [CREATE]: ticket('photo-1'), [completeOf('photo-1')]: { status: 202, body: {} } });
    await openSheet();
    platform.next.photo = picked('IMG_0001.jpg', 'image/jpeg');
    fireEvent.click(screen.getByTestId('capture-photo'));
    await sendOk();
    expect(platform.calls).toContain('camera.capturePhoto');
    expect(pickFile).not.toHaveBeenCalled();
    expect(bff.count(CREATE)).toBe(1);
  });

  it('shows no "Take a photo" where the platform has no camera (a desktop browser)', async () => {
    mount({}, [], { cameraAvailable: false });
    await openSheet();
    expect(screen.getByTestId('capture-choose')).toBeTruthy();
    expect(has('capture-photo')).toBe(false);
  });

  it('a file of the wrong type is refused in the sheet with the reason, the sheet stays for another choice', async () => {
    mount();
    await openSheet();
    await chooseFile(picked('photo.gif', 'image/gif'));
    expect((await screen.findByTestId('capture-error')).textContent).toBe('Качи PDF, JPG или PNG.');
    expect(bff.count(CREATE)).toBe(0);
    // the next choice works
    await chooseFile(picked('ok.pdf'));
    await waitFor(() => expect(bff.count(CREATE)).toBe(1));
  });

  it('a file over 20 MB is refused in the sheet with the size rule', async () => {
    mount();
    await openSheet();
    await chooseFile(picked('big.pdf', 'application/pdf', MAX_UPLOAD_BYTES + 1));
    expect((await screen.findByTestId('capture-error')).textContent).toBe(
      'Файлът е по-голям от 20 MB.',
    );
    expect(bff.count(CREATE)).toBe(0);
  });

  it('an empty file is refused as unreadable', async () => {
    mount();
    await openSheet();
    await chooseFile(picked('empty.pdf', 'application/pdf', 0));
    expect((await screen.findByTestId('capture-error')).textContent).toBe(
      'Файлът не може да се прочете.',
    );
  });
});

describe('the server refuses', () => {
  const refusals: [string, number, string, string][] = [
    ['413 file_too_large', 413, 'file_too_large', 'Файлът е по-голям от 20 MB.'],
    ['415 unsupported_content_type', 415, 'unsupported_content_type', 'Качи PDF, JPG или PNG.'],
    ['422 unreadable_file', 422, 'unreadable_file', 'Файлът не може да се прочете.'],
  ];
  for (const [name, status, code, words] of refusals) {
    it(`${name} on registering: the row says why and offers no Try again, nothing is sent to the object store`, async () => {
      mount({ [CREATE]: problem(status, code) });
      await openSheet();
      await chooseFile(picked('a.pdf'));
      await waitFor(() => expect(banner()).toBe(words));
      expect(FakeXhr.all).toHaveLength(0);
      expect(tile()).toContain('нужен');
      expect(bff.count(CREATE)).toBe(1); // not repeated
      expect(has('drop-retry-1')).toBe(false);
      expect(screen.getByTestId('drop-cancel-1').textContent).toBe('Махни');
    });
  }

  for (const code of ['malware_detected', 'polyglot_file', 'active_content']) {
    it(`${code} on complete: a specific text, no Try again, and the person can choose another file`, async () => {
      mount({ [CREATE]: ticket('d1'), [completeOf('d1')]: problem(422, code) });
      await openSheet();
      await chooseFile(picked('a.pdf'));
      await sendOk();
      await waitFor(() => expect(banner()).toBe(errorText('bg', code)));
      expect(banner()).not.toBe(errorText('bg', 'generic'));
      expect(tile()).toContain('нужен');
      expect(has('drop-retry-1')).toBe(false);
    });
  }

  it('a file the server already has (409): a plain message, the file is kept and Try again sends it', async () => {
    mount({
      [CREATE]: [problem(409, 'document_exists'), ticket('d2')],
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await openSheet();
    await chooseFile(picked('same.pdf'));
    await waitFor(() => expect(banner()).toBe('Нещо се обърка. Опитай отново.'));
    fireEvent.click(screen.getByTestId('drop-retry-1'));
    await sendOk();
    await waitFor(() => expect(bff.count(completeOf('d2'))).toBe(1));
    expect(banner()).toBeUndefined();
  });
});

describe('the connection fails', () => {
  it('the request layer gives up offline: the file waits, says "no connection" and goes by itself', async () => {
    mount({
      [CREATE]: ['offline', 'offline', 'offline', ticket('d1')],
      [completeOf('d1')]: { status: 200, body: {} },
    });
    await openSheet();
    await chooseFile(picked('a.pdf'));
    await waitFor(() =>
      expect(screen.getByTestId('drop-row-1').textContent).toContain(
        'няма връзка, пробваме пак (опит 1)',
      ),
    );
    expect(tile()).toContain('качва се');
    await sendOk();
    await waitFor(() => expect(bff.count(completeOf('d1'))).toBe(1));
    expect(banner()).toBeUndefined();
  });

  it('the device is offline: "No connection" at once, nothing is called, the file stays and Try again works once back online', async () => {
    mount({
      [CREATE]: ticket('d1'),
      [completeOf('d1')]: { status: 200, body: {} },
    });
    platform.next.online = false;
    await openSheet();
    await chooseFile(picked('a.pdf'));
    await waitFor(() => expect(banner()).toBe('Няма връзка. Опитай отново.'));
    expect(bff.count(CREATE)).toBe(0);
    expect(tile()).toContain('нужен');
    platform.next.online = true;
    fireEvent.click(screen.getByTestId('drop-retry-1'));
    await sendOk();
    await waitFor(() => expect(bff.count(completeOf('d1'))).toBe(1));
    expect(banner()).toBeUndefined();
  });

  it('the PUT drops half way: the row keeps the file, says "no connection" and sends it again from zero', async () => {
    mount({
      [CREATE]: [ticket('d1'), ticket('d2')],
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await openSheet();
    await chooseFile(picked('a.pdf'));
    await waitFor(() => expect(FakeXhr.all).toHaveLength(1));
    act(() => transfer(0).progress(50, 100));
    await waitFor(() => expect(tile()).toContain('качва се 50%'));
    act(() => transfer(0).dropConnection());
    await waitFor(() =>
      expect(screen.getByTestId('drop-row-1').textContent).toContain('няма връзка, пробваме пак'),
    );
    expect(bff.count(completeOf('d1'))).toBe(0);
    await waitFor(() => expect(FakeXhr.all).toHaveLength(2));
    act(() => transfer(1).respond(200));
    await waitFor(() => expect(bff.count(completeOf('d2'))).toBe(1));
    expect(banner()).toBeUndefined();
  });

  it('complete fails after a good PUT: the row says so, keeps the file, and Try again sends it from zero', async () => {
    mount({
      [CREATE]: [ticket('d1'), ticket('d2')],
      [completeOf('d1')]: problem(422, 'size_mismatch'),
      [completeOf('d2')]: { status: 200, body: {} },
    });
    await openSheet();
    await chooseFile(picked('a.pdf'));
    await sendOk();
    await waitFor(() => expect(banner()).toBe('Файлът не се качи докрай. Опитай отново.'));
    expect(tile()).toContain('нужен');
    fireEvent.click(screen.getByTestId('drop-retry-1'));
    await waitFor(() => expect(FakeXhr.all).toHaveLength(2));
    act(() => transfer(1).respond(200));
    await waitFor(() => expect(bff.count(completeOf('d2'))).toBe(1));
    await waitFor(() => expect(banner()).toBeUndefined());
  });
});

describe('the session ends', () => {
  it('a 401 on registering: a general message, the file is kept and goes through with Try again', async () => {
    mount({
      [CREATE]: [problem(401, 'unauthorized'), ticket('d1')],
      [completeOf('d1')]: { status: 200, body: {} },
    });
    await openSheet();
    await chooseFile(picked('a.pdf'));
    await waitFor(() => expect(banner()).toBe('Нещо се обърка. Опитай отново.'));
    fireEvent.click(screen.getByTestId('drop-retry-1'));
    await sendOk();
    await waitFor(() => expect(bff.count(completeOf('d1'))).toBe(1));
    expect(banner()).toBeUndefined();
  });
});

describe('cancelling', () => {
  it('Cancel on a file that is travelling stops it, takes the row off and opens the tile again', async () => {
    mount({ [CREATE]: ticket('d1'), [completeOf('d1')]: { status: 200, body: {} } });
    await openSheet();
    await chooseFile(picked('a.pdf'));
    await waitFor(() => expect(FakeXhr.all).toHaveLength(1));
    act(() => transfer(0).progress(30, 100));
    await waitFor(() => expect(screen.getByTestId('drop-progress-1')).toBeTruthy());
    fireEvent.click(screen.getByTestId('drop-cancel-1'));
    await waitFor(() => expect(has('drop-row-1')).toBe(false));
    expect(FakeXhr.all[0]?.aborted).toBe(true);
    expect(tile()).toContain('нужен');
    expect(bff.count(completeOf('d1'))).toBe(0);
  });
});

describe('a slow upload', () => {
  it('shows the percentage on the tile while the file travels; the tile cannot be pressed again meanwhile', async () => {
    mount({ [CREATE]: ticket('d1'), [completeOf('d1')]: { status: 200, body: {} } });
    await openSheet();
    await chooseFile(picked('slow.pdf'));
    await waitFor(() => expect(FakeXhr.all).toHaveLength(1));
    act(() => transfer(0).progress(10, 100));
    await waitFor(() => expect(tile()).toBe('Фиш, качва се 10%'));
    act(() => transfer(0).progress(70, 100));
    await waitFor(() => expect(tile()).toBe('Фиш, качва се 70%'));
    expect(screen.getByTestId(TILE).getAttribute('aria-disabled')).toBe('true');
    act(() => transfer(0).respond(200));
    await waitFor(() => expect(bff.count(completeOf('d1'))).toBe(1));
  });
});

describe('the scan comes back unreadable', () => {
  it('says "we could not read it", offers a new file or typing the values, and keeps the old record until a new file is in', async () => {
    mount(
      {
        [CREATE]: ticket('d2'),
        [completeOf('d2')]: problem(422, 'size_mismatch'),
        [`DELETE ${DOCS}/old-1`]: { status: 204 },
      },
      [failedDoc],
    );
    expect((await screen.findByTestId(TILE)).getAttribute('aria-label')).toBe(
      'Фиш, не успяхме да го прочетем',
    );
    expect(screen.getByTestId(TILE).getAttribute('aria-disabled')).not.toBe('true');
    await openSheet();
    expect(screen.getByTestId('capture-choose')).toBeTruthy();
    expect(screen.getByTestId('capture-none').textContent).toBe('Нямам го');
    await chooseFile(picked('better.pdf'));
    await sendOk();
    await waitFor(() => expect(banner()).toBeDefined());
    expect(bff.count(`DELETE ${DOCS}/old-1`)).toBe(0); // the new upload failed: the old record is not removed
  });

  it('a good new file replaces the unreadable record', async () => {
    mount(
      {
        [CREATE]: ticket('d2'),
        [completeOf('d2')]: { status: 200, body: {} },
        [`DELETE ${DOCS}/old-1`]: { status: 204 },
      },
      [failedDoc],
    );
    await screen.findByTestId(TILE);
    await openSheet();
    await chooseFile(picked('better.pdf'));
    await sendOk();
    await waitFor(() => expect(bff.count(`DELETE ${DOCS}/old-1`)).toBe(1));
    expect(banner()).toBeUndefined();
  });

  it('"I do not have it" opens the form to type the values', async () => {
    mount({}, [failedDoc]);
    await screen.findByTestId(TILE);
    await openSheet();
    fireEvent.click(screen.getByTestId('capture-none'));
    expect(await screen.findByText('Въведи стойностите')).toBeTruthy();
  });

  it('a record the server rejected (status rejected) reads the same way', async () => {
    mount({}, [{ documentId: 'r1', status: 'rejected', docType: 'payslip' }]);
    expect((await screen.findByTestId(TILE)).getAttribute('aria-label')).toBe(
      'Фиш, не успяхме да го прочетем',
    );
  });
});
