import type { PlatformAdapters } from '../types';
import { createNativeBiometrics } from './biometrics';
import { createNativeCamera } from './camera';
import { createNativeFiles } from './files';
import { createNativeHaptics } from './haptics';
import { createNativeSecureStorage } from './secureStorage';
import { createNativeLiveEvents } from './liveEvents';
import { createNativePush } from './push';
import { createNativeShare } from './share';

export function createNativeAdapters(): PlatformAdapters {
  return {
    secureStorage: createNativeSecureStorage(),
    camera: createNativeCamera(),
    files: createNativeFiles(),
    share: createNativeShare(),
    biometrics: createNativeBiometrics(),
    haptics: createNativeHaptics(),
    liveEvents: createNativeLiveEvents(),
    push: createNativePush(),
  };
}
