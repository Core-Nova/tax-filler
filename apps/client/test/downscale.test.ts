import { describe, expect, it } from 'vitest';
import {
  DOWNSCALE_MIN_BYTES,
  UPLOAD_JPEG_QUALITY,
  UPLOAD_MAX_EDGE,
  shrinkAllForUpload,
  shrinkForUpload,
} from '../src/documents/downscale';
import type { PickedFile } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';

const picture = (size: number, type = 'image/jpeg', name = 'p.jpg'): PickedFile => ({
  name,
  type,
  size,
  blob: new Blob(['x']),
});
const BIG = DOWNSCALE_MIN_BYTES * 4;

describe('shrinkForUpload', () => {
  it('uses the smaller copy and asks for the capped size and quality', async () => {
    const fake = createFakePlatform();
    const small = picture(BIG / 4);
    fake.next.downscaled = small;
    expect(await shrinkForUpload(picture(BIG), fake.files)).toBe(small);
    expect(fake.calls).toContain(
      `files.downscaleImage:p.jpg:${UPLOAD_MAX_EDGE}:${UPLOAD_JPEG_QUALITY}`,
    );
  });

  it('never touches a PDF', async () => {
    const fake = createFakePlatform();
    fake.next.downscaled = picture(10);
    const pdf = picture(BIG, 'application/pdf', 'a.pdf');
    expect(await shrinkForUpload(pdf, fake.files)).toBe(pdf);
    expect(fake.calls.some((c) => c.startsWith('files.downscaleImage'))).toBe(false);
  });

  it('sends a small picture as it is without decoding it', async () => {
    const fake = createFakePlatform();
    const tiny = picture(DOWNSCALE_MIN_BYTES - 1);
    expect(await shrinkForUpload(tiny, fake.files)).toBe(tiny);
    expect(fake.calls).toEqual([]);
  });

  it('keeps the original when nothing needs shrinking or the copy is not smaller', async () => {
    const fake = createFakePlatform();
    const original = picture(BIG);
    expect(await shrinkForUpload(original, fake.files)).toBe(original);
    fake.next.downscaled = picture(BIG + 1);
    expect(await shrinkForUpload(original, fake.files)).toBe(original);
  });

  it('keeps the original when the platform cannot or fails', async () => {
    const fake = createFakePlatform();
    const original = picture(BIG);
    const none = { ...fake.files, downscaleImage: undefined };
    expect(await shrinkForUpload(original, none)).toBe(original);
    const broken = { ...fake.files, downscaleImage: () => Promise.reject(new Error('x')) };
    expect(await shrinkForUpload(original, broken)).toBe(original);
  });

  it('handles a batch file by file', async () => {
    const fake = createFakePlatform();
    const small = picture(100);
    fake.next.downscaled = small;
    const pdf = picture(BIG, 'application/pdf', 'a.pdf');
    expect(await shrinkAllForUpload([picture(BIG), pdf], fake.files)).toEqual([small, pdf]);
  });
});
