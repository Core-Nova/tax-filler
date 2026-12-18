// @vitest-environment jsdom
import { createElement } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptureSheet } from '../src/documents/CaptureSheet';
import { CameraScreen } from '../src/features/capture/components/CameraScreen';
import { setUploadQueue } from '../src/features/documents/hooks/uploadQueueInstance';
import { UploadQueue, createBlobHolder } from '../src/features/documents/model/uploadQueue';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';
import { encodeJpeg } from '../src/features/capture/model/imaging';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { PlatformProvider } from '../src/platform';
import { type FakePlatform, createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { rect, rgba, shapeFrame } from './captureFixtures';

const uploaded: string[] = [];

function install() {
  uploaded.length = 0;
  setUploadQueue(
    new UploadQueue({
      store: createMemoryStore(),
      blobs: createBlobHolder(),
      upload: (_api, _case, file) => {
        uploaded.push(`${file.name}:${file.type}`);
        return Promise.resolve('doc');
      },
    }),
  );
}

function pagePicture() {
  return encodeJpeg(
    rgba(60, 40, (x) => (x < 30 ? [240, 240, 240] : [30, 30, 30])),
    0.9,
  );
}

function mount(fake: FakePlatform, props: Partial<Parameters<typeof CameraScreen>[0]> = {}) {
  const done = vi.fn();
  const close = vi.fn();
  const view = renderDom(
    <PlatformProvider adapters={fake}>
      <CameraScreen
        caseId="case-1"
        edgeDetection={false}
        onFinished={done}
        onClose={close}
        {...props}
      />
    </PlatformProvider>,
  );
  return { done, close, view };
}

/**
 * A tap after the screen has settled. The DOM shows a new state at commit, but react-native-web's Pressable takes
 * its handler and its `disabled` in a passive effect that runs a little later (later still on a busy machine): a click
 * in between goes to the old handler (a shutter that was disabled, a "done" that still holds the old page list).
 * Flushing the effects first makes the test tap what the person sees.
 */
const click = async (id: string) => {
  await act(async () => {});
  fireEvent.click(screen.getByTestId(id));
};
const order = () =>
  Array.from(screen.getByTestId('scan-pages').querySelectorAll('[data-testid^="scan-page-"]')).map(
    (e) => e.getAttribute('data-testid'),
  );
const pageCount = () => screen.getByTestId('scan-count').textContent;

beforeEach(() => {
  install();
});
afterEach(() => {
  setUploadQueue(undefined);
  setFlagOverride('documents.camera_scanner', undefined);
});

describe('camera permission', () => {
  it('explains why, asks from a tap and opens the camera once it is granted', async () => {
    const fake = createFakePlatform();
    fake.next.scannerPermission = 'undetermined';
    mount(fake);
    await screen.findByTestId('scan-permission');
    expect(screen.getByText('Нужен е достъп до камерата')).toBeTruthy();
    fake.next.scannerPermission = 'granted';
    await click('scan-allow');
    await screen.findByTestId('scan-camera');
    expect(fake.calls).toContain('scanner.requestPermission');
  });

  it('keeps the gate when the person says no again, and offers the file chooser', async () => {
    const fake = createFakePlatform();
    fake.next.scannerPermission = 'undetermined';
    const { close } = mount(fake);
    await screen.findByTestId('scan-allow');
    fake.next.scannerPermission = 'denied';
    await click('scan-allow');
    await screen.findByTestId('scan-open-settings');
    expect(screen.getByText(/Достъпът до камерата е изключен/)).toBeTruthy();
    expect(screen.queryByTestId('scan-camera')).toBeNull();
    await click('scan-choose-file');
    expect(close).toHaveBeenCalled();
  });

  it('opens the phone settings from the denied screen', async () => {
    const open = vi.fn(() => Promise.resolve());
    const RN = await import('react-native');
    const linking = RN.Linking as unknown as { openSettings: () => Promise<void> };
    linking.openSettings = open;
    const fake = createFakePlatform();
    fake.next.scannerPermission = 'denied';
    mount(fake);
    await screen.findByTestId('scan-open-settings');
    await click('scan-open-settings');
    expect(open).toHaveBeenCalled();
  });
});

describe('taking pages', () => {
  it('takes several pages with the shutter, shows them in a strip and reorders, retakes and deletes', async () => {
    const fake = createFakePlatform();
    mount(fake);
    await screen.findByTestId('scan-camera');
    expect(screen.getByTestId('scan-hint').textContent).toBe(
      'Насочи камерата към документа и натисни бутона',
    );
    await waitFor(() =>
      expect(
        (screen.getByTestId('scan-shutter') as HTMLButtonElement).getAttribute('aria-disabled'),
      ).not.toBe('true'),
    );
    for (let i = 1; i <= 3; i++) {
      await click('scan-shutter');
      await waitFor(() => expect(pageCount()).toBe(`Страници: ${i}`));
    }
    expect(fake.calls.filter((c) => c === 'haptics.impact:light')).toHaveLength(3);
    expect(screen.getByLabelText('Страница 2 от 3')).toBeTruthy();

    // reorder: select page 3 and move it earlier
    await click('scan-earlier');
    expect(order()).toEqual(['scan-page-p1', 'scan-page-p3', 'scan-page-p2']);
    await click('scan-later');
    expect(order()).toEqual(['scan-page-p1', 'scan-page-p2', 'scan-page-p3']);

    // retake page 2: the next shot takes its place and the count stays
    await click('scan-page-p2');
    await click('scan-retake');
    expect(screen.getByTestId('scan-hint').textContent).toBe('Снимаш отново страница 2');
    await click('scan-shutter');
    await waitFor(() => expect(screen.getByTestId('scan-hint').textContent).not.toMatch(/отново/));
    expect(pageCount()).toBe('Страници: 3');

    await click('scan-delete');
    await waitFor(() => expect(pageCount()).toBe('Страници: 2'));
  });

  it('cannot upload before the first page', async () => {
    mount(createFakePlatform());
    await screen.findByTestId('scan-camera');
    expect(screen.getByTestId('scan-done').getAttribute('aria-disabled')).toBe('true');
  });

  it('hands one page to the upload queue as a JPEG', async () => {
    const fake = createFakePlatform();
    fake.next.pictureBytes = pagePicture();
    const { done } = mount(fake);
    await screen.findByTestId('scan-camera');
    await waitFor(() =>
      expect(screen.getByTestId('scan-shutter').getAttribute('aria-disabled')).not.toBe('true'),
    );
    await click('scan-shutter');
    await waitFor(() => expect(pageCount()).toBe('Страници: 1'));
    await click('scan-done');
    await waitFor(() => expect(done).toHaveBeenCalled());
    await waitFor(() => expect(uploaded).toHaveLength(1));
    expect(uploaded[0]).toMatch(/^scan-.*\.jpg:image\/jpeg$/);
  });

  it('hands several pages over as one PDF', async () => {
    const fake = createFakePlatform();
    fake.next.pictureBytes = pagePicture();
    const { done } = mount(fake);
    await screen.findByTestId('scan-camera');
    await waitFor(() =>
      expect(screen.getByTestId('scan-shutter').getAttribute('aria-disabled')).not.toBe('true'),
    );
    for (let i = 1; i <= 2; i++) {
      await click('scan-shutter');
      await waitFor(() => expect(pageCount()).toBe(`Страници: ${i}`));
    }
    await click('scan-done');
    await waitFor(() => expect(done).toHaveBeenCalled());
    await waitFor(() => expect(uploaded).toHaveLength(1));
    expect(uploaded[0]).toMatch(/^scan-.*\.pdf:application\/pdf$/);
  });

  it('says so, and stays, when the file cannot be made', async () => {
    const fake = createFakePlatform();
    fake.next.pictureBytes = new Uint8Array([1, 2, 3]);
    const { done } = mount(fake);
    await screen.findByTestId('scan-camera');
    await waitFor(() =>
      expect(screen.getByTestId('scan-shutter').getAttribute('aria-disabled')).not.toBe('true'),
    );
    await click('scan-shutter');
    await waitFor(() => expect(pageCount()).toBe('Страници: 1'));
    await click('scan-done');
    expect((await screen.findByTestId('scan-error')).textContent).toBe(
      'Не успях да подготвя файла. Опитай пак.',
    );
    expect(done).not.toHaveBeenCalled();
  });

  it('closes from the close link', async () => {
    const { close } = mount(createFakePlatform());
    await screen.findByTestId('scan-camera');
    await click('scan-close');
    expect(close).toHaveBeenCalled();
  });
});

/** Makes the next `n` full pictures of the fake camera fail (or hang until `release`), previews stay as they are. */
function breakShots(fake: FakePlatform, opts: { fail?: number; hold?: boolean } = {}) {
  const Real = fake.scanner.View;
  let fail = opts.fail ?? 0;
  const held: (() => void)[] = [];
  const attempts = { count: 0 };
  fake.scanner.View = (props) =>
    createElement(Real, {
      ...props,
      onReady: (controller) =>
        props.onReady({
          takePicture: (o) => {
            if (o.base64) return controller.takePicture(o);
            attempts.count += 1;
            if (fail > 0) {
              fail -= 1;
              return Promise.reject(new Error('camera'));
            }
            if (!opts.hold) return controller.takePicture(o);
            return new Promise((resolve) => held.push(() => resolve(controller.takePicture(o))));
          },
        }),
    });
  return { attempts, release: () => held.splice(0).forEach((r) => r()) };
}

const shutterOn = () =>
  waitFor(() =>
    expect(screen.getByTestId('scan-shutter').getAttribute('aria-disabled')).not.toBe('true'),
  );

describe('a shot that fails', () => {
  it('says so, frees the shutter and takes the next page', async () => {
    const fake = createFakePlatform();
    breakShots(fake, { fail: 1 });
    mount(fake);
    await screen.findByTestId('scan-camera');
    await shutterOn();
    await click('scan-shutter');
    expect((await screen.findByTestId('scan-error')).textContent).toBe(
      'Не успях да подготвя файла. Опитай пак.',
    );
    expect(pageCount()).toBe('Страници: 0');
    await shutterOn();
    await click('scan-shutter');
    await waitFor(() => expect(pageCount()).toBe('Страници: 1'));
    expect(screen.queryByTestId('scan-error')).toBeNull();
  });

  it('ignores a second press while one shot is in flight, and frees the shutter after it', async () => {
    const fake = createFakePlatform();
    const cam = breakShots(fake, { hold: true });
    mount(fake);
    await screen.findByTestId('scan-camera');
    await shutterOn();
    await click('scan-shutter');
    await click('scan-shutter');
    expect(cam.attempts.count).toBe(1);
    await act(async () => cam.release());
    await waitFor(() => expect(pageCount()).toBe('Страници: 1'));
    await shutterOn();
  });

  it('does nothing with a picture that arrives after the screen was left', async () => {
    const fake = createFakePlatform();
    const cam = breakShots(fake, { hold: true });
    const { view } = mount(fake);
    await screen.findByTestId('scan-camera');
    await shutterOn();
    await click('scan-shutter');
    view.unmount();
    await act(async () => cam.release());
    expect(fake.calls).not.toContain('haptics.impact:light');
  });

  it('does not leave the shutter locked after a failed automatic shot', async () => {
    const grey = shapeFrame(160, 120, rect(30, 20, 130, 100));
    const colour = rgba(160, 120, (x, y) => {
      const v = grey.data[y * 160 + x]!;
      return [v, v, v];
    });
    const fake = createFakePlatform();
    fake.next.previewBase64 = Buffer.from(encodeJpeg(colour, 0.9)).toString('base64');
    const cam = breakShots(fake, { fail: 1 });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      mount(fake, { edgeDetection: true });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      for (let i = 0; i < 30 && pageCount() === 'Страници: 0'; i++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(400);
        });
      }
      expect(cam.attempts.count).toBeGreaterThanOrEqual(2);
      expect(pageCount()).toBe('Страници: 1');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the system scanner', () => {
  it('adds the pages the phone scanner returns, already cropped', async () => {
    const fake = createFakePlatform();
    fake.next.systemScanAvailable = true;
    fake.next.systemScan = { pages: ['file:///s1.jpg', 'file:///s2.jpg'] };
    mount(fake);
    await screen.findByTestId('scan-camera');
    await click('scan-system');
    await waitFor(() => expect(pageCount()).toBe('Страници: 2'));
    expect(fake.calls).toContain('scanner.scanWithSystem');
  });

  it('adds nothing when the person leaves the scanner, and is not offered where it is missing', async () => {
    const fake = createFakePlatform();
    fake.next.systemScanAvailable = true;
    mount(fake);
    await screen.findByTestId('scan-camera');
    await click('scan-system');
    await waitFor(() => expect(fake.calls).toContain('scanner.scanWithSystem'));
    expect(pageCount()).toBe('Страници: 0');
  });

  it('says so and keeps the pages when the phone scanner fails', async () => {
    const fake = createFakePlatform();
    fake.next.systemScanAvailable = true;
    fake.scanner.scanWithSystem = () => Promise.reject(new Error('scanner'));
    mount(fake);
    await screen.findByTestId('scan-camera');
    await click('scan-system');
    expect((await screen.findByTestId('scan-error')).textContent).toBe(
      'Не успях да подготвя файла. Опитай пак.',
    );
    expect(pageCount()).toBe('Страници: 0');
  });

  it('hides the button when the phone has no system scanner', async () => {
    mount(createFakePlatform());
    await screen.findByTestId('scan-camera');
    expect(screen.queryByTestId('scan-system')).toBeNull();
  });
});

describe('edge detection', () => {
  afterEach(() => vi.useRealTimers());

  it('outlines the page and takes the picture by itself when it holds still', async () => {
    const grey = shapeFrame(160, 120, rect(30, 20, 130, 100));
    const colour = rgba(160, 120, (x, y) => {
      const v = grey.data[y * 160 + x]!;
      return [v, v, v];
    });
    const fake = createFakePlatform();
    fake.next.previewBase64 = Buffer.from(encodeJpeg(colour, 0.9)).toString('base64');
    fake.next.pictureBytes = pagePicture();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    mount(fake, { edgeDetection: true });
    await vi.advanceTimersByTimeAsync(10);
    expect(screen.getByTestId('scan-auto').textContent).toBe('Автоматично снимане: включено');
    for (let i = 0; i < 12 && pageCount() === 'Страници: 0'; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
    }
    expect(pageCount()).toBe('Страници: 1');
    expect(fake.calls).toContain('scanner.preview');
    expect(fake.calls).toContain('scanner.picture');
  });

  it('shows the outline while the page is found, and the auto switch turns the loop off', async () => {
    const grey = shapeFrame(160, 120, rect(30, 20, 130, 100));
    const colour = rgba(160, 120, (x, y) => {
      const v = grey.data[y * 160 + x]!;
      return [v, v, v];
    });
    const fake = createFakePlatform();
    fake.next.previewBase64 = Buffer.from(encodeJpeg(colour, 0.9)).toString('base64');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    mount(fake, { edgeDetection: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(screen.getByTestId('scan-outline')).toBeTruthy();
    expect(screen.getByTestId('scan-hint').textContent).toBe('Задръж неподвижно');
    await click('scan-auto');
    expect(screen.getByTestId('scan-auto').textContent).toBe('Автоматично снимане: изключено');
    expect(screen.getByTestId('scan-hint').textContent).toBe(
      'Насочи камерата към документа и натисни бутона',
    );
  });
});

const sheet = (onScan?: () => void) =>
  renderDom(
    <CaptureSheet
      visible
      caseId="c"
      docType={undefined}
      docTitle="Договор"
      onClose={() => undefined}
      onFile={() => undefined}
      onTyped={() => undefined}
      onScan={onScan}
    />,
  );

describe('the entry in the add-a-document sheet', () => {
  it('has no camera button unless the screen gives a way to open it', () => {
    sheet();
    expect(screen.queryByTestId('capture-scan')).toBeNull();
  });

  it('is a named dialog, so aria-modal is allowed on it (axe aria-allowed-attr, J19)', () => {
    sheet();
    const dialog = screen.getByTestId('capture-sheet');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-label')).toBe('Договор');
  });

  it('opens the camera from its button', async () => {
    const open = vi.fn();
    sheet(open);
    await click('capture-scan');
    expect(open).toHaveBeenCalled();
  });
});
