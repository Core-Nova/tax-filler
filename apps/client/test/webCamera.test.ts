// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createWebCamera, isPhoneBrowser } from '../src/platform/web/camera';

const traits = (userAgent: string, maxTouchPoints = 0, coarsePointer = false) => ({
  userAgent,
  maxTouchPoints,
  coarsePointer,
});

afterEach(() => {
  for (const n of Array.from(document.querySelectorAll<HTMLInputElement>('input[type=file]')))
    n.remove();
});

describe('the phone browser check', () => {
  it('counts Android and iPhone browsers', () => {
    expect(isPhoneBrowser(traits('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari'))).toBe(
      true,
    );
    expect(isPhoneBrowser(traits('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'))).toBe(
      true,
    );
  });

  it('counts an iPad that says "Macintosh" by its touch screen and coarse pointer', () => {
    expect(isPhoneBrowser(traits('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, true))).toBe(
      true,
    );
  });

  it('leaves out desktops, touch-screen laptops included', () => {
    expect(isPhoneBrowser(traits('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'))).toBe(false);
    expect(isPhoneBrowser(traits('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10, false))).toBe(
      false,
    );
  });
});

describe('the web camera', () => {
  it('on a phone opens a file input that asks for the rear camera and takes only pictures', () => {
    const camera = createWebCamera(() => true);
    expect(camera.available).toBe(true);
    void camera.capturePhoto();
    const input = document.querySelector<HTMLInputElement>('input[type=file]');
    expect(input?.getAttribute('capture')).toBe('environment');
    expect(input?.accept).toBe('image/jpeg,image/png');
  });

  it('on a desktop is unavailable and opens nothing', async () => {
    const camera = createWebCamera(() => false);
    expect(camera.available).toBe(false);
    expect(await camera.requestPermission()).toBe('unavailable');
    expect(await camera.capturePhoto()).toBeNull();
    expect(document.querySelector('input[type=file]')).toBeNull();
  });
});
