import type { Scanner } from '../types';

/** The browser keeps the file chooser (and the phone-browser photo option); there is no live scanner. */
const refuse = () => Promise.reject(new Error('scanner_unavailable'));

export function createWebScanner(): Scanner {
  return {
    available: false,
    systemScanAvailable: false,
    getPermission: () => Promise.resolve('unavailable'),
    requestPermission: () => Promise.resolve('unavailable'),
    View: () => null,
    scanWithSystem: () => Promise.resolve(null),
    resize: refuse,
    readBytes: refuse,
    storeFile: refuse,
  };
}
