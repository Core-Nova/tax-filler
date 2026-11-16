import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError, setCsrfToken, setUnauthorizedHandler } from '../../../api/http';
import { type Me, fetchMe, signOut } from '../api/sessionApi';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut'; reason: 'none' | 'logout' }
  | { status: 'failed' }
  | { status: 'signedIn'; me: Me };

interface SessionContextValue {
  state: SessionState;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | undefined>(undefined);

/** Loads `/api/admin/me` once and keeps the answer; a 401 anywhere turns the state into signed out. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  useEffect(() => {
    setUnauthorizedHandler(() => setState({ status: 'signedOut', reason: 'none' }));
    fetchMe().then(
      (me) => {
        setCsrfToken(me.csrfToken);
        setState({ status: 'signedIn', me });
      },
      (error: unknown) => {
        const unauthenticated = error instanceof ApiError && error.status === 401;
        setState(unauthenticated ? { status: 'signedOut', reason: 'none' } : { status: 'failed' });
      },
    );
    return () => setUnauthorizedHandler(undefined);
  }, []);

  const logout = useCallback(async () => {
    try {
      await signOut();
    } finally {
      setCsrfToken('');
      setState({ status: 'signedOut', reason: 'logout' });
    }
  }, []);

  const value = useMemo(() => ({ state, logout }), [state, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSessionState(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSessionState needs a SessionProvider');
  return value;
}

/** The signed-in admin; only components below the session gate call this. */
export function useMe(): Me {
  const { state } = useSessionState();
  if (state.status !== 'signedIn') throw new Error('useMe needs a signed-in session');
  return state.me;
}
