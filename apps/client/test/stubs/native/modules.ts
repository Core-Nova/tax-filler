import { vi } from 'vitest';

/**
 * Stand-ins for the Expo modules the phone adapters load with `require()` at the moment of the call. Every test gets a
 * fresh set (`test/setupNative.ts`), so a call count or a scripted answer never leaks from one test to the next.
 * To stub one more module: add it here, add its `require` name to `moduleRegistry` and read it in a test with
 * `nativeStubs().yourModule`.
 */
export interface FakeFileInstance {
  parts: unknown[];
  uri: string;
  written: Uint8Array | null;
  created: { overwrite: boolean } | null;
}

function createFileSystem() {
  const instances: FakeFileInstance[] = [];
  const bytes = vi.fn(async (): Promise<Uint8Array> => new Uint8Array());
  class File {
    readonly parts: unknown[];
    readonly uri: string;
    written: Uint8Array | null = null;
    created: { overwrite: boolean } | null = null;
    constructor(...parts: unknown[]) {
      this.parts = parts;
      this.uri = `file:///cache/${String(parts[parts.length - 1])}`;
      instances.push(this);
    }
    create(options: { overwrite: boolean }): void {
      this.created = options;
    }
    async write(content: Uint8Array): Promise<void> {
      this.written = content;
    }
    bytes = bytes;
  }
  return { File, Paths: { cache: 'cache-dir' }, instances, bytes };
}

function createCamera() {
  /** The props of each render of the live preview (React 19 passes `ref` as a prop). */
  const viewProps: Record<string, unknown>[] = [];
  const CameraView = Object.assign(
    (props: Record<string, unknown>) => {
      viewProps.push(props);
      return null;
    },
    {
      isDocumentScannerAvailable: true as boolean | undefined,
      scanDocumentAsync: vi.fn(async () => null as { pages: string[]; pdfUri?: string } | null),
    },
  );
  return {
    CameraView,
    viewProps,
    Camera: {
      getCameraPermissionsAsync: vi.fn(async () => ({ granted: false, canAskAgain: true })),
      requestCameraPermissionsAsync: vi.fn(async () => ({ granted: true, canAskAgain: true })),
    },
  };
}

function createAuthSession() {
  class TokenError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  /** What the system browser answers when the person is sent to the sign-in page. */
  const prompt = {
    result: { type: 'success', params: { code: 'code-1' } } as {
      type: string;
      params: Record<string, string>;
    },
  };
  const requests: { config: Record<string, unknown>; endpoints?: unknown }[] = [];
  class AuthRequest {
    codeVerifier: string | undefined = 'verifier-1';
    constructor(readonly config: Record<string, unknown>) {}
    promptAsync = vi.fn(async (endpoints: unknown) => {
      requests.push({ config: this.config, endpoints });
      return prompt.result;
    });
  }
  return {
    AuthRequest,
    TokenError,
    requests,
    prompt,
    ResponseType: { Code: 'code' },
    CodeChallengeMethod: { S256: 'S256' },
    TokenTypeHint: { RefreshToken: 'refresh_token' },
    exchangeCodeAsync: vi.fn(),
    refreshAsync: vi.fn(),
    revokeAsync: vi.fn(async () => true),
  };
}

/** expo-web-browser's auth session: what the system browser answers (the address it was sent back to, or a close). */
function createWebBrowser() {
  const session = {
    result: { type: 'cancel' } as { type: string; url?: string },
  };
  return {
    session,
    openAuthSessionAsync: vi.fn((_url: string, _redirectUrl?: string | null, _options?: unknown) =>
      Promise.resolve(session.result),
    ),
  };
}

export function createNativeModuleStubs() {
  return {
    secureStore: {
      getItemAsync: vi.fn(async (_key: string): Promise<string | null> => null),
      setItemAsync: vi.fn(async (_key: string, _value: string): Promise<void> => undefined),
      deleteItemAsync: vi.fn(async (_key: string): Promise<void> => undefined),
    },
    localAuthentication: {
      hasHardwareAsync: vi.fn(async () => true),
      isEnrolledAsync: vi.fn(async () => true),
      authenticateAsync: vi.fn(async (_options: unknown) => ({ success: true })),
    },
    imagePicker: {
      requestCameraPermissionsAsync: vi.fn(async () => ({ granted: true })),
      launchCameraAsync: vi.fn(
        async (_options: unknown): Promise<{ canceled: boolean; assets?: unknown[] | null }> => ({
          canceled: true,
        }),
      ),
    },
    documentPicker: {
      getDocumentAsync: vi.fn(
        async (_options: unknown): Promise<{ canceled: boolean; assets?: unknown[] | null }> => ({
          canceled: true,
        }),
      ),
    },
    imageManipulator: {
      manipulateAsync: vi.fn(async (uri: string, _actions: unknown, _options: unknown) => ({
        uri,
        width: 100,
        height: 80,
      })),
      SaveFormat: { JPEG: 'jpeg' },
    },
    fileSystem: createFileSystem(),
    haptics: {
      impactAsync: vi.fn(async (_style: string): Promise<void> => undefined),
      notificationAsync: vi.fn(async (_type: string): Promise<void> => undefined),
      selectionAsync: vi.fn(async (): Promise<void> => undefined),
    },
    sharing: {
      isAvailableAsync: vi.fn(async () => true),
      shareAsync: vi.fn(async (_uri: string, _options?: unknown): Promise<void> => undefined),
    },
    notifications: {
      getPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
      requestPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
      getExpoPushTokenAsync: vi.fn(async (_options?: unknown) => ({
        data: 'ExponentPushToken[t]',
      })),
      getLastNotificationResponseAsync: vi.fn(async (): Promise<unknown> => null),
      removeListener: vi.fn(),
      addNotificationResponseReceivedListener: vi.fn((_listener: (r: unknown) => void) => ({
        remove: vi.fn(),
      })),
    },
    camera: createCamera(),
    authSession: createAuthSession(),
    webBrowser: createWebBrowser(),
    crypto: {
      // fixed bytes: the adapter's encoding is what is under test, not the randomness of the platform
      getRandomBytes: vi.fn((count: number) =>
        Uint8Array.from({ length: count }, (_, i) => (i * 37 + 11) % 256),
      ),
    },
    constants: {
      default: { expoConfig: { extra: { eas: { projectId: 'project-1' } } } } as unknown,
    },
  };
}

export type NativeModuleStubs = ReturnType<typeof createNativeModuleStubs>;

/** The `require` name of each module and the stub that answers it. */
export function moduleRegistry(stubs: NativeModuleStubs): Record<string, unknown> {
  return {
    'expo-secure-store': stubs.secureStore,
    'expo-local-authentication': stubs.localAuthentication,
    'expo-image-picker': stubs.imagePicker,
    'expo-document-picker': stubs.documentPicker,
    'expo-image-manipulator': stubs.imageManipulator,
    'expo-file-system': stubs.fileSystem,
    'expo-haptics': stubs.haptics,
    'expo-sharing': stubs.sharing,
    'expo-notifications': stubs.notifications,
    'expo-camera': stubs.camera,
    'expo-auth-session': stubs.authSession,
    'expo-web-browser': stubs.webBrowser,
    'expo-crypto': stubs.crypto,
    'expo-constants': stubs.constants,
  };
}

let current = createNativeModuleStubs();

/** The stubs of the running test. */
export function nativeStubs(): NativeModuleStubs {
  return current;
}

export function resetNativeStubs(): NativeModuleStubs {
  current = createNativeModuleStubs();
  return current;
}
