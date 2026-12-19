import type { RecordAction, RecordType } from '@taxfiller/api-types';
import { useCallback } from 'react';
import { useI18n } from '../../../providers';
import { type Outcome, type Patch } from '../../records';
import { outcomeOf } from '../api/firmApi';
import { useFirm } from './FirmProvider';
import { useLoad } from '../../../api/query/useLoad';

/** One record with its history, and the save and action calls the record panel makes (each reloads on success). */
export function useRecord(type: RecordType, id: string, onDeleted: () => void) {
  const { api } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(async () => {
    const [record, history] = await Promise.all([
      api.get(type, id),
      api.history(type, id).catch(() => ({ items: [], nextCursor: null })),
    ]);
    return { record, history: history.items };
  }, `${lang}:${type}:${id}`);

  const onSave = useCallback(
    async (patch: Patch, version: number): Promise<Outcome> => {
      const outcome = await outcomeOf(() => api.edit(type, id, patch, version));
      if (outcome.ok) reload();
      return outcome;
    },
    [api, type, id, reload],
  );

  const onAction = useCallback(
    async (
      action: RecordAction,
      input: Record<string, string>,
      version: number,
    ): Promise<Outcome> => {
      const call =
        action.kind === 'delete'
          ? () => api.remove(type, id, version)
          : () => api.transition(type, id, version, transitionBody(action, input));
      const outcome = await outcomeOf(call);
      if (!outcome.ok) return outcome;
      if (action.kind === 'delete') onDeleted();
      else reload();
      return outcome;
    },
    [api, type, id, reload, onDeleted],
  );

  return { state, reload, onSave, onAction };
}

function transitionBody(action: RecordAction, input: Record<string, string>) {
  const to = action.to ?? action.key;
  return Object.keys(input).length > 0 ? { to, input } : { to };
}
