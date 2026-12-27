import type { PlatformAdapters } from '../types';
import { createWebBiometrics } from './biometrics';
import { createWebCamera } from './camera';
import { createWebClipboard } from './clipboard';
import { createWebFiles } from './files';
import { createWebScanner } from './scanner';
import { createWebHaptics } from './haptics';
import { createWebSecureStorage } from './secureStorage';
import { createWebLiveEvents } from './liveEvents';
import { createWebPush } from './push';
import { createWebShare } from './share';
import { createWebScreenPrivacy } from './screenPrivacy';

export function createWebAdapters(): PlatformAdapters {
  return {
    secureStorage: createWebSecureStorage(),
    camera: createWebCamera(),
    scanner: createWebScanner(),
    files: createWebFiles(),
    share: createWebShare(),
    clipboard: createWebClipboard(),
    biometrics: createWebBiometrics(),
    screenPrivacy: createWebScreenPrivacy(),
    haptics: createWebHaptics(),
    liveEvents: createWebLiveEvents(),
    push: createWebPush(),
  };
}
