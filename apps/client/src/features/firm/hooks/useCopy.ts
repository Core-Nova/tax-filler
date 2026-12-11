import { useCallback } from 'react';
import { useI18n } from '../../../providers';
import { copy } from '../../records/model/copy';

/** Text for a key (also one built at run time) in the current language, with `{name}` values put in. */
export function useCopy(): (key: string, values?: Record<string, string>) => string {
  const { lang } = useI18n();
  return useCallback((key, values) => copy(lang, key, values), [lang]);
}
