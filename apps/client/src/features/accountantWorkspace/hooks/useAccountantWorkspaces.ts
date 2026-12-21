import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../../../api/attempt';
import { fetchAccountantWorkspaces, fetchSlots, switchToClient } from '../api/accountantWorkspaces';
import {
  type AccountantWorkspace,
  CLIENT_LANDING,
  type WorkspaceSlots,
  initialWorkspaceId,
  orderedWorkspaces,
} from '../model/accountantWorkspace';

export type ListState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; items: AccountantWorkspace[] };

/** `hidden`: the slots feature is off at billing (404) and the line stays out; anything else failed. */
export type SlotsState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; slots: WorkspaceSlots };

/**
 * The accountant workspace area (AC11): the workspaces, the selected one's slots for the season, and (flag
 * `accountant.workspace_clients`) "work on this client's return"; the client list itself is `useManagedClients`. Every
 * load for a workspace that is no longer selected is dropped.
 */
export function useAccountantWorkspaces(season: number) {
  const { api, reload: reloadMe } = useAuth();
  const router = useRouter();
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [selected, setSelected] = useState<string | null>(null);
  const [slots, setSlots] = useState<SlotsState>({ status: 'loading' });
  const [switching, setSwitching] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  current.current = selected;

  const loadList = useCallback(() => {
    setList({ status: 'loading' });
    fetchAccountantWorkspaces(api)
      .then((items) => {
        const ordered = orderedWorkspaces(items);
        setList({ status: 'ready', items: ordered });
        setSelected((now) => now ?? initialWorkspaceId(ordered));
      })
      .catch(() => setList({ status: 'error' }));
  }, [api]);
  useEffect(loadList, [loadList]);

  const loadSlots = useCallback(
    (id: string) => {
      setSlots({ status: 'loading' });
      void attempt(() => fetchSlots(api, id, season)).then((result) => {
        if (current.current !== id) return;
        if (result.ok) setSlots({ status: 'ready', slots: result.value });
        else setSlots({ status: result.code === 'not_found' ? 'hidden' : 'error' });
      });
    },
    [api, season],
  );

  useEffect(() => {
    if (!selected) return;
    setErrorCode(null);
    loadSlots(selected);
  }, [selected, loadSlots]);

  const startWorking = useCallback(
    async (taxpayerId: string) => {
      if (!selected || switching) return;
      setSwitching(taxpayerId);
      setErrorCode(null);
      const result = await attempt(() => switchToClient(api, selected, taxpayerId));
      if (!result.ok) {
        setSwitching(null);
        setErrorCode(result.code);
        return;
      }
      await reloadMe(); // `me.acting` is set now: the banner shows
      setSwitching(null);
      router.push(toHref(CLIENT_LANDING));
    },
    [api, reloadMe, router, selected, switching],
  );

  return {
    list,
    selected,
    select: setSelected,
    slots,
    switching,
    errorCode,
    startWorking,
    reloadList: loadList,
    reloadSlots: () => selected && loadSlots(selected),
  };
}
