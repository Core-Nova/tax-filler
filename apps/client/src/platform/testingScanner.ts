import { createElement, useEffect } from 'react';
import type { Scanner, ScannerPermission, ScannerViewProps, SystemScan } from './types';

/** What a test scripts about the scanner; lives inside `FakePlatform.next`. */
export interface FakeScannerState {
  scannerPermission: ScannerPermission;
  /** The preview frame (base64 JPEG) the camera hands out. */
  previewBase64: string | undefined;
  /** What `readBytes` returns for any picture. */
  pictureBytes: Uint8Array;
  systemScan: SystemScan | null;
  systemScanAvailable: boolean;
}

export function fakeScannerState(): FakeScannerState {
  return {
    scannerPermission: 'granted',
    previewBase64: undefined,
    pictureBytes: new Uint8Array(0),
    systemScan: null,
    systemScanAvailable: false,
  };
}

/** The shots of one fake camera are numbered, so a test can tell pictures apart. */
function fakeView(calls: string[], state: FakeScannerState) {
  let shots = 0;
  return function FakeScannerView({ onReady, testID }: ScannerViewProps) {
    useEffect(() => {
      onReady({
        takePicture: ({ base64 }) => {
          calls.push(base64 ? 'scanner.preview' : 'scanner.picture');
          shots += 1;
          return Promise.resolve(
            base64
              ? {
                  uri: 'file:///preview.jpg',
                  width: 160,
                  height: 120,
                  base64: state.previewBase64 ?? '',
                }
              : { uri: `file:///shot-${shots}.jpg`, width: 800, height: 600 },
          );
        },
      });
      // the real camera reports "ready" once, when it starts
    }, []);
    return createElement('div', { 'data-testid': testID });
  };
}

/** A scripted scanner: no camera, but the same calls and answers; `state` is read at the time of each call. */
export function createFakeScanner(calls: string[], state: FakeScannerState): Scanner {
  return {
    available: true,
    get systemScanAvailable() {
      return state.systemScanAvailable;
    },
    getPermission: () => Promise.resolve(state.scannerPermission),
    requestPermission: () => {
      calls.push('scanner.requestPermission');
      return Promise.resolve(state.scannerPermission);
    },
    View: fakeView(calls, state),
    scanWithSystem: () => {
      calls.push('scanner.scanWithSystem');
      return Promise.resolve(state.systemScan);
    },
    resize: (uri, maxEdge) =>
      Promise.resolve({ uri: `${uri}#${maxEdge}`, width: maxEdge, height: maxEdge }),
    readBytes: () => Promise.resolve(state.pictureBytes),
    storeFile: (bytes, name, type) => {
      calls.push(`scanner.storeFile:${name}`);
      return Promise.resolve({
        name,
        type,
        size: bytes.length,
        blob: new Blob([bytes as BlobPart], { type }),
      });
    },
  };
}
