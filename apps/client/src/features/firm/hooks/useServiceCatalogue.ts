import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth, useI18n } from '../../../providers';
import { catalogueQuery, serviceCatalogueCalls } from '../api/serviceCatalogueQueries';
import { NO_FILTER, addableKeys, groupedServices, toggledKey } from '../model/serviceCatalogue';

/** The copy key part of a refused addition (`firm.cat.<key>`). */
const refusalOf = (error: unknown): 'forbidden' | 'failed' =>
  hasStatus(error, 403) ? 'forbidden' : 'failed';

/**
 * The ready-made services with the filter, the choice and the addition (TX16). [initial] is a service to choose at once
 * (`?service=` from a client's suggestion). The choice is kept when an addition fails; what was added leaves it.
 */
export function useServiceCatalogue(initial: string | undefined) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const list = useQuery(catalogueQuery(api));
  const [filter, setFilter] = useState(NO_FILTER);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(initial ? [initial] : []),
  );
  const calls = serviceCatalogueCalls(api, lang);
  const add = useApiMutation({
    mutationFn: (keys: string[]) => calls.add(keys),
    invalidates: [queryKeys.serviceCatalogue.all],
    onSuccess: () => {
      setChosen(new Set());
    },
  });
  const catalogue = list.data;
  const keys = catalogue ? addableKeys(catalogue, chosen) : [];
  return {
    catalogue,
    loading: list.isPending,
    off: list.isError && hasStatus(list.error, 404),
    failed: list.isError && !hasStatus(list.error, 404),
    reload: () => {
      void list.refetch();
    },
    filter,
    setFilter,
    groups: catalogue ? groupedServices(catalogue, filter, lang) : [],
    chosen,
    toggle: (key: string) => {
      setChosen((current) => toggledKey(current, key));
    },
    keys,
    add: () => {
      add.mutate(keys);
    },
    /** Sends the last addition again: both services skip what they have and make the rest. */
    again: () => {
      if (add.variables) add.mutate(add.variables);
    },
    adding: add.isPending,
    result: add.data,
    refused: add.isError ? refusalOf(add.error) : null,
  };
}

export type CatalogueFlow = ReturnType<typeof useServiceCatalogue>;
