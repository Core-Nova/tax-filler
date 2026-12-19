import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAnnounce } from '../../../components/announcer';
import { useAuth, useI18n } from '../../../providers';
import { confirmPhone, phoneQuery, removePhone, resendPhoneCode, setPhone } from '../api/phoneApi';
import {
  DEFAULT_WAIT_MS,
  type PhoneStage,
  type PhoneStatus,
  codeOf,
  isCode,
  normalisePhone,
  secondsUntil,
  stageOf,
} from '../model/phone';
import { REAUTHENTICATION_REQUIRED, useReauthentication } from './useReauthentication';

export type PhoneLoad =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; phone: PhoneStatus; stage: PhoneStage };

/** What the person is typing and what is going on; the number and the code are forgotten when they are not needed. */
export interface PhoneForm {
  /** The number field is open (always while there is no number; on "Change number" otherwise). */
  editing: boolean;
  /** The number as typed. */
  value: string;
  /** The code as typed. */
  code: string;
  busy: 'send' | 'confirm' | 'resend' | 'remove' | null;
  /** A code for `phone.error.*` or `errorText`. */
  error: string | undefined;
  /** When another code may be asked for (ISO), from the last answer. */
  resendAfter: string | undefined;
}

const IDLE: PhoneForm = {
  editing: false,
  value: '',
  code: '',
  busy: null,
  error: undefined,
  resendAfter: undefined,
};

/** The clock in whole milliseconds; a test passes its own. */
export type Clock = () => number;

/** Re-reads the clock every second while [active], so a wait counts down on screen. */
function useNow(clock: Clock, active: boolean): number {
  const [now, setNow] = useState(clock);
  useEffect(() => {
    if (!active) return;
    setNow(clock());
    const timer = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(timer);
  }, [active, clock]);
  return now;
}

function loadOf(query: ReturnType<typeof useQuery<PhoneStatus>>, gone: boolean): PhoneLoad {
  if (gone) return { status: 'hidden' };
  if (query.data) return { status: 'ready', phone: query.data, stage: stageOf(query.data) };
  if (!query.isError) return { status: 'loading' };
  return { status: hasStatus(query.error, 403, 404) ? 'hidden' : 'error' };
}

/**
 * "Phone number" (AF21): read it, set or change it (a recent sign-in is asked for the way "Change e-mail" does), enter the
 * code, ask for a new one after the wait the server named, remove the number. 404 (flag off) hides the section. The
 * number and the code are kept in this state only while they are typed and never leave it except to the BFF.
 */
export function usePhone(clock: Clock = Date.now) {
  const { api } = useAuth();
  const { t } = useI18n();
  const announce = useAnnounce();
  const query = useQuery(phoneQuery(api));
  const reauth = useReauthentication();
  const [form, setForm] = useState<PhoneForm>(IDLE);
  const [gone, setGone] = useState(false);
  const wait = secondsUntil(form.resendAfter, useNow(clock, form.resendAfter !== undefined));
  const keys = { invalidates: [queryKeys.account.phone(), queryKeys.account.textSettings()] };
  const send = useApiMutation({ mutationFn: (n: string) => setPhone(api, n), ...keys });
  const resend = useApiMutation({ mutationFn: () => resendPhoneCode(api), ...keys });
  const confirm = useApiMutation({ mutationFn: (c: string) => confirmPhone(api, c), ...keys });
  const remove = useApiMutation({ mutationFn: () => removePhone(api), ...keys });

  const fail = useCallback(
    (e: unknown) => {
      const code = errorCodeOf(e);
      if (hasStatus(e, 404)) setGone(true);
      const throttled = code === 'too_many_requests' ? clock() + DEFAULT_WAIT_MS : undefined;
      setForm((f) => ({
        ...f,
        busy: null,
        error: code === REAUTHENTICATION_REQUIRED ? undefined : code,
        ...(throttled ? { resendAfter: new Date(throttled).toISOString() } : {}),
        ...(code === 'too_many_attempts' ? { code: '' } : {}),
      }));
    },
    [clock],
  );

  const submit = useCallback(async (): Promise<void> => {
    const number = normalisePhone(form.value);
    if (!number) return setForm((f) => ({ ...f, error: 'invalid_phone' }));
    setForm((f) => ({ ...f, busy: 'send', error: undefined }));
    try {
      const sent = await send.mutateAsync(number);
      setForm({ ...IDLE, resendAfter: sent.resendAfter });
      announce(t('phone.codeSent'));
    } catch (e) {
      fail(e);
      if (errorCodeOf(e) === REAUTHENTICATION_REQUIRED) reauth.ask(submit);
    }
  }, [form.value, send, fail, reauth.ask, announce, t]);

  const ask = useCallback(async () => {
    setForm((f) => ({ ...f, busy: 'resend', error: undefined, code: '' }));
    try {
      const sent = await resend.mutateAsync();
      setForm((f) => ({ ...f, busy: null, resendAfter: sent.resendAfter }));
      announce(t('phone.codeSent'));
    } catch (e) {
      fail(e);
    }
  }, [resend, fail, announce, t]);

  const check = useCallback(async () => {
    if (!isCode(form.code)) return setForm((f) => ({ ...f, error: 'invalid_code' }));
    setForm((f) => ({ ...f, busy: 'confirm', error: undefined }));
    try {
      await confirm.mutateAsync(form.code);
      setForm(IDLE);
      announce(t('phone.verifiedNow'));
    } catch (e) {
      fail(e);
    }
  }, [form.code, confirm, fail, announce, t]);

  const drop = useCallback(async () => {
    setForm((f) => ({ ...f, busy: 'remove', error: undefined }));
    try {
      await remove.mutateAsync();
      setForm(IDLE);
      announce(t('phone.removed'));
    } catch (e) {
      fail(e);
    }
  }, [remove, fail, announce, t]);

  return {
    load: loadOf(query, gone),
    form,
    wait,
    reauth,
    reload: useCallback(() => void query.refetch(), [query.refetch]),
    open: useCallback(() => setForm((f) => ({ ...f, editing: true, error: undefined })), []),
    setValue: useCallback(
      (value: string) => setForm((f) => ({ ...f, value, error: undefined })),
      [],
    ),
    setCode: useCallback(
      (code: string) => setForm((f) => ({ ...f, code: codeOf(code), error: undefined })),
      [],
    ),
    close: useCallback(() => {
      reauth.cancel();
      setForm((f) => ({ ...IDLE, resendAfter: f.resendAfter }));
    }, [reauth.cancel]),
    submit,
    ask,
    check,
    drop,
  };
}
