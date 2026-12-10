import { Share as RNShare } from 'react-native';
import type { Share } from '../types';

interface SharingModule {
  isAvailableAsync(): Promise<boolean>;
  shareAsync(uri: string, options?: { mimeType?: string; dialogTitle?: string }): Promise<void>;
}

/** Files go through expo-sharing; text and links through React Native's own share sheet. */
export function createNativeShare(): Share {
  return {
    available: true,
    share: async (content) => {
      try {
        if (content.file?.uri) {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const sharing = require('expo-sharing') as SharingModule;
          if (!(await sharing.isAvailableAsync())) return 'unavailable';
          await sharing.shareAsync(content.file.uri, {
            mimeType: content.file.type,
            dialogTitle: content.title,
          });
          return 'shared';
        }
        const message = [content.text, content.url].filter(Boolean).join('\n');
        const result = await RNShare.share({ title: content.title, message });
        return result.action === RNShare.dismissedAction ? 'dismissed' : 'shared';
      } catch {
        return 'dismissed';
      }
    },
  };
}
