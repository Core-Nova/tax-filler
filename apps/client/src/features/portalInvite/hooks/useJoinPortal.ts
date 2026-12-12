import { type Href, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../../delegation/api/attempt';
import { bumpWorkspaceEpoch } from '../../workspace/model/workspaces';
import { type JoinedView, NOT_YET, viewOf } from '../model/joined';

export type JoinPortalState =
  | { status: 'form'; busy: boolean; errorCode: string | null }
  | {
      status: 'done';
      view: JoinedView;
      firmId: string;
      /** A switch or a new check is running. */
      busy: boolean;
      errorCode: string | null;
      /** The last check found the portal still not ready. */
      stillNotReady: boolean;
    };

/**
 * Joining a client portal: the code goes in the body of one call (never into an address); the call waits while the firm
 * takes the acceptance over, which is why `busy` can last several seconds. Error codes: `invitation_not_found`,
 * `already_member`. `activate` makes the portal the active workspace (the offer when another one is open, and the
 * "check again" of a portal that was not ready), then opens it.
 */
export function useJoinPortal(initialCode: string) {
  const { api, reload } = useAuth();
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [state, setState] = useState<JoinPortalState>({
    status: 'form',
    busy: false,
    errorCode: null,
  });
  const running = useRef(false);

  const submit = useCallback(async () => {
    const trimmed = code.trim();
    if (!trimmed || running.current) return;
    running.current = true;
    setState({ status: 'form', busy: true, errorCode: null });
    const result = await attempt(() => api.acceptPortalInvitation(trimmed));
    running.current = false;
    if (!result.ok) {
      setState({ status: 'form', busy: false, errorCode: result.code });
      return;
    }
    setCode('');
    setState({
      status: 'done',
      view: viewOf(result.value),
      firmId: result.value.firmId,
      busy: false,
      errorCode: null,
      stillNotReady: false,
    });
    void reload();
  }, [api, code, reload]);

  const open = useCallback(() => {
    bumpWorkspaceEpoch();
    router.replace('/portal' as Href);
  }, [router]);

  const activate = useCallback(async () => {
    if (state.status !== 'done' || running.current) return;
    running.current = true;
    const { firmId } = state;
    setState({ ...state, busy: true, errorCode: null, stillNotReady: false });
    const result = await attempt(() => api.switchWorkspace(firmId));
    running.current = false;
    if (!result.ok) {
      const notYet = result.code === NOT_YET;
      setState({
        ...state,
        busy: false,
        errorCode: notYet ? null : result.code,
        stillNotReady: notYet,
      });
      return;
    }
    if (!result.value.tokenRefreshed) {
      setState({ ...state, view: 'signInAgain', busy: false });
      return;
    }
    await reload();
    open();
  }, [api, open, reload, state]);

  return { code, setCode, state, submit, activate, open };
}
