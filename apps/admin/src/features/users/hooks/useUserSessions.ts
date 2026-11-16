import { useEffect, useState } from 'react';
import { userSessions } from '../api/usersApi';
import { type UserSession, problemText } from '../model/user';

export type SessionsState =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; sessions: UserSession[] };

/** The sessions of one account; `version` changes after an action to load them again. */
export function useUserSessions(id: string, version: number): SessionsState {
  const [state, setState] = useState<SessionsState>({ status: 'loading' });

  useEffect(() => {
    let current = true;
    userSessions(id).then(
      (sessions) => current && setState({ status: 'ready', sessions }),
      (error: unknown) => current && setState({ status: 'failed', message: problemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [id, version]);

  return state;
}
