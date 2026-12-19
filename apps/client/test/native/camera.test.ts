import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNativeCamera } from '../../src/platform/native/camera';
import { nativeStubs } from '../stubs/native/modules';
import { stubLocalFiles } from './support';

afterEach(() => vi.unstubAllGlobals());

describe('native camera (expo-image-picker)', () => {
  it('is available and reports a granted permission', async () => {
    const camera = createNativeCamera();
    expect(camera.available).toBe(true);
    expect(await camera.requestPermission()).toBe('granted');
  });

  it('reports denied when the person refuses the camera', async () => {
    nativeStubs().imagePicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false });
    expect(await createNativeCamera().requestPermission()).toBe('denied');
  });

  it('asks for one picture, images only', async () => {
    const { imagePicker } = nativeStubs();
    await createNativeCamera().capturePhoto();
    expect(imagePicker.launchCameraAsync).toHaveBeenCalledWith({
      mediaTypes: ['images'],
      quality: 0.9,
    });
  });

  it('returns null when the person closes the camera, without reading any file', async () => {
    const fetched = stubLocalFiles();
    expect(await createNativeCamera().capturePhoto()).toBeNull();
    expect(fetched).toEqual([]);
  });

  it('returns null when the camera hands back no picture', async () => {
    nativeStubs().imagePicker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [] });
    expect(await createNativeCamera().capturePhoto()).toBeNull();
    nativeStubs().imagePicker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: null,
    });
    expect(await createNativeCamera().capturePhoto()).toBeNull();
  });

  it('turns the picture into a file with its local address, name and a JPEG type', async () => {
    stubLocalFiles();
    nativeStubs().imagePicker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/shot-1.jpg', fileName: 'shot-1.jpg', fileSize: 5 }],
    });
    const file = await createNativeCamera().capturePhoto();
    expect(file).toMatchObject({
      name: 'shot-1.jpg',
      type: 'image/jpeg',
      size: 5,
      uri: 'file:///cache/shot-1.jpg',
    });
    expect(await file?.blob.text()).toBe('bytes');
  });

  it('names a picture without a file name after the last part of its address', async () => {
    stubLocalFiles();
    nativeStubs().imagePicker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/IMG_0001.jpg' }],
    });
    expect((await createNativeCamera().capturePhoto())?.name).toBe('IMG_0001.jpg');
  });
});
