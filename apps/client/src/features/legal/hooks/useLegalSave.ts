import type { LegalDocument } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { saveTextFile } from '../../account';
import { legalFileName } from '../model/format';

export type SaveOutcome = 'idle' | 'saved' | 'shared';

/** Saves (browser download) or shares (phone) the Markdown of one legal text; a failure or a cancel changes nothing. */
export function useLegalSave(document: string, text: LegalDocument, language: string) {
  const [outcome, setOutcome] = useState<SaveOutcome>('idle');
  const save = useCallback(async () => {
    try {
      const how = await saveTextFile(
        legalFileName(document, text.version, language),
        text.markdown,
        'text/markdown',
      );
      setOutcome(how === 'cancelled' ? 'idle' : how);
    } catch {
      setOutcome('idle');
    }
  }, [document, text, language]);
  return { outcome, save };
}
