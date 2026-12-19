import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScannerController } from '../../src/platform';
import { createNativeScanner } from '../../src/platform/native/scanner';
import { nativeStubs } from '../stubs/native/modules';
import { stubLocalFiles } from './support';

afterEach(() => vi.unstubAllGlobals());

describe('native scanner: permission and system scanner (expo-camera)', () => {
  it('is available and tells whether the system scanner can be opened', () => {
    const { camera } = nativeStubs();
    const scanner = createNativeScanner();
    expect(scanner.available).toBe(true);
    expect(scanner.systemScanAvailable).toBe(true);
    camera.CameraView.isDocumentScannerAvailable = undefined;
    expect(scanner.systemScanAvailable).toBe(false);
  });

  it('reads the permission without a prompt, and asks with a prompt', async () => {
    const { camera } = nativeStubs();
    const scanner = createNativeScanner();
    expect(await scanner.getPermission()).toBe('undetermined');
    expect(camera.Camera.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(await scanner.requestPermission()).toBe('granted');
  });

  it('reports denied when the person refused and the system will not ask again', async () => {
    nativeStubs().camera.Camera.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    });
    expect(await createNativeScanner().requestPermission()).toBe('denied');
  });

  it('opens the system scanner for pictures and no PDF, and passes its answer on', async () => {
    const { camera } = nativeStubs();
    camera.CameraView.scanDocumentAsync.mockResolvedValue({ pages: ['file:///p1.jpg'] });
    expect(await createNativeScanner().scanWithSystem()).toEqual({ pages: ['file:///p1.jpg'] });
    expect(camera.CameraView.scanDocumentAsync).toHaveBeenCalledWith({
      requestPdf: false,
      quality: 0.9,
    });
  });

  it('answers null when the person leaves the system scanner', async () => {
    expect(await createNativeScanner().scanWithSystem()).toBeNull();
  });
});

function render(onReady = vi.fn(), onError = vi.fn()) {
  const { camera } = nativeStubs();
  const scanner = createNativeScanner();
  renderToStaticMarkup(
    createElement(scanner.View, { onReady, onError, testID: 'scan', accessibilityLabel: 'Scan' }),
  );
  return { props: camera.viewProps[0] ?? {}, onReady, onError };
}

describe('native scanner: the live preview', () => {
  it('shows the back camera and reports a start failure', () => {
    const { props, onError } = render();
    expect(props).toMatchObject({ facing: 'back', testID: 'scan', accessibilityLabel: 'Scan' });
    (props['onMountError'] as () => void)();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('gives the screen a controller once the camera is ready, which takes a picture', async () => {
    const { props, onReady } = render();
    (props['onCameraReady'] as () => void)();
    const controller = onReady.mock.calls[0]?.[0] as ScannerController;
    const shot = { uri: 'file:///s.jpg', width: 10, height: 20 };
    const takePictureAsync = vi.fn(async () => shot);
    (props['ref'] as { current: unknown }).current = { takePictureAsync };
    expect(await controller.takePicture({ quality: 0.8, base64: true })).toEqual(shot);
    expect(takePictureAsync).toHaveBeenCalledWith({ quality: 0.8, base64: true });
  });

  it('answers null from a controller whose camera is gone or fails', async () => {
    const { props, onReady } = render();
    (props['onCameraReady'] as () => void)();
    const controller = onReady.mock.calls[0]?.[0] as ScannerController;
    expect(await controller.takePicture({ quality: 0.8 })).toBeNull();
    const failing = vi.fn(async () => {
      throw new Error('camera_busy');
    });
    (props['ref'] as { current: unknown }).current = { takePictureAsync: failing };
    expect(await controller.takePicture({ quality: 0.8 })).toBeNull();
  });
});

describe('native scanner: picture and file work (expo-image-manipulator, expo-file-system)', () => {
  it('keeps a picture that is already small, only compressing it', async () => {
    const { imageManipulator } = nativeStubs();
    await createNativeScanner().resize('file:///a.jpg', 100, 0.6);
    expect(imageManipulator.manipulateAsync).toHaveBeenLastCalledWith('file:///a.jpg', [], {
      compress: 0.6,
      format: 'jpeg',
    });
  });

  it('caps the long side: width of a landscape picture, height of a portrait one', async () => {
    const { imageManipulator } = nativeStubs();
    const scanner = createNativeScanner();
    imageManipulator.manipulateAsync.mockResolvedValueOnce({ uri: 'u', width: 3000, height: 2000 });
    await scanner.resize('file:///a.jpg', 1000, 0.6);
    expect(imageManipulator.manipulateAsync).toHaveBeenLastCalledWith(
      'file:///a.jpg',
      [{ resize: { width: 1000 } }],
      { compress: 0.6, format: 'jpeg' },
    );
    imageManipulator.manipulateAsync.mockResolvedValueOnce({ uri: 'u', width: 2000, height: 3000 });
    await scanner.resize('file:///b.jpg', 1000, 0.6);
    expect(imageManipulator.manipulateAsync).toHaveBeenLastCalledWith(
      'file:///b.jpg',
      [{ resize: { height: 1000 } }],
      { compress: 0.6, format: 'jpeg' },
    );
  });

  it('reads the bytes of a local file', async () => {
    const { fileSystem } = nativeStubs();
    fileSystem.bytes.mockResolvedValue(new Uint8Array([1, 2, 3]));
    expect(Array.from(await createNativeScanner().readBytes('file:///a.jpg'))).toEqual([1, 2, 3]);
    expect(fileSystem.instances[0]?.parts).toEqual(['file:///a.jpg']);
  });

  it('writes bytes to a cache file and returns it as a file the upload queue can send', async () => {
    stubLocalFiles();
    const { fileSystem } = nativeStubs();
    const bytes = new Uint8Array([9, 8]);
    const file = await createNativeScanner().storeFile(bytes, 'page-1.jpg', 'image/jpeg');
    expect(fileSystem.instances[0]).toMatchObject({
      parts: ['cache-dir', 'page-1.jpg'],
      created: { overwrite: true },
      written: bytes,
    });
    expect(file).toMatchObject({
      name: 'page-1.jpg',
      type: 'image/jpeg',
      size: 2,
      uri: 'file:///cache/page-1.jpg',
    });
  });
});
