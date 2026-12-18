import type { AccountNotificationPreferences } from '@taxfiller/api-types';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth, useI18n } from '../../../providers';
import { attempt } from '../../delegation/api/attempt';
import { HttpNotificationsApi, type NotificationsApi } from '../api/notificationsApi';
import { type Audience, type Edits, audiencesOf, changesOf, editKey } from '../model/grid';
import {
  type DigestForm,
  type QuietHoursForm,
  digestChange,
  quietBody,
  quietValid,
} from '../model/schedule';

export type SettingsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; prefs: AccountNotificationPreferences };

/** The API of the signed-in person's own notification settings, in the language of the screen. */
export function useNotificationsApi(): NotificationsApi {
  const { api } = useAuth();
  const { lang } = useI18n();
  return useMemo(() => new HttpNotificationsApi(api, () => lang), [api, lang]);
}

/** Loads the settings and the audiences of the person; holds the pending switches until they are saved. */
export function useNotificationSettings(api: NotificationsApi) {
  const auth = useAuth();
  const [state, setState] = useState<SettingsState>({ status: 'loading' });
  const [audiences, setAudiences] = useState<Audience[]>(['account']);
  const [edits, setEdits] = useState<Edits>({});
  const [quiet, setQuiet] = useState<QuietHoursForm | null>(null);
  const [digest, setDigest] = useState<DigestForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<'idle' | 'done' | 'failed' | 'invalid'>('idle');

  const load = useCallback(() => {
    setState((s) => (s.status === 'ready' ? s : { status: 'loading' }));
    void attempt(() => api.preferences()).then((result) =>
      setState(result.ok ? { status: 'ready', prefs: result.value } : { status: 'error' }),
    );
  }, [api]);

  useEffect(load, [load]);
  useEffect(() => {
    let alive = true;
    void attempt(() => auth.api.workspaces()).then((result) => {
      if (alive && result.ok) setAudiences(audiencesOf(result.value));
    });
    return () => {
      alive = false;
    };
  }, [auth.api]);

  const toggle = useCallback((eventKey: string, channel: string, enabled: boolean) => {
    setSaved('idle');
    setEdits((e) => ({ ...e, [editKey(eventKey, channel)]: enabled }));
  }, []);

  const save = useCallback(async () => {
    if (state.status !== 'ready') return;
    const settings = changesOf(state.prefs, edits);
    const digestBody = digestChange(state.prefs, digest);
    if (quiet && !quietValid(quiet)) return setSaved('invalid');
    if (settings.length === 0 && !quiet && !digestBody) return;
    setSaving(true);
    const result = await attempt(() =>
      api.updatePreferences({
        ...(settings.length > 0 ? { settings } : {}),
        ...(quiet ? { quietHours: quietBody(quiet) } : {}),
        ...(digestBody ? { digest: digestBody } : {}),
      }),
    );
    setSaving(false);
    if (result.ok) {
      setState({ status: 'ready', prefs: result.value });
      setEdits({});
      setQuiet(null);
      setDigest(null);
    }
    setSaved(result.ok ? 'done' : 'failed');
  }, [api, digest, edits, quiet, state]);

  const dirty = Object.keys(edits).length > 0 || quiet !== null || digest !== null;
  const changeQuiet = useCallback((form: QuietHoursForm) => {
    setSaved('idle');
    setQuiet(form);
  }, []);
  const changeDigest = useCallback((form: DigestForm) => {
    setSaved('idle');
    setDigest(form);
  }, []);

  return {
    state,
    audiences,
    edits,
    quiet,
    digest,
    dirty,
    saving,
    saved,
    toggle,
    changeQuiet,
    changeDigest,
    save,
    reload: load,
  };
}
