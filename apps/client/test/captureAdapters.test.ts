import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createWebAdapters } from '../src/platform/web';
import { createWebScanner } from '../src/platform/web/scanner';
import { permissionOf } from '../src/platform/native/scanner';

describe('web scanner', () => {
  it('is unavailable: no permission, no system scanner, and its picture work refuses', async () => {
    const scanner = createWebScanner();
    expect(scanner.available).toBe(false);
    expect(scanner.systemScanAvailable).toBe(false);
    expect(await scanner.getPermission()).toBe('unavailable');
    expect(await scanner.requestPermission()).toBe('unavailable');
    expect(await scanner.scanWithSystem()).toBeNull();
    expect(
      renderToStaticMarkup(
        createElement(scanner.View, { onReady: () => undefined, onError: () => undefined }),
      ),
    ).toBe('');
    await expect(scanner.resize('x', 1, 1)).rejects.toThrow('scanner_unavailable');
    await expect(scanner.readBytes('x')).rejects.toThrow('scanner_unavailable');
    await expect(scanner.storeFile(new Uint8Array(), 'a', 'b')).rejects.toThrow(
      'scanner_unavailable',
    );
  });

  it('is part of the web adapters, so the file chooser stays the only way to add a file there', () => {
    expect(createWebAdapters().scanner.available).toBe(false);
  });
});

describe('native camera permission', () => {
  it('reads the system answer', () => {
    expect(permissionOf({ granted: true })).toBe('granted');
    expect(permissionOf({ granted: false, canAskAgain: true })).toBe('undetermined');
    expect(permissionOf({ granted: false })).toBe('undetermined');
    expect(permissionOf({ granted: false, canAskAgain: false })).toBe('denied');
    expect(permissionOf({ granted: false, status: 'denied' })).toBe('denied');
  });
});
