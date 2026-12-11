import { createContext, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth, useI18n } from '../../../providers';
import { HttpPortalApi, type PortalApi } from '../api/portalApi';
import { clientOf, needsChoice } from '../model/entities';
import type { PortalEntity } from '../model/types';

interface PortalContextValue {
  api: PortalApi;
  entities: PortalEntity[];
  /** The client group sent as `client`; undefined while the contact has only one. */
  client: string | undefined;
  /** More than one client group: the switcher is shown. */
  switchable: boolean;
  chooseClient: (clientId: string) => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

/** The portal API over the app's request layer; its labels follow the language switch without a new instance. */
export function useHttpPortalApi(): PortalApi {
  const auth = useAuth();
  const { lang } = useI18n();
  const language = useRef(lang);
  language.current = lang;
  return useMemo(() => new HttpPortalApi(auth.api, () => language.current), [auth.api]);
}

/** The portal API, the contact's entities and the chosen client group for every portal screen. */
export function PortalProvider({
  api,
  entities,
  children,
}: {
  api: PortalApi;
  entities: PortalEntity[];
  children: ReactNode;
}) {
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const value = useMemo<PortalContextValue>(
    () => ({
      api,
      entities,
      client: clientOf(entities, chosen),
      switchable: needsChoice(entities),
      chooseClient: setChosen,
    }),
    [api, entities, chosen],
  );
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal(): PortalContextValue {
  const value = useContext(PortalContext);
  if (!value) throw new Error('PortalProvider missing');
  return value;
}
