import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { PublicPageApi } from '../api/publicPageApi';
import { formProblem, waitMinutes, type FormField, type SignUpForm } from '../model/publicPage';

/** A message to show: its text key, its values, and the part of the form it belongs to. */
export interface Shown {
  field: FormField | 'form';
  key: string;
  values?: Record<string, string>;
}

/** The message for a refusal of the BFF; 429 says how long to wait, whatever the address typed. */
export function refusal(e: unknown): Shown {
  if (e instanceof ApiError && e.code === 'rate_limited') {
    return {
      field: 'form',
      key: 'pub.error.rate_limited',
      values: { minutes: String(waitMinutes(e.retryAfterMs)) },
    };
  }
  const code = e instanceof ApiError ? e.code : 'generic';
  if (code === 'not_found') return { field: 'form', key: 'pub.error.closed' };
  return { field: 'form', key: `error.${code}` };
}

/**
 * The sign-up from a firm's page: checks the form (the boxes must be ticked by her), sends it, and keeps the same
 * "check your e-mail" answer whether or not the address was known. Nothing typed is kept after it is sent.
 */
export function useFirmSignUp(api: PublicPageApi, slug: string) {
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Shown | undefined>(undefined);
  const [sent, setSent] = useState(false);

  const clear = useCallback(() => {
    setShown(undefined);
  }, []);

  const submit = useCallback(
    async (form: SignUpForm) => {
      const problem = formProblem(form);
      if (problem) {
        setShown({ field: problem.field, key: problem.key });
        return;
      }
      setBusy(true);
      setShown(undefined);
      try {
        await api.signUp(slug, {
          email: form.email.trim(),
          password: form.password,
          displayName: form.name.trim(),
          acceptTerms: true,
          newsConsent: form.news,
        });
        setSent(true);
      } catch (e) {
        setShown(refusal(e));
      } finally {
        setBusy(false);
      }
    },
    [api, slug],
  );

  return { busy, shown, sent, submit, clear };
}

/** Joining from a signed-in account: 202 reads as asked; 409 and 403 have their own text. */
export function useFirmJoin(api: PublicPageApi, slug: string) {
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Shown | undefined>(undefined);
  const [done, setDone] = useState(false);

  const join = useCallback(
    async (news: boolean) => {
      setBusy(true);
      setShown(undefined);
      try {
        await api.join(slug, news);
        setDone(true);
      } catch (e) {
        setShown(refusal(e));
      } finally {
        setBusy(false);
      }
    },
    [api, slug],
  );

  return { busy, shown, done, join };
}
