import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../providers';
import type { MessageKey } from '../../../i18n/messages';
import { attempt } from '../../../api/attempt';
import {
  type InviteErrors,
  type InviteForm,
  DEFAULT_COUNTRY,
  countryChoices,
  dayOf,
  emptyInviteForm,
  inviteErrors,
  toInvitationBody,
} from '../model/delegation';
import { useDelegations } from './useDelegations';

/** Everything the taxpayer's "accountant access" screen does: the list, the invite form, cancel and revoke. */
export function useDelegationManager(now: () => Date = () => new Date()) {
  const { api } = useAuth();
  const { state, reload } = useDelegations();
  const [form, setForm] = useState<InviteForm | null>(null);
  const [errors, setErrors] = useState<InviteErrors>({});
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [defaultYear, setDefaultYear] = useState<number | undefined>(undefined);
  const [defaultCountry, setDefaultCountry] = useState<string>(DEFAULT_COUNTRY);
  // the countries with an open year (AC05): a choice is shown only for two or more; none while the registry is unread
  const [countries, setCountries] = useState<string[]>([]);
  // the newest tax year the registry offers; the calendar year while it cannot be read
  const taxYear = defaultYear ?? now().getFullYear();
  useEffect(() => {
    api
      .jurisdictions()
      .then((j) => {
        setDefaultYear(j.default?.taxYear);
        setDefaultCountry(j.default?.country ?? DEFAULT_COUNTRY);
        setCountries(countryChoices(j));
      })
      .catch(() => undefined);
  }, [api]);

  const finish = useCallback(
    (done: MessageKey) => {
      setNotice(done);
      setConfirming(null);
      reload();
    },
    [reload],
  );

  const openForm = useCallback(() => {
    setNotice(null);
    setErrorCode(null);
    setErrors({});
    setForm(emptyInviteForm(dayOf(now()), taxYear, defaultCountry));
  }, [now, taxYear, defaultCountry]);

  const submit = useCallback(async () => {
    if (!form) return;
    const found = inviteErrors(form, dayOf(now()), countries);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    setErrorCode(null);
    const result = await attempt(() => api.inviteAccountant(toInvitationBody(form, countries)));
    setBusy(false);
    if (!result.ok) return setErrorCode(result.code);
    setForm(null);
    finish('delegation.invite.sent');
  }, [api, countries, finish, form, now]);

  const cancelInvitation = useCallback(
    async (id: string) => {
      setBusy(true);
      setErrorCode(null);
      const result = await attempt(() => api.cancelInvitation(id));
      setBusy(false);
      if (!result.ok) return setErrorCode(result.code);
      finish('delegation.invitations.cancelled');
    },
    [api, finish],
  );

  const revoke = useCallback(
    async (id: string) => {
      setBusy(true);
      setErrorCode(null);
      const result = await attempt(() => api.revokeGrant(id));
      setBusy(false);
      if (!result.ok) return setErrorCode(result.code);
      finish('delegation.grants.revoked');
    },
    [api, finish],
  );

  return {
    state,
    reload,
    form,
    taxYear,
    countries,
    errors,
    confirming,
    busy,
    notice,
    errorCode,
    openForm,
    closeForm: () => setForm(null),
    change: (patch: Partial<InviteForm>) => setForm((f) => (f ? { ...f, ...patch } : f)),
    submit,
    cancelInvitation,
    askRevoke: setConfirming,
    revoke,
  };
}

export type DelegationManager = ReturnType<typeof useDelegationManager>;
