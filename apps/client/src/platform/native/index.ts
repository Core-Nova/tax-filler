import type { PlatformAdapters } from '../types';
import { createNativeBiometrics } from './biometrics';
import { createNativeCamera } from './camera';
import { createNativeClipboard } from './clipboard';
import { createNativeFiles } from './files';
import { createNativeScanner } from './scanner';
import { createNativeHaptics } from './haptics';
import { createNativeSecureStorage } from './secureStorage';
import { createNativeLiveEvents } from './liveEvents';
import { createNativePush } from './push';
import { createNativeShare } from './share';
import { createNativeScreenPrivacy } from './screenPrivacy';

export function createNativeAdapters(): PlatformAdapters {
  return {
    secureStorage: createNativeSecureStorage(),
    camera: createNativeCamera(),
    scanner: createNativeScanner(),
    files: createNativeFiles(),
    share: createNativeShare(),
    clipboard: createNativeClipboard(),
    biometrics: createNativeBiometrics(),
    screenPrivacy: createNativeScreenPrivacy(),
    haptics: createNativeHaptics(),
    liveEvents: createNativeLiveEvents(),
    push: createNativePush(),
  };
}
