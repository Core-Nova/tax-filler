import type { Files, PickedFile } from '../types';
import { assetToFile, type PickerAsset } from './fileUtils';

interface DocumentPickerModule {
  getDocumentAsync(options: { type?: string[]; copyToCacheDirectory?: boolean }): Promise<{
    canceled: boolean;
    assets?: PickerAsset[] | null;
  }>;
}

interface ManipulatorModule {
  manipulateAsync(
    uri: string,
    actions: { resize: { width?: number; height?: number } }[],
    options: { compress: number; format: string },
  ): Promise<{ uri: string; width: number; height: number }>;
  SaveFormat: { JPEG: string };
}

/** A JPEG copy capped on its long side; null when small enough, without a local file, or on any failure. */
async function downscaleOnPhone(
  file: PickedFile,
  maxEdge: number,
  quality: number,
): Promise<PickedFile | null> {
  if (!file.uri) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require('expo-image-manipulator') as ManipulatorModule;
    const probe = await m.manipulateAsync(file.uri, [], { compress: 1, format: m.SaveFormat.JPEG });
    if (Math.max(probe.width, probe.height) <= maxEdge) return null;
    const key = probe.width >= probe.height ? 'width' : 'height';
    const small = await m.manipulateAsync(probe.uri, [{ resize: { [key]: maxEdge } }], {
      compress: quality,
      format: m.SaveFormat.JPEG,
    });
    const name = file.name.replace(/\.[A-Za-z0-9]+$/, '') + '.jpg';
    return assetToFile({ uri: small.uri, name, mimeType: 'image/jpeg' }, 'image/jpeg');
  } catch {
    return null;
  }
}

export function createNativeFiles(): Files {
  return {
    available: true,
    pickFile: async (options = {}) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const picker = require('expo-document-picker') as DocumentPickerModule;
      const accept = options.accept ?? [];
      const result = await picker.getDocumentAsync({
        type: accept.length > 0 ? [...accept] : ['*/*'],
        copyToCacheDirectory: true,
      });
      const asset = result.canceled ? undefined : result.assets?.[0];
      return asset ? assetToFile(asset, 'application/octet-stream') : null;
    },
    readBytes: async (file) => new Uint8Array(await file.blob.arrayBuffer()),
    downscaleImage: downscaleOnPhone,
  };
}
