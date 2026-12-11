import type { FirmMe } from '@taxfiller/api-types';
import { createContext, useContext, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useAuth, useI18n } from '../../../providers';
import { type FirmApi, HttpFirmApi } from '../api/firmApi';

interface FirmContextValue {
  api: FirmApi;
  me: FirmMe;
}

const FirmContext = createContext<FirmContextValue | null>(null);

/** The firm API over the app's request layer; its labels follow the language switch without a new instance. */
export function useHttpFirmApi(): FirmApi {
  const auth = useAuth();
  const { lang } = useI18n();
  const language = useRef(lang);
  language.current = lang;
  return useMemo(() => new HttpFirmApi(auth.api, () => language.current), [auth.api]);
}

/** The firm API and the signed-in member for every firm screen; tests pass a fake `api`. */
export function FirmProvider({
  me,
  api,
  children,
}: {
  me: FirmMe;
  api: FirmApi;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ me, api }), [me, api]);
  return <FirmContext.Provider value={value}>{children}</FirmContext.Provider>;
}

export function useFirm(): FirmContextValue {
  const value = useContext(FirmContext);
  if (!value) throw new Error('FirmProvider missing');
  return value;
}
