import type { Files } from '../types';
import { assetToFile, type PickerAsset } from './fileUtils';

interface DocumentPickerModule {
  getDocumentAsync(options: { type?: string[]; copyToCacheDirectory?: boolean }): Promise<{
    canceled: boolean;
    assets?: PickerAsset[] | null;
  }>;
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
  };
}
