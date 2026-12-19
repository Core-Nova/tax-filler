import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNativeFiles } from '../../src/platform/native/files';
import type { PickedFile } from '../../src/platform';
import { nativeStubs } from '../stubs/native/modules';
import { stubLocalFiles } from './support';

afterEach(() => vi.unstubAllGlobals());

function picture(uri?: string): PickedFile {
  return { name: 'scan.PNG', type: 'image/png', size: 5, blob: new Blob(['x']), uri };
}

describe('native files: the document picker (expo-document-picker)', () => {
  it('copies the file to the cache and accepts any type when none is named', async () => {
    const { documentPicker } = nativeStubs();
    await createNativeFiles().pickFile();
    expect(documentPicker.getDocumentAsync).toHaveBeenCalledWith({
      type: ['*/*'],
      copyToCacheDirectory: true,
    });
  });

  it('passes the accepted types on', async () => {
    const { documentPicker } = nativeStubs();
    await createNativeFiles().pickFile({ accept: ['application/pdf', 'image/jpeg'] });
    expect(documentPicker.getDocumentAsync).toHaveBeenCalledWith({
      type: ['application/pdf', 'image/jpeg'],
      copyToCacheDirectory: true,
    });
  });

  it('returns null when the person cancels', async () => {
    const fetched = stubLocalFiles();
    expect(await createNativeFiles().pickFile()).toBeNull();
    expect(fetched).toEqual([]);
  });

  it('returns the chosen file with its name, type, size and local address', async () => {
    stubLocalFiles();
    nativeStubs().documentPicker.getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/a.pdf', name: 'a.pdf', mimeType: 'application/pdf', size: 9 }],
    });
    const file = await createNativeFiles().pickFile();
    expect(file).toMatchObject({
      name: 'a.pdf',
      type: 'application/pdf',
      size: 9,
      uri: 'file:///cache/a.pdf',
    });
  });

  it('falls back to the type the file system reports, then to a generic one', async () => {
    stubLocalFiles({ 'file:///cache/b': 'image/webp' });
    nativeStubs().documentPicker.getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/b' }],
    });
    expect((await createNativeFiles().pickFile())?.type).toBe('image/webp');
    stubLocalFiles();
    expect((await createNativeFiles().pickFile())?.type).toBe('application/octet-stream');
  });

  it('reads the bytes of a picked file', async () => {
    const bytes = await createNativeFiles().readBytes(picture());
    expect(Array.from(bytes)).toEqual([120]);
  });

  it('has no multi-file picker and no save-to-disk: the system picker takes one file at a time', () => {
    const files = createNativeFiles();
    expect(files.available).toBe(true);
    expect(files.pickFiles).toBeUndefined();
    expect(files.saveBlob).toBeUndefined();
  });
});

describe('native files: downscaling a picture (expo-image-manipulator)', () => {
  it('does nothing for a file without a local address', async () => {
    expect(await createNativeFiles().downscaleImage?.(picture(), 100, 0.8)).toBeNull();
    expect(nativeStubs().imageManipulator.manipulateAsync).not.toHaveBeenCalled();
  });

  it('returns null for a picture that is small enough', async () => {
    const { imageManipulator } = nativeStubs();
    imageManipulator.manipulateAsync.mockResolvedValue({
      uri: 'file:///p',
      width: 80,
      height: 100,
    });
    expect(await createNativeFiles().downscaleImage?.(picture('file:///p'), 100, 0.8)).toBeNull();
    expect(imageManipulator.manipulateAsync).toHaveBeenCalledTimes(1);
  });

  it('resizes the long side and returns a JPEG named after the original', async () => {
    stubLocalFiles();
    const { imageManipulator } = nativeStubs();
    imageManipulator.manipulateAsync
      .mockResolvedValueOnce({ uri: 'file:///probe', width: 4000, height: 3000 })
      .mockResolvedValueOnce({ uri: 'file:///small', width: 1000, height: 750 });
    const small = await createNativeFiles().downscaleImage?.(picture('file:///p'), 1000, 0.7);
    expect(small).toMatchObject({ name: 'scan.jpg', type: 'image/jpeg', uri: 'file:///small' });
    expect(imageManipulator.manipulateAsync).toHaveBeenLastCalledWith(
      'file:///probe',
      [{ resize: { width: 1000 } }],
      { compress: 0.7, format: 'jpeg' },
    );
  });

  it('resizes the height when the picture is taller than wide', async () => {
    stubLocalFiles();
    const { imageManipulator } = nativeStubs();
    imageManipulator.manipulateAsync
      .mockResolvedValueOnce({ uri: 'file:///probe', width: 3000, height: 4000 })
      .mockResolvedValueOnce({ uri: 'file:///small', width: 750, height: 1000 });
    await createNativeFiles().downscaleImage?.(picture('file:///p'), 1000, 0.7);
    expect(imageManipulator.manipulateAsync).toHaveBeenLastCalledWith(
      'file:///probe',
      [{ resize: { height: 1000 } }],
      { compress: 0.7, format: 'jpeg' },
    );
  });

  it('never throws: a picture that cannot be decoded gives null', async () => {
    nativeStubs().imageManipulator.manipulateAsync.mockRejectedValue(new Error('not_a_picture'));
    expect(await createNativeFiles().downscaleImage?.(picture('file:///p'), 100, 0.8)).toBeNull();
  });
});
