import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { fetchAccountantProfile, submitAccountantProfile } from '../api/accountantProfileApi';
import {
  type AccountantProfile,
  type ApplicationErrorKey,
  toApplication,
} from '../model/accountantProfile';
import { useAccountantTerms } from './useAccountantTerms';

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
  const terms = useAccountantTerms();
  const { check, choice, needed, setNeeded } = terms;

  const load = useCallback(() => {
    setState({ status: 'loading' });
    fetchAccountantProfile(api)
      .then((profile) => {
        setState({ status: 'ready', profile });
        setName(profile?.displayName ?? '');
        setNumber(profile?.registrationNumber ?? '');
        check(profile !== null);
      })
      .catch(() => setState({ status: 'error' }));
  }, [api, check]);

  useEffect(load, [load]);

  const send = useCallback(async () => {
    setError(undefined);
    const application = toApplication(name, number);
    setFieldErrors(application.ok ? [] : application.errors);
    // the boxes say what is missing even when a field is wrong too
    const acceptances = needed ? choice.collect() : [];
    if (!application.ok || !acceptances) return;
    setSending(true);
    try {
      const body = needed ? { ...application.value, acceptances } : application.value;
      const profile = await submitAccountantProfile(api, body);
      setState({ status: 'ready', profile });
      setNeeded(false);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      if (code === 'outdated_version') choice.outdated();
      else if (code === 'terms_not_accepted') setNeeded(true);
      setError(code === 'outdated_version' ? undefined : code);
    } finally {
      setSending(false);
    }
  }, [api, name, number, needed, choice, setNeeded]);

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
    terms,
    reload: load,
  };
}
