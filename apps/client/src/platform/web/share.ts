import type { Share, ShareContent, ShareResult } from '../types';

interface NavigatorShare {
  share?: (data: { title?: string; text?: string; url?: string; files?: File[] }) => Promise<void>;
  canShare?: (data: { files?: File[] }) => boolean;
}

function toData(content: ShareContent, nav: NavigatorShare) {
  const data: { title?: string; text?: string; url?: string; files?: File[] } = {
    title: content.title,
    text: content.text,
    url: content.url,
  };
  if (content.file) {
    const file = new File([content.file.blob], content.file.name, { type: content.file.type });
    if (nav.canShare?.({ files: [file] })) data.files = [file];
  }
  return data;
}

/** The Web Share API; not available on most desktop browsers, then `available` is false. */
export function createWebShare(
  nav: NavigatorShare | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): Share {
  const available = typeof nav?.share === 'function';
  return {
    available,
    share: async (content): Promise<ShareResult> => {
      if (!nav?.share) return 'unavailable';
      try {
        await nav.share(toData(content, nav));
        return 'shared';
      } catch {
        return 'dismissed'; // AbortError when the user closes the sheet
      }
    },
  };
}
