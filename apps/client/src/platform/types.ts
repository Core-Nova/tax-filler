import type { ComponentType } from 'react';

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

export type ScannerPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

/** One picture of the scanner camera: a local file address and its size in pixels (base64 only when asked for). */
export interface ScannerShot {
  uri: string;
  width: number;
  height: number;
  base64?: string;
}

/** Given to the screen once the live camera is ready. */
export interface ScannerController {
  /** Takes a picture; null when the camera could not. `quality` is 0 to 1. */
  takePicture(options: { quality: number; base64?: boolean }): Promise<ScannerShot | null>;
}

export interface ScannerViewProps {
  /** The live preview is running; use the controller from now on. */
  onReady(controller: ScannerController): void;
  /** The camera could not start. */
  onError(): void;
  testID?: string;
  accessibilityLabel?: string;
}

/** What the system's own document scanner (VisionKit, ML Kit) hands back: page pictures, already cropped, and a PDF. */
export interface SystemScan {
  pages: string[];
  pdfUri?: string;
}

/**
 * The live document camera (L05): a preview component, pictures, and the picture and file work that
 * needs a native module. Only phones have it; on the web `available` is false and the file chooser stays.
 */
export interface Scanner {
  readonly available: boolean;
  /** The system's document scanner can be opened on this phone. */
  readonly systemScanAvailable: boolean;
  getPermission(): Promise<ScannerPermission>;
  /** Shows the system prompt when the answer was not decided before. */
  requestPermission(): Promise<ScannerPermission>;
  /** The live preview. */
  View: ComponentType<ScannerViewProps>;
  /** Opens the system scanner; null when the person leaves it or it is not there. */
  scanWithSystem(): Promise<SystemScan | null>;
  /** A JPEG copy whose long side is at most `maxEdge` pixels. */
  resize(uri: string, maxEdge: number, quality: number): Promise<ScannerShot>;
  readBytes(uri: string): Promise<Uint8Array>;
  /** Writes bytes to a cache file and returns it as a file the upload queue can send. */
  storeFile(bytes: Uint8Array, name: string, type: string): Promise<PickedFile>;
}

export interface PickFileOptions {
  /** MIME types, for example `['application/pdf', 'image/jpeg']`. Empty means any. */
  accept?: readonly string[];
}

