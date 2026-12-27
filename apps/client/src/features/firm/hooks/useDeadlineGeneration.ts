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
  optionId,
} from '../model/conditionalDeadlines';
import { useFirm } from './FirmProvider';

interface Choice {
  entry: ConditionalDeadline;
  periods: Period[];
  title: string;
}

/** The copy key of a refused run. */
function runError(error: unknown): string {
  if (hasStatus(error, 404)) return 'firm.cond.off';
  if (hasStatus(error, 403)) return 'firm.cond.forbidden';
  return 'firm.cond.failed';
}

/**
 * The deadlines of a year (TX15): the run makes the sure ones, a person adds or hides the others. Hiding is only for
 * this visit: the service keeps no "does not apply", so the next run lists the entry again, and the page says so.
 */
export function useDeadlineGeneration(year: number, onChanged: () => void) {
  const { api: shared } = useAuth();
  const { api } = useFirm();
  const { lang } = useI18n();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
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
  const result = run.data;
  return {
    result,
    running: run.isPending,
    error: run.isError ? runError(run.error) : null,
    run: () => {
      setHidden(new Set());
      setAdded(new Set());
      run.mutate();
    },
    groups: result ? byClient(result, hidden, added) : [],
    hiddenCount: hidden.size,
    addedCount: added.size,
    hide: (entry: ConditionalDeadline) => {
      setHidden((current) => new Set(current).add(entryId(entry)));
    },
    showHidden: () => {
      setHidden(new Set());
    },
    add: add.mutate,
    adding: add.isPending,
    addFailed: add.isError,
  };
}
