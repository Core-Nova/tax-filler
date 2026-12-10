import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider, usePlatform } from '../src/platform';
import { createFakePlatform, fakeFile } from '../src/platform/testing';
import { createWebAdapters } from '../src/platform/web';
import { createWebBiometrics } from '../src/platform/web/biometrics';
import { createWebHaptics } from '../src/platform/web/haptics';
import { createWebSecureStorage } from '../src/platform/web/secureStorage';
import { createWebShare } from '../src/platform/web/share';

afterEach(() => vi.unstubAllGlobals());

describe('web secure storage', () => {
  it('keeps values in memory only and never touches web storage', async () => {
    const local = { setItem: vi.fn(), getItem: vi.fn() };
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', local);
    const s = createWebSecureStorage();
    expect(s.persistent).toBe(false);
    await s.setItem('refresh', 'token');
    expect(await s.getItem('refresh')).toBe('token');
    await s.removeItem('refresh');
    expect(await s.getItem('refresh')).toBeNull();
    expect(local.setItem).not.toHaveBeenCalled();
  });

  it('does not share values between instances', async () => {
    const a = createWebSecureStorage();
    await a.setItem('k', 'v');
    expect(await createWebSecureStorage().getItem('k')).toBeNull();
  });
});

describe('web biometrics', () => {
  it('is unavailable and always refuses', async () => {
    const b = createWebBiometrics();
    expect(b.available).toBe(false);
    expect(await b.isEnrolled()).toBe(false);
    expect(await b.authenticate('why')).toBe(false);
  });
});

describe('web haptics', () => {
  it('is a no-op without navigator.vibrate', async () => {
    const h = createWebHaptics({});
    expect(h.available).toBe(false);
    await expect(h.impact('light')).resolves.toBeUndefined();
  });

  it('vibrates when the browser can', async () => {
    const vibrate = vi.fn(() => true);
    const h = createWebHaptics({ vibrate });
    expect(h.available).toBe(true);
    await h.impact('heavy');
    await h.notify('success');
    await h.selection();
    expect(vibrate).toHaveBeenNthCalledWith(1, 40);
    expect(vibrate).toHaveBeenNthCalledWith(2, [10, 30, 10]);
    expect(vibrate).toHaveBeenNthCalledWith(3, 5);
  });
});

describe('web share', () => {
  it('is unavailable without the Web Share API', async () => {
    const s = createWebShare({});
    expect(s.available).toBe(false);
    expect(await s.share({ text: 'hi' })).toBe('unavailable');
  });

  it('reports shared and dismissed', async () => {
    const ok = createWebShare({ share: vi.fn(() => Promise.resolve()) });
    expect(await ok.share({ title: 't', url: 'https://x.test' })).toBe('shared');
    const abort = createWebShare({ share: vi.fn(() => Promise.reject(new Error('abort'))) });
    expect(await abort.share({ text: 'hi' })).toBe('dismissed');
  });
});

describe('web files and camera without a document', () => {
  it('are unavailable and resolve null', async () => {
    const a = createWebAdapters();
    expect(a.files.available).toBe(false);
    expect(a.camera.available).toBe(false);
    expect(await a.files.pickFile()).toBeNull();
    expect(await a.camera.capturePhoto()).toBeNull();
    expect(await a.camera.requestPermission()).toBe('unavailable');
  });

  it('reads the bytes of a file', async () => {
    const a = createWebAdapters();
    const bytes = await a.files.readBytes(fakeFile('a.txt', 'abc', 'text/plain'));
    expect(Array.from(bytes)).toEqual([97, 98, 99]);
  });
});

function Probe({ expected }: { expected: unknown }) {
  return createElement('span', null, usePlatform() === expected ? 'fake' : 'other');
}

describe('fakes and provider', () => {
  it('records calls and scripts answers', async () => {
    const fake = createFakePlatform();
    fake.next.pickedFile = fakeFile();
    fake.next.biometricOk = false;
    expect((await fake.files.pickFile())?.name).toBe('doc.pdf');
    expect(await fake.biometrics.authenticate('approve')).toBe(false);
    await fake.haptics.notify('error');
    await fake.secureStorage.setItem('a', 'b');
    await fake.share.share({ text: 'x' });
    expect(fake.calls).toEqual([
      'files.pickFile',
      'biometrics.authenticate:approve',
      'haptics.notify:error',
    ]);
    expect(fake.stored.get('a')).toBe('b');
    expect(fake.shared).toEqual([{ text: 'x' }]);
  });

  it('injects fakes through the provider and fails without one', () => {
    const fake = createFakePlatform();
    const html = renderToStaticMarkup(
      createElement(PlatformProvider, {
        adapters: fake,
        children: createElement(Probe, { expected: fake }),
      }),
    );
    expect(html).toContain('fake');
    expect(() => renderToStaticMarkup(createElement(Probe, { expected: fake }))).toThrow(
      'PlatformProvider missing',
    );
  });
});
