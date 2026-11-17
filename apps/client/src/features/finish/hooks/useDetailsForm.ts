import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth, useI18n } from '../../../providers';
import {
  type FieldErrors,
  type FieldName,
  type Form,
  type Loaded,
  loadForm,
  serverErrors,
  toPutBody,
  validateForm,
} from '../model/details';
import type { DetailsResponse } from '../model/types';
import { codeOf } from './useCaseData';

/** The "eye" for the personal number: hidden, ready to show, or showing (hide again). */
export type RevealState = 'hidden' | 'show' | 'hide';

/**
 * Shows the whole personal number on request. The owner only: a 403 hides the button for good.
 * Hiding puts the masked value back, which a save sends unchanged to keep the stored number.
 */
function useReveal(
  caseId: string,
  maskedEgn: string,
  setEgn: (value: string) => void,
  fail: (code: string) => void,
) {
  const { api } = useAuth();
  const [state, setState] = useState<RevealState>(maskedEgn === '' ? 'hidden' : 'show');
  const toggle = useCallback(async () => {
    if (state === 'hide') {
      setEgn(maskedEgn);
      setState('show');
      return;
    }
    try {
      setEgn((await api.details(caseId, true)).stored.egn ?? '');
      setState('hide');
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setState('hidden');
      else fail(codeOf(e));
    }
  }, [api, caseId, maskedEgn, setEgn, fail, state]);
  return { state, toggle };
}

/** State and actions of the details form; `onSaved` runs after a successful save. */
export function useDetailsForm(
  resp: DetailsResponse,
  caseId: string,
  onSaved: () => void,
  onConflict: () => void,
) {
  const { api } = useAuth();
  const { errorText, t } = useI18n();
  const [loaded] = useState<Loaded>(() => loadForm(resp));
  const [form, setForm] = useState<Form>(loaded.form);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const setEgn = useCallback((egn: string) => setForm((f) => ({ ...f, egn })), []);
  const fail = useCallback((code: string) => setBanner(errorText(code)), [errorText]);
  const reveal = useReveal(caseId, loaded.maskedEgn, setEgn, fail);

  const onChange = useCallback((field: FieldName, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }, []);

  const onSave = useCallback(async () => {
    const found = validateForm(form, loaded.maskedEgn);
    setErrors(found);
    setBanner(undefined);
    if (Object.keys(found).length > 0) return setBanner(t('details.checkFields'));
    setSaving(true);
    try {
      await api.putDetails(caseId, toPutBody(form, loaded), loaded.version);
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) return onConflict();
      setErrors(serverErrors(e instanceof ApiError ? e.errors : undefined));
      setBanner(
        e instanceof ApiError && e.code === 'validation_failed'
          ? t('details.checkFields')
          : errorText(codeOf(e)),
      );
    } finally {
      setSaving(false);
    }
  }, [api, caseId, errorText, form, loaded, onConflict, onSaved, t]);

  return { form, errors, banner, saving, loaded, reveal, onChange, onSave };
}
