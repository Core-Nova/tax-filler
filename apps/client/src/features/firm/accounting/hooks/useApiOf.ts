import { useMemo, useRef } from 'react';
import { useAuth, useI18n } from '../../../../providers';
import type { Requester } from '../api/requests';

/** Calls over the app's request layer; their texts follow the language switch. [make] is a function of the module. */
export function useApiOf<T>(make: (api: Requester, language: () => 'bg' | 'en') => T): T {
  const { api } = useAuth();
  const { lang } = useI18n();
  const language = useRef(lang);
  language.current = lang;
  return useMemo(() => make(api, () => language.current), [make, api]);
}
