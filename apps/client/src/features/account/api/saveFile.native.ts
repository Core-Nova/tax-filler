import { Share } from 'react-native';
import type { SaveResult } from '../model/types';

/**
 * Phone: opens the system share sheet with the file's text, so the person can send it to Files, mail or
 * notes. No file-system module is needed. (Phones cannot reach this screen's data until native sign-in
 * sends tokens; see providers.tsx.)
 */
export async function saveTextFile(
  fileName: string,
  text: string,
  _mimeType = 'application/json',
): Promise<SaveResult> {
  const result = await Share.share({ title: fileName, message: text });
  return result.action === Share.dismissedAction ? 'cancelled' : 'shared';
}
