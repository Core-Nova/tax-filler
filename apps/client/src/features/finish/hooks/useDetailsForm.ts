import { useCallback, useState } from 'react';
import { type Api, ApiError } from '../../../api/client';
import { useAuth, useI18n } from '../../../providers';
import {
  type ChildForm,
  childBody,
  needsWholeNumbers,
  serverChildErrors,
  showChildren,
  withCounts,
  withWholeNumbers,
} from '../model/children';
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
import type { ChildFields, DetailsResponse } from '../../../api/finishTypes';
import { serverReliefErrors } from '../model/reliefParties';
import { useChildForms } from './useChildForms';
import { useConsentLagRetry } from '../../account';
import { useDetailsHealthConsent } from './useDetailsHealthConsent';
import { useReliefForms } from './useReliefForms';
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

/**
 * The children as the save body wants them. A child that moved up the list with a masked number
 * needs whole numbers, which only the owner can read: null when that read is refused.
 */
async function childBodies(
  api: Api,
  caseId: string,
  forms: readonly ChildForm[],
): Promise<ChildFields[] | null> {
  const bodies = forms.map(childBody);
  if (!needsWholeNumbers(forms)) return bodies;
  try {
    const whole = (await api.details(caseId, true)).stored.children ?? [];
    return withWholeNumbers(bodies, forms, whole);
  } catch {
    return null;
  }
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
  const [residence, setResidence] = useState<string | null>(loaded.taxResidence);
  const [residenceError, setResidenceError] = useState<string | undefined>(undefined);
  const kids = useChildForms(loaded.children, loaded.childrenContext);
  const kidsShown = showChildren(loaded.childrenContext, loaded.children);
  const health = useDetailsHealthConsent(kids, setBanner);
  const retryLag = useConsentLagRetry();
  const relief = useReliefForms(loaded.spouse, loaded.repairedHome, loaded.reliefContext);

  const setEgn = useCallback((egn: string) => setForm((f) => ({ ...f, egn })), []);
  const fail = useCallback((code: string) => setBanner(errorText(code)), [errorText]);
  const reveal = useReveal(caseId, loaded.maskedEgn, setEgn, fail);

  const onChange = useCallback((field: FieldName, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }, []);

  const onResidence = useCallback((value: string) => {
    setResidence(value);
    setResidenceError(undefined);
  }, []);

  /** A conflict reloads the case; a missing health-data consent opens the consent step. */
  const handled = useCallback(
    (e: unknown): boolean => {
      if (e instanceof ApiError && e.status === 409) {
        onConflict();
        return true;
      }
      return health.refused(e);
    },
    [health, onConflict],
  );

  const onSave = useCallback(async () => {
    const found = validateForm(form, loaded.maskedEgn);
    setErrors(found);
    setResidenceError(undefined);
    setBanner(undefined);
    const kidsOk = kidsShown ? kids.validate() : true;
    const reliefOk = relief.validate();
    if (Object.keys(found).length > 0 || !kidsOk || !reliefOk) {
      return setBanner(t('details.checkFields'));
    }
    setSaving(true);
    try {
      const children = await childBodies(api, caseId, kidsShown ? kids.forms : []);
      if (children === null) return setBanner(t('children.revealFailed'));
      const details = withCounts(loaded.extra, kidsShown ? kids.forms : []);
      const edited = { taxResidence: residence, children, details, ...relief.bodies() };
      await retryLag(() => api.putDetails(caseId, toPutBody(form, loaded, edited), loaded.version));
      onSaved();
    } catch (e) {
      if (handled(e)) return;
      const list = e instanceof ApiError ? e.errors : undefined;
      setErrors(serverErrors(list));
      kids.showServerErrors(serverChildErrors(list));
      relief.showServerErrors(serverReliefErrors(list));
      setResidenceError(list?.find((x) => x.field === 'taxResidence')?.code);
      setBanner(
        e instanceof ApiError && e.code === 'validation_failed'
          ? t('details.checkFields')
          : errorText(codeOf(e)),
      );
    } finally {
      setSaving(false);
    }
  }, [
    api,
    caseId,
    errorText,
    form,
    handled,
    kids,
    kidsShown,
    loaded,
    onSaved,
    relief,
    residence,
    retryLag,
    t,
  ]);

  return {
    form,
    errors,
    banner,
    saving,
    loaded,
    reveal,
    onChange,
    onSave,
    residence,
    residenceError,
    onResidence,
    kids: kidsShown ? { ...kids, setFlag: health.setFlag } : null,
    health,
    relief: relief.spouseShown || relief.homeShown ? relief : null,
  };
}
