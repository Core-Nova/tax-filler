import type { ConditionalDeadline } from '@taxfiller/api-types';
import { useState } from 'react';
import { hasStatus, toApiError } from '../../../api/query/apiError';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth, useI18n } from '../../../providers';
import { serviceCatalogueCalls } from '../api/serviceCatalogueQueries';
import {
  type Period,
  byClient,
  deadlineBody,
  entryId,
  notApplicableIds,
  optionId,
} from '../model/conditionalDeadlines';
import { useFirm } from './FirmProvider';

interface Choice {
  entry: ConditionalDeadline;
  periods: Period[];
  title: string;
}

interface Decision {
  entry: ConditionalDeadline;
  notApplicable: boolean;
}

/** The copy key of a refused run. */
function runError(error: unknown): string {
  if (hasStatus(error, 404)) return 'firm.cond.off';
  if (hasStatus(error, 403)) return 'firm.cond.forbidden';
  return 'firm.cond.failed';
}

/**
 * The deadlines of a year (TX15): the run makes the sure ones, a person adds the others or says
 * that they do not apply. The service keeps the latter for the year (TX31) and it can be taken back.
 */
export function useDeadlineGeneration(year: number, onChanged: () => void) {
  const { api: shared } = useAuth();
  const { api } = useFirm();
  const { lang } = useI18n();
  const [decided, setDecided] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const run = useApiMutation({
    mutationFn: () => serviceCatalogueCalls(shared, lang).generateDeadlines(year),
    onSuccess: onChanged,
  });
  const add = useApiMutation({
    mutationFn: async ({ entry, periods, title }: Choice) => {
      // one after the other: what was made stays made when a later one is refused
      for (const period of periods) {
        try {
          await api.create('deadlines', deadlineBody(entry, period, year, title));
        } catch (error) {
          // somebody else added it since the run: it is there, which is what was asked for
          if (toApiError(error).code !== 'duplicate') throw error;
        }
        setAdded((done) => new Set(done).add(optionId(entry, period)));
      }
    },
    onSuccess: onChanged,
  });
  const decide = useApiMutation({
    mutationFn: ({ entry, notApplicable }: Decision) =>
      serviceCatalogueCalls(shared, lang).decideDeadline({
        entityId: entry.entityId,
        ruleKey: entry.ruleKey,
        year,
        notApplicable,
      }),
    onSuccess: (_, { entry, notApplicable }) => {
      setDecided((current) => new Map(current).set(entryId(entry), notApplicable));
    },
  });
  const result = run.data;
  const hidden = result ? notApplicableIds(result, decided) : new Set<string>();
  return {
    result,
    running: run.isPending,
    error: run.isError ? runError(run.error) : null,
    run: () => {
      setDecided(new Map());
      setAdded(new Set());
      run.mutate();
    },
    groups: result ? byClient(result, hidden, added) : [],
    notApplicable: result ? result.conditional.filter((e) => hidden.has(entryId(e))) : [],
    addedCount: added.size,
    decide: decide.mutate,
    deciding: decide.isPending,
    decideFailed: decide.isError,
    add: add.mutate,
    adding: add.isPending,
    addFailed: add.isError,
  };
}
