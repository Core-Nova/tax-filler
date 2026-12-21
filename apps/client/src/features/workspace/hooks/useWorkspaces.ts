import type { Workspace } from '@taxfiller/api-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../../../api/attempt';
import { workspacesQuery } from '../api/workspaceQueries';
import { bumpWorkspaceEpoch, routeOf } from '../model/workspaces';

export interface WorkspaceState {
  /** Every workspace; empty until read, and when it cannot be read (the switcher then stays out of the way). */
  items: Workspace[];
  /** The firm being switched to, while the call runs. */
  switching: string | null;
  errorCode: string | null;
  /** The switch worked but the session could not be renewed: signing in again opens the workspace. */
  signInAgain: boolean;
}

const NO_WORKSPACES: Workspace[] = [];

/**
 * The person's workspaces and the switch between them. After a switch the session is read again, everything loaded for
 * the previous workspace is dropped (the epoch of the firm and portal shells) and the workspace opens by its kind.
 */
export function useWorkspaces() {
  const { api, reload } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const list = useQuery(workspacesQuery(api));
  const [state, setState] = useState<Omit<WorkspaceState, 'items'>>({
    switching: null,
    errorCode: null,
    signInAgain: false,
  });
  const alive = useRef(true);
  const busy = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const switchTo = useCallback(
    async (workspace: Workspace) => {
      if (busy.current) return;
      busy.current = true;
      setState((s) => ({ ...s, switching: workspace.firmId, errorCode: null, signInAgain: false }));
      const result = await attempt(() => api.switchWorkspace(workspace.firmId));
      try {
        if (!result.ok) {
          if (alive.current) setState((s) => ({ ...s, switching: null, errorCode: result.code }));
          return;
        }
        if (!result.value.tokenRefreshed) {
          if (alive.current) setState((s) => ({ ...s, switching: null, signInAgain: true }));
          return;
        }
        await reload();
        void client.resetQueries(); // nothing read for the previous workspace is shown in the new one
        bumpWorkspaceEpoch();
        router.replace(toHref(routeOf(workspace)));
      } finally {
        busy.current = false;
      }
    },
    [api, client, reload, router],
  );

  return { ...state, items: list.data ?? NO_WORKSPACES, switchTo };
}
