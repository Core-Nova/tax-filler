import type { PlatformAdapters } from '../types';
import { createWebBiometrics } from './biometrics';
import { createWebCamera } from './camera';
import { createWebFiles } from './files';
import { createWebHaptics } from './haptics';
import { createWebSecureStorage } from './secureStorage';
import { createWebShare } from './share';

export function createWebAdapters(): PlatformAdapters {
  return {
    secureStorage: createWebSecureStorage(),
    camera: createWebCamera(),
    files: createWebFiles(),
    share: createWebShare(),
    biometrics: createWebBiometrics(),
    haptics: createWebHaptics(),
  };
}
