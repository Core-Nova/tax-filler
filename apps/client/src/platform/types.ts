/**
 * Capabilities that differ between phone and browser. Feature code depends on these
 * interfaces only (through `usePlatform()`), never on a native module or `Platform.OS`.
 * Every capability has `available`: on a target that cannot do it the methods are safe
 * no-ops (null, false or 'unavailable'), so callers check `available` to hide the control.
 */

/** A file the user chose or captured. `uri` is set on phones, `blob` is always readable. */
export interface PickedFile {
  name: string;
  type: string;
  size: number;
  blob: Blob;
  uri?: string;
}

/** Tokens and keys. On the web nothing is persisted: see web/secureStorage.ts. */
export interface SecureStorage {
  readonly available: boolean;
  /** True when values survive an app restart (keystore); false for the in-memory web store. */
  readonly persistent: boolean;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type CameraPermission = 'granted' | 'denied' | 'unavailable';

export interface Camera {
  readonly available: boolean;
  requestPermission(): Promise<CameraPermission>;
  /** Opens the camera for one photo; null when cancelled or unavailable. */
  capturePhoto(): Promise<PickedFile | null>;
}

export interface PickFileOptions {
  /** MIME types, for example `['application/pdf', 'image/jpeg']`. Empty means any. */
  accept?: readonly string[];
}

export interface Files {
  readonly available: boolean;
  /** Null when the user cancels. On the web call it from a tap handler. */
  pickFile(options?: PickFileOptions): Promise<PickedFile | null>;
  readBytes(file: PickedFile): Promise<Uint8Array>;
}

export interface ShareContent {
  title?: string;
  text?: string;
  /** A web address. */
  url?: string;
  /** A file to hand to another app. */
  file?: PickedFile;
}

export type ShareResult = 'shared' | 'dismissed' | 'unavailable';

export interface Share {
  readonly available: boolean;
  share(content: ShareContent): Promise<ShareResult>;
}

export interface Biometrics {
  readonly available: boolean;
  /** True when the device has the hardware and the user enrolled a finger or face. */
  isEnrolled(): Promise<boolean>;
  /** Resolves false on failure, cancel or when unavailable; never throws. */
  authenticate(reason: string): Promise<boolean>;
}

export type ImpactStyle = 'light' | 'medium' | 'heavy';
export type NotificationKind = 'success' | 'warning' | 'error';

export interface Haptics {
  readonly available: boolean;
  impact(style: ImpactStyle): Promise<void>;
  notify(kind: NotificationKind): Promise<void>;
  selection(): Promise<void>;
}

export interface PlatformAdapters {
  secureStorage: SecureStorage;
  camera: Camera;
  files: Files;
  share: Share;
  biometrics: Biometrics;
  haptics: Haptics;
  liveEvents: LiveEvents;
}

/** What the source of live events reports to its listener. */
export interface LiveHandlers {
  /** One event: `type` such as `job.changed` and the record `id` (never content). */
  onEvent(event: { type: string; id: string }): void;
  /** The stream is (again) open. */
  onOpen(): void;
  /** The stream ended for good (the platform's own retries gave up): the caller opens it again later. */
  onClosed(): void;
}

/** Server-sent events. Where `available` is false (phone: no stream is installed) the caller polls instead. */
export interface LiveEvents {
  readonly available: boolean;
  /** Opens the stream with the session; returns the function that closes it. The platform resumes with `Last-Event-ID` itself. */
  open(url: string, handlers: LiveHandlers): () => void;
}
