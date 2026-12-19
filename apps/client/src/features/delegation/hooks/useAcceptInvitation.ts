import { useCallback, useState } from 'react';
import { useAuth } from '../../../providers';
import { attempt } from '../../../api/attempt';
import type { Grant } from '../model/delegation';

export type AcceptState =
  { status: 'form'; busy: boolean; errorCode: string | null } | { status: 'done'; grant: Grant };

/** Accepting an invitation: the code goes in the body of one call; the grant it made is shown after. */
export function useAcceptInvitation(initialCode: string) {
  const { api } = useAuth();
  const [code, setCode] = useState(initialCode);
  const [state, setState] = useState<AcceptState>({ status: 'form', busy: false, errorCode: null });

  const submit = useCallback(async () => {
    const trimmed = code.trim();
    if (!trimmed) return;
    setState({ status: 'form', busy: true, errorCode: null });
    const result = await attempt(() => api.acceptInvitation(trimmed));
    setState(
      result.ok
        ? { status: 'done', grant: result.value }
        : { status: 'form', busy: false, errorCode: result.code },
    );
  }, [api, code]);

  return { code, setCode, state, submit };
}