export interface Files {
  readonly available: boolean;
  /**
   * False when the device says it has no connection, so a send can say "No connection" without calling
   * the API. Absent where the platform cannot tell (native: no network module is installed): then true.
   */
  isOnline?(): boolean;
  /** Null when the user cancels. On the web call it from a tap handler. */
  pickFile(options?: PickFileOptions): Promise<PickedFile | null>;
  /** Several files in one go (AF11 bulk upload); absent where the system picker takes one at a time. */
  pickFiles?(options?: PickFileOptions): Promise<PickedFile[]>;
  /** Hands bytes to the person as a file (the browser's download); absent where there is no such thing. */
  saveBlob?(name: string, blob: Blob): Promise<boolean>;
  readBytes(file: PickedFile): Promise<Uint8Array>;
  /**
   * A JPEG copy of a picture whose long side is at most `maxEdge` pixels; null when the picture
   * is already small enough, cannot be read as a picture, or the target cannot do it. Absent
   * where there is no way to decode a picture. Never throws.
   */
  downscaleImage?(file: PickedFile, maxEdge: number, quality: number): Promise<PickedFile | null>;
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

/** Puts a text on the clipboard, only when the person presses a button that says so. */
export interface Clipboard {
  readonly available: boolean;
  /** False when it did not work; never throws. */
  copy(text: string): Promise<boolean>;
}

export interface Biometrics {
  readonly available: boolean;
  /** True when the device has the hardware and the user enrolled a finger or face. */
  isEnrolled(): Promise<boolean>;
  /** Resolves false on failure, cancel or when unavailable; never throws. */
  authenticate(reason: string): Promise<boolean>;
}

/**
 * Keeps the screen out of screenshots, screen recordings and the system's recent-apps picture (MB11). Reasons are
 * counted by key, so two screens asking at once do not undo each other. Only phones can do it: on the web `available`
 * is false and both calls are no-ops.
 */
export interface ScreenPrivacy {
  readonly available: boolean;
  /** Blocks capture until every key that asked has called [allowCapture]. Never throws. */
  preventCapture(key: string): Promise<void>;
  allowCapture(key: string): Promise<void>;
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
  scanner: Scanner;
  files: Files;
  share: Share;
  clipboard: Clipboard;
  biometrics: Biometrics;
  screenPrivacy: ScreenPrivacy;
  haptics: Haptics;
  liveEvents: LiveEvents;
  push: Push;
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

export type PushPermission = 'granted' | 'denied' | 'unavailable';

/**
 * Push notifications (Expo push). The prompt for the permission is shown only by `requestPermission`,
 * which callers run from a tap. The payload carries a type and an id only; a tap hands the app its
 * `link` (an app path or a `taxfiller://` address), which the link parser turns into a route.
 */
export interface Push {
  readonly available: boolean;
  /** Where the token will be registered: ios, android or web. */
  readonly platform: 'ios' | 'android' | 'web';
  /** Asks the system for permission (the prompt appears only when it was not decided before). */
  requestPermission(): Promise<PushPermission>;
  /** The Expo push token; null when permission is missing or push is unavailable. Never prompts. */
  getToken(): Promise<string | null>;
  /** The link of the notification that started the app; null when it was not started by one. */
  initialLink(): Promise<string | null>;
  /** Called with the link of each notification the person taps while the app runs; returns the stop function. */
  onOpen(listener: (link: string) => void): () => void;
}

/** The tokens of the phone app's own sign-in (G10). `expiresAt` is epoch milliseconds of the access token's end. */
export interface OAuthTokens {
  accessToken: string;
  /** Rotates on every refresh; null only when identity sent none. */
  refreshToken: string | null;
  expiresAt: number;
}

/** Where and as whom the phone app signs in: identity's public client `taxfiller-mobile`. */
export interface OAuthSettings {
  issuer: string;
  clientId: string;
  /** The app's own scheme: `taxfiller://auth/callback` (registered exactly at identity). */
  redirectUri: string;
  scopes: readonly string[];
  /** OIDC `ui_locales`: the app's language (`bg`, `en`), so identity's sign-in page opens in it. */
  uiLocales?: string;
}

/**
 * A step on identity's pages that is not a sign-in (confirming with Google before a deletion, linking Google), opened from the
 * phone in the system browser (ASWebAuthenticationSession, Custom Tabs), never a web view. The web has none: it navigates its
 * own window there (`available` false, every method refuses).
 */
export interface AuthBrowser {
  readonly available: boolean;
  /** A fresh random state (URL-safe, 32 characters) that identity sends back unchanged. */
  newState(): string;
  /**
   * Opens [url] and waits until the browser is sent to an address starting with [returnUrl]; that address, or null when the
   * person closed the browser.
   */
  open(url: string, returnUrl: string): Promise<string | null>;
}

/** identity refused the grant (`invalid_grant`: the refresh token is spent, revoked or replayed). */
export class OAuthRejected extends Error {
  constructor(readonly code: string) {
    super(`oauth ${code}`);
  }
}

/**
 * OAuth 2.0 authorization code with PKCE (S256) in the system browser, for the phone (G10). The web never signs in this
 * way (its session is the BFF cookie): there `available` is false and every method refuses. Failures other than
 * [OAuthRejected] (no network, identity down) are thrown as they come and mean "try again later".
 */
export interface OAuthClient {
  readonly available: boolean;
  /** Opens the sign-in page; the code and its verifier, or null when the person closed the browser. */
  authorize(settings: OAuthSettings): Promise<{ code: string; codeVerifier: string } | null>;
  exchange(settings: OAuthSettings, code: string, codeVerifier: string): Promise<OAuthTokens>;
  refresh(settings: OAuthSettings, refreshToken: string): Promise<OAuthTokens>;
  /** Ends the session the refresh token belongs to (identity removes it). */
  revoke(settings: OAuthSettings, refreshToken: string): Promise<void>;
}
