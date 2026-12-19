import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useRef, useState } from 'react';
import { useI18n } from '../../../providers';
import { outcomeOf } from '../api/firmApi';
import {
  type BoardFilters,
  NO_FILTERS,
  guardKey,
  moveAction,
  needsJobScreen,
} from '../model/pipeline';
import { useFirm } from './FirmProvider';
import { useLiveRefresh } from './FirmLive';
import { useLoad } from '../../../api/query/useLoad';

const BOARD_LIMIT = 100;
const RULES_LIMIT = 50;

export interface MoveNotice {
  key: string;
  /** The board shows "Reload" beside the line. */
  reload: boolean;
}

/** The pipeline board: the jobs (asked of the server per assignee and client), the moves and the rules. */
export function usePipeline() {
  const { api } = useFirm();
  const { lang } = useI18n();
  const [filters, setFilters] = useState<BoardFilters>(NO_FILTERS);
  const jobs = useLoad(
    () =>
      api.list('jobs', {
        limit: BOARD_LIMIT,
        ...(filters.assignee ? { assignee: filters.assignee } : {}),
        ...(filters.client ? { client: filters.client } : {}),
      }),
    `${lang}:${filters.assignee ?? ''}:${filters.client ?? ''}`,
  );
  const rules = useLoad(() => api.list('automations', { limit: RULES_LIMIT }), lang);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<MoveNotice | null>(null);
  const [needsJob, setNeedsJob] = useState<string | null>(null);
  const reloadJobs = jobs.reload;
  const reloadRules = rules.reload;

  useLiveRefresh(reloadJobs, ['job']);
  useLiveRefresh(reloadRules, ['job']);

  const busyRef = useRef(busy);
  busyRef.current = busy;

  /** Moves a job to a column through its own `transitions` action with the version read. Returns true when it went. */
  const move = useCallback(
    async (job: RecordEnvelope, to: string): Promise<boolean> => {
      if (busyRef.current) return false;
      setNotice(null);
      setNeedsJob(null);
      const action = moveAction(job, to);
      if (!action) {
        setNotice({ key: 'firm.guard.noMove', reload: false });
        return false;
      }
      if (needsJobScreen(action)) {
        setNeedsJob(job.id);
        return false;
      }
      setBusy(job.id);
      const outcome = await outcomeOf(() => api.transition('jobs', job.id, job.version, { to }));
      setBusy(null);
      if (!outcome.ok) setNotice(guardKey(outcome.problem));
      if (outcome.ok || guardKey(outcome.problem).reload) reloadJobs();
      return outcome.ok;
    },
    [api, reloadJobs],
  );

  return {
    filters,
    setFilters,
    jobs,
    rules,
    move,
    busy,
    notice,
    needsJob,
    reloadJobs,
    reloadRules,
  };
}
