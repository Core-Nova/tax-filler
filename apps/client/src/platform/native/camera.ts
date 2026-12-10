import type { Camera, CameraPermission } from '../types';
import { assetToFile, type PickerAsset } from './fileUtils';

interface ImagePickerModule {
  requestCameraPermissionsAsync(): Promise<{ granted: boolean }>;
  launchCameraAsync(options: { mediaTypes: string[]; quality: number }): Promise<{
    canceled: boolean;
    assets?: PickerAsset[] | null;
  }>;
}

function picker(): ImagePickerModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-image-picker') as ImagePickerModule;
}

/** The system camera screen through expo-image-picker: one photo, no live preview of our own. */
export function createNativeCamera(): Camera {
  return {
    available: true,
    requestPermission: async (): Promise<CameraPermission> =>
      (await picker().requestCameraPermissionsAsync()).granted ? 'granted' : 'denied',
    capturePhoto: async () => {
      const result = await picker().launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 });
      const asset = result.canceled ? undefined : result.assets?.[0];
      return asset ? assetToFile(asset, 'image/jpeg') : null;
    },
  };
}
