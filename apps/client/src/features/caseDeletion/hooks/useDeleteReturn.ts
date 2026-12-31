import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAnnounce } from '../../../components/announcer';
import { useAuth, useI18n } from '../../../providers';
import { type DeletionTarget, deleteReturn, fetchDeletionTarget } from '../api/deletion';
import { forgetReturn } from '../api/forgetReturn';
import { isDeletableStatus } from '../model/caseDeletion';

type DeletionState =
  | { step: 'closed'; errorCode?: string }
  | { step: 'loading' }
  | { step: 'asking'; target: DeletionTarget; busy: boolean; errorCode?: string };

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/**
 * The two steps of "Delete this return": open (reads the return as it is now), then confirm. A changed version is read
 * again and asked again; a deleted return leaves nothing of itself on the device.
 */
export function useDeleteReturn(caseId: string, onDeleted: () => void) {
  const { api } = useAuth();
  const { t } = useI18n();
  const announce = useAnnounce();
  const queries = useQueryClient();
  const [state, setState] = useState<DeletionState>({ step: 'closed' });

  const finish = useCallback(async () => {
    await forgetReturn(queries, caseId);
    announce(t('caseDeletion.done'));
    onDeleted();
  }, [announce, caseId, onDeleted, queries, t]);

  const read = useCallback(
    async (errorCode?: string) => {
      try {
        const target = await fetchDeletionTarget(api, caseId);
        if (!isDeletableStatus(target.status)) {
          setState({ step: 'closed', errorCode: 'case_not_deletable' });
          return;
        }
        setState({ step: 'asking', target, busy: false, ...(errorCode ? { errorCode } : {}) });
      } catch (e) {
        if (codeOf(e) === 'case_not_found') await finish();
        else setState({ step: 'closed', errorCode: codeOf(e) });
      }
    },
    [api, caseId, finish],
  );

  const open = useCallback(async () => {
    setState({ step: 'loading' });
    await read();
  }, [read]);

  const confirm = useCallback(async () => {
    if (state.step !== 'asking' || state.busy) return;
    const { target } = state;
    setState({ step: 'asking', target, busy: true });
    try {
      await deleteReturn(api, caseId, target.version);
      await finish();
    } catch (e) {
      const errorCode = codeOf(e);
      if (errorCode === 'case_changed') await read(errorCode);
      else setState({ step: 'asking', target, busy: false, errorCode });
    }
  }, [api, caseId, finish, read, state]);

  const cancel = useCallback(() => {
    setState({ step: 'closed' });
  }, []);

  return { state, open, confirm, cancel };
}
