import { createContext, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth, useI18n } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import type { KeyValueStore } from '../../questionnaire/model/keyValueStore';
import { HttpPortalApi, type PortalApi } from '../api/portalApi';
import { clientOf, currentEntity, needsChoice, needsEntityChoice } from '../model/entities';
import type { PortalEntity, PortalView } from '../model/types';
import { useEntityChoice } from './useEntityChoice';

interface PortalContextValue {
  api: PortalApi;
  entities: PortalEntity[];
  /** The client group sent as `client`; undefined while the contact has only one. */
  client: string | undefined;
  /** More than one client group: the older client group chips show (switcher flag off). */
  switchable: boolean;
  chooseClient: (clientId: string) => void;
  /** AF27 (`portal.entity_switcher`): the header switcher is on and the contact has several entities. */
  entitySwitchable: boolean;
  /** The entity chosen in the header (remembered on the device); undefined with the switcher off or one entity. */
  entity: PortalEntity | undefined;
  chooseEntity: (entityId: string) => void;
  /** What the screens narrow their reads to: `client` and, with the switcher, `entity`. */
  view: PortalView;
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

/**
 * The portal API, the contact's entities and what every portal screen shows: with `portal.entity_switcher` on (AF27)
 * the entity chosen in the header and its client group, else the client group chosen with the older chips.
 */
export function PortalProvider({
  api,
  entities,
  store,
  children,
}: {
  api: PortalApi;
  entities: PortalEntity[];
  /** Where the chosen entity is kept; the device's storage when absent (tests pass a memory store). */
  store?: KeyValueStore;
  children: ReactNode;
}) {
  const switcherOn = useFlag('portal.entity_switcher');
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const { recent, choose } = useEntityChoice(store);
  const value = useMemo<PortalContextValue>(() => {
    const entitySwitchable = switcherOn && needsEntityChoice(entities);
    const entity = entitySwitchable ? currentEntity(entities, recent) : undefined;
    const groupOfEntity = entity && needsChoice(entities) ? entity.clientId : undefined;
    const client = entity ? groupOfEntity : clientOf(entities, chosen);
    return {
      api,
      entities,
      client,
      switchable: !switcherOn && needsChoice(entities),
      chooseClient: setChosen,
      entitySwitchable,
      entity,
      chooseEntity: choose,
      view: { client, entity: entity?.id },
    };
  }, [api, entities, chosen, switcherOn, recent, choose]);
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal(): PortalContextValue {
  const value = useContext(PortalContext);
  if (!value) throw new Error('PortalProvider missing');
  return value;
}
