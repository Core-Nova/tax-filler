import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { fetchAccountantProfile, submitAccountantProfile } from '../api/accountantProfileApi';
import {
  type AccountantProfile,
  type ApplicationErrorKey,
  toApplication,
} from '../model/accountantProfile';

export type ProfileState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; profile: AccountantProfile | null };

/** The person's accountant request: load, the form fields, and sending it. Errors are keys or API codes. */
export function useAccountantProfile() {
  const { api } = useAuth();
  const [state, setState] = useState<ProfileState>({ status: 'loading' });
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [fieldErrors, setFieldErrors] = useState<ApplicationErrorKey[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    setState({ status: 'loading' });
    fetchAccountantProfile(api)
      .then((profile) => {
        setState({ status: 'ready', profile });
        setName(profile?.displayName ?? '');
        setNumber(profile?.registrationNumber ?? '');
      })
      .catch(() => setState({ status: 'error' }));
  }, [api]);

  useEffect(load, [load]);

  const send = useCallback(async () => {
    setError(undefined);
    const application = toApplication(name, number);
    setFieldErrors(application.ok ? [] : application.errors);
    if (!application.ok) return;
    setSending(true);
    try {
      const profile = await submitAccountantProfile(api, application.value);
      setState({ status: 'ready', profile });
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'generic');
    } finally {
      setSending(false);
    }
  }, [api, name, number]);

  return {
    state,
    name,
    number,
    setName,
    setNumber,
    fieldErrors,
    sending,
    error,
    send,
    reload: load,
  };
}
