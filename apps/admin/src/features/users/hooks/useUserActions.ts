import { useCallback, useState } from 'react';
import { runUserAction, setUserRoles } from '../api/usersApi';
import { type AdminUser, type UserAction, problemText, rolesPayload } from '../model/user';

export type Pending = 'lock' | 'sign-out-everywhere' | 'roles';

const DONE: Record<UserAction, string> = {
  lock: 'The account is locked.',
  unlock: 'The account is unlocked.',
  'resend-verification': 'A new verification email was requested.',
  'sign-out-everywhere': 'All sessions of the account were ended.',
};

export interface UserActions {
  pending: Pending | undefined;
  busy: boolean;
  error: string | undefined;
  notice: string | undefined;
  ask: (what: Pending) => void;
  cancel: () => void;
  run: (action: UserAction) => void;
  confirm: (roles: string[]) => void;
}

/** Runs the account actions of one user; destructive ones wait in `pending` for the confirm dialog. */
export function useUserActions(user: AdminUser, onChanged: () => void): UserActions {
  const [pending, setPending] = useState<Pending | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | undefined>();

  const finish = useCallback(
    (done: string) => {
      setBusy(false);
      setPending(undefined);
      setNotice(done);
      onChanged();
    },
    [onChanged],
  );
  const fail = useCallback((e: unknown) => {
    setBusy(false);
    setError(problemText(e));
  }, []);

  const run = useCallback(
    (action: UserAction) => {
      setBusy(true);
      setError(undefined);
      setNotice(undefined);
      runUserAction(user.id, action).then(() => finish(DONE[action]), fail);
    },
    [user.id, finish, fail],
  );

  const confirm = useCallback(
    (roles: string[]) => {
      if (pending === 'roles') {
        setBusy(true);
        setError(undefined);
        setUserRoles(user.id, rolesPayload(roles)).then(() => finish('Roles saved.'), fail);
      } else if (pending) {
        run(pending);
      }
    },
    [pending, user.id, run, finish, fail],
  );

  const ask = useCallback((what: Pending) => {
    setError(undefined);
    setNotice(undefined);
    setPending(what);
  }, []);
  const cancel = useCallback(() => setPending(undefined), []);

  return { pending, busy, error, notice, ask, cancel, run, confirm };
}
