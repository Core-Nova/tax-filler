import type {
  Biometrics,
  Camera,
  Clipboard,
  Files,
  Haptics,
  LiveEvents,
  LiveHandlers,
  PickedFile,
  PlatformAdapters,
  Push,
  ScreenPrivacy,
  PushPermission,
  SecureStorage,
  Share,
  ShareContent,
  ShareResult,
} from './types';
import { type FakeScannerState, createFakeScanner, fakeScannerState } from './testingScanner';

/** Fakes for tests: scripted answers plus a record of what the code under test called. */
export interface FakePlatform extends PlatformAdapters {
  calls: string[];
  stored: Map<string, string>;
  shared: ShareContent[];
  /** The texts put on the clipboard. */
  copied: string[];
  /** The listeners opened on the live source, with the address each was opened on. */
  live: { url: string; handlers: LiveHandlers; closed: boolean }[];
  /** Listeners of notification taps; call each with a link to simulate a tap. */
  pushListeners: ((link: string) => void)[];
  next: FakeScannerState & {
    pickedFile: PickedFile | null;
    /** What `pickFiles` hands over (AF11 bulk upload). */
    pickedFiles: PickedFile[];
    /** What `isOnline` says (default true). */
    online: boolean;
    /** What `downscaleImage` hands back; null means "nothing to shrink". */
    downscaled: PickedFile | null;
    photo: PickedFile | null;
    biometricOk: boolean;
    /** What `isEnrolled` says (default true). */
    biometricEnrolled: boolean;
    shareResult: ShareResult;
    /** What `clipboard.copy` answers (default true). */
    copyWorks: boolean;
    pushPermission: PushPermission;
    pushToken: string | null;
    initialLink: string | null;
  };
}

export function fakeFile(name = 'doc.pdf', content = 'x', type = 'application/pdf'): PickedFile {
  const blob = new Blob([content], { type });
  return { name, type, size: blob.size, blob };
}

function createFakeFiles(calls: string[], next: FakePlatform['next']): Files {
  const files: Files = {
    available: true,
    isOnline: () => next.online,
    pickFile: () => {
      calls.push('files.pickFile');
      return Promise.resolve(next.pickedFile);
    },
    pickFiles: () => {
      calls.push('files.pickFiles');
      return Promise.resolve(next.pickedFiles);
    },
    saveBlob: (name) => {
      calls.push(`files.saveBlob:${name}`);
      return Promise.resolve(true);
    },
    readBytes: async (f) => new Uint8Array(await f.blob.arrayBuffer()),
    downscaleImage: (f, maxEdge, quality) => {
      calls.push(`files.downscaleImage:${f.name}:${maxEdge}:${quality}`);
      return Promise.resolve(next.downscaled);
    },
  };
  return files;
}

function createFakePush(
  calls: string[],
  next: FakePlatform['next'],
  pushListeners: FakePlatform['pushListeners'],
): Push {
  const push: Push = {
    available: true,
    platform: 'android',
    requestPermission: () => {
      calls.push('push.requestPermission');
      return Promise.resolve(next.pushPermission);
    },
    getToken: () => Promise.resolve(next.pushPermission === 'granted' ? next.pushToken : null),
    initialLink: () => Promise.resolve(next.initialLink),
    onOpen: (listener) => {
      pushListeners.push(listener);
      return () => {
        const at = pushListeners.indexOf(listener);
        if (at >= 0) pushListeners.splice(at, 1);
      };
    },
  };
  return push;
}

export function createFakePlatform(): FakePlatform {
  const calls: string[] = [];
  const stored = new Map<string, string>();
  const shared: ShareContent[] = [];
  const copied: string[] = [];
  const live: FakePlatform['live'] = [];
  const pushListeners: FakePlatform['pushListeners'] = [];
  const next: FakePlatform['next'] = {
    pickedFile: null,
    pickedFiles: [],
    online: true,
    downscaled: null,
    photo: null,
    biometricOk: true,
    biometricEnrolled: true,
    shareResult: 'shared',
    copyWorks: true,
    pushPermission: 'granted',
    pushToken: 'ExponentPushToken[test]',
    initialLink: null,
    ...fakeScannerState(),
  };
  const secureStorage: SecureStorage = {
    available: true,
    persistent: false,
    getItem: (k) => Promise.resolve(stored.get(k) ?? null),
    setItem: (k, v) => {
      stored.set(k, v);
      return Promise.resolve();
    },
    removeItem: (k) => {
      stored.delete(k);
      return Promise.resolve();
    },
  };
  const camera: Camera = {
    available: true,
    requestPermission: () => Promise.resolve('granted'),
    capturePhoto: () => {
      calls.push('camera.capturePhoto');
      return Promise.resolve(next.photo);
    },
  };
  const scanner = createFakeScanner(calls, next);
  const files = createFakeFiles(calls, next);
  const share: Share = {
    available: true,
    share: (content) => {
      shared.push(content);
      return Promise.resolve(next.shareResult);
    },
  };
  const clipboard: Clipboard = {
    available: true,
    copy: (text) => {
      if (next.copyWorks) copied.push(text);
      return Promise.resolve(next.copyWorks);
    },
  };
  const biometrics: Biometrics = {
    available: true,
    isEnrolled: () => Promise.resolve(next.biometricEnrolled),
    authenticate: (reason) => {
      calls.push(`biometrics.authenticate:${reason}`);
      return Promise.resolve(next.biometricOk);
    },
  };
  const screenPrivacy: ScreenPrivacy = {
    available: true,
    preventCapture: (key) => Promise.resolve(void calls.push(`screenPrivacy.prevent:${key}`)),
    allowCapture: (key) => Promise.resolve(void calls.push(`screenPrivacy.allow:${key}`)),
  };
  const haptics: Haptics = {
    available: true,
    impact: (s) => Promise.resolve(void calls.push(`haptics.impact:${s}`)),
    notify: (k) => Promise.resolve(void calls.push(`haptics.notify:${k}`)),
    selection: () => Promise.resolve(void calls.push('haptics.selection')),
  };
  const liveEvents: LiveEvents = {
    available: true,
    open: (url, handlers) => {
      const entry = { url, handlers, closed: false };
      live.push(entry);
      return () => {
        entry.closed = true;
      };
    },
  };
  const push = createFakePush(calls, next, pushListeners);
  return {
    secureStorage,
    camera,
    scanner,
    files,
    share,
    clipboard,
    biometrics,
    screenPrivacy,
    haptics,
    liveEvents,
    push,
    pushListeners,
    calls,
    stored,
    shared,
    copied,
    live,
    next,
  };
}
