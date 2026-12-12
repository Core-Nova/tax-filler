import { useCallback, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../../delegation/api/attempt';

export type JoinState =
  | { status: 'form'; busy: boolean; errorCode: string | null }
  | { status: 'done'; tokenRefreshed: boolean };

/**
 * Joining a firm: the code goes in the body of one call (never into an address); `tokenRefreshed` says whether the
 * session now carries the firm, so the workspace can open at once. Error codes: `invitation_not_found`, `already_member`.
 */
export function useJoinFirm(initialCode: string) {
  const { api, reload } = useAuth();
  const [code, setCode] = useState(initialCode);
  const [state, setState] = useState<JoinState>({ status: 'form', busy: false, errorCode: null });

  const submit = useCallback(async () => {
    const trimmed = code.trim();
    if (!trimmed) return;
    setState({ status: 'form', busy: true, errorCode: null });
    const result = await attempt(() => api.acceptFirmInvitation(trimmed));
    if (!result.ok) {
      setState({ status: 'form', busy: false, errorCode: result.code });
      return;
    }
    setCode('');
    setState({ status: 'done', tokenRefreshed: result.value.tokenRefreshed });
    void reload();
  }, [api, code, reload]);

  return { code, setCode, state, submit };
}
