import { useMemo, useRef } from 'react';
import { useAuth, useI18n } from '../../../../providers';
import { type AccountingCalls, accountingCalls } from '../api/accountingApi';

/** The accounting calls over the app's request layer; their texts follow the language switch. */
export function useAccountingApi(): AccountingCalls {
  const { api } = useAuth();
  const { lang } = useI18n();
  const language = useRef(lang);
  language.current = lang;
  return useMemo(() => accountingCalls(api, () => language.current), [api]);
}
