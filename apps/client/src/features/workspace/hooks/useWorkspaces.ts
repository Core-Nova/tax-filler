import type { Workspace } from '@taxfiller/api-types';
import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../../delegation/api/attempt';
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

/**
 * The person's workspaces and the switch between them. After a switch the session is read again, everything loaded for
 * the previous workspace is dropped (the epoch of the firm and portal shells) and the workspace opens by its kind.
 */
export function useWorkspaces() {
  const { api, reload } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<WorkspaceState>({
    items: [],
    switching: null,
    errorCode: null,
    signInAgain: false,
  });
  const alive = useRef(true);
  const busy = useRef(false);

  useEffect(() => {
    alive.current = true;
    void attempt(() => api.workspaces()).then((result) => {
      if (alive.current && result.ok) setState((s) => ({ ...s, items: result.value }));
    });
    return () => {
      alive.current = false;
    };
  }, [api]);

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
        bumpWorkspaceEpoch();
        router.replace(routeOf(workspace) as Href);
      } finally {
        busy.current = false;
      }
    },
    [api, reload, router],
  );

  return { ...state, switchTo };
}
