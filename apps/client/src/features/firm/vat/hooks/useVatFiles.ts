import { Buffer } from 'buffer';
import { useCallback } from 'react';
import { type PickedFile, usePlatform } from '../../../../platform';
import type { VatSourceFile } from '../model/types';

type Files = ReturnType<typeof usePlatform>['files'];

/** At most four files: the return, the two ledgers and VIES. */
const MAX_FILES = 4;
/** What tax-engine reads of one package. */
const MAX_BYTES = 8 * 1024 * 1024;

type PickedPackage =
  | { files: VatSourceFile[] }
  | { refused: 'too_many' | 'too_large' | 'empty' | 'unreadable' }
  | null;

const OPTIONS = { accept: ['text/plain', '.txt', '.TXT'] };

/** Several files at once where the system lets the person choose them so; else one. */
async function chosen(files: Files): Promise<PickedFile[]> {
  if (files.pickFiles) return files.pickFiles(OPTIONS);
  const one = await files.pickFile(OPTIONS);
  return one ? [one] : [];
}

/** Lets the person choose the files of a VAT package and reads them for sending; null when they cancel. */
export function usePickVatFiles(): () => Promise<PickedPackage> {
  const { files } = usePlatform();
  return useCallback(async () => {
    const picked = await chosen(files);
    if (picked.length === 0) return null;
    if (picked.length > MAX_FILES) return { refused: 'too_many' };
    const size = picked.reduce((sum, file) => sum + file.size, 0);
    if (size > MAX_BYTES) return { refused: 'too_large' };
    if (picked.some((file) => file.size === 0)) return { refused: 'empty' };
    const read = picked.map(async (file) => ({
      name: file.name,
      contentBase64: Buffer.from(await files.readBytes(file)).toString('base64'),
    }));
    try {
      return { files: await Promise.all(read) };
    } catch {
      return { refused: 'unreadable' };
    }
  }, [files]);
}
