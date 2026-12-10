import type { Biometrics } from '../types';

interface LocalAuthModule {
  hasHardwareAsync(): Promise<boolean>;
  isEnrolledAsync(): Promise<boolean>;
  authenticateAsync(options: {
    promptMessage: string;
    disableDeviceFallback?: boolean;
  }): Promise<{ success: boolean }>;
}

function auth(): LocalAuthModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-local-authentication') as LocalAuthModule;
}

async function checkEnrolled(): Promise<boolean> {
  try {
    const module = auth();
    return (await module.hasHardwareAsync()) && (await module.isEnrolledAsync());
  } catch {
    return false;
  }
}

export function createNativeBiometrics(): Biometrics {
  return {
    available: true,
    isEnrolled: checkEnrolled,
    authenticate: async (reason) => {
      try {
        const result = await auth().authenticateAsync({ promptMessage: reason });
        return result.success;
      } catch {
        return false;
      }
    },
  };
}
