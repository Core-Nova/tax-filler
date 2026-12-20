import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useI18n } from '../../../providers';
import { HEALTH_CONSENT_REQUIRED, useHealthConsent } from '../../account';
import type { ChildFlagField } from '../model/children';
import type { ChildFormsState } from './useChildForms';

/** What opened the consent step: a child just ticked as disabled (`key`), or a save filing refused (null). */
interface Asked {
  key: string | null;
}

/**
 * V13: the health-data consent in "Your details". Ticking a child as disabled without the consent opens the step
 * instead; a save that filing refuses with `health_consent_required` (a consent withdrawn in another tab) opens it too.
 * Agreeing ticks the child (or asks to save again); declining leaves the child unmarked, so the relief is not applied.
 */
export function useDetailsHealthConsent(
  kids: ChildFormsState,
  setBanner: (text: string | undefined) => void,
) {
  const consent = useHealthConsent();
  const { t } = useI18n();
  const [asked, setAsked] = useState<Asked | null>(null);
  const needed = consent.enabled && consent.status === 'needed';

  /** The flag setter of the children section: ticking "disabled" without the consent asks for it first. */
  const setFlag = useCallback(
    (key: string, field: ChildFlagField, value: boolean) => {
      if (field === 'disabled' && value && needed) setAsked({ key });
      else kids.setFlag(key, field, value);
    },
    [kids, needed],
  );

  /** True when the error was the missing consent (the step is open now); the save form handles nothing else then. */
  const refused = useCallback(
    (e: unknown): boolean => {
      if (!(e instanceof ApiError) || e.code !== HEALTH_CONSENT_REQUIRED) return false;
      if (!consent.enabled) return false;
      consent.refresh();
      setAsked({ key: null });
      return true;
    },
    [consent],
  );

  const agree = useCallback(async () => {
    if (!asked || !(await consent.give())) return;
    setAsked(null);
    if (asked.key) kids.setFlag(asked.key, 'disabled', true);
    else setBanner(t('details.healthConsentSaved'));
  }, [asked, consent, kids, setBanner, t]);

  const decline = useCallback(() => {
    if (asked?.key === null) kids.clearDisabled();
    setAsked(null);
  }, [asked, kids]);

  return {
    open: asked !== null,
    ownerOnly: consent.status === 'unavailable',
    saving: consent.saving,
    error: consent.error,
    setFlag,
    refused,
    agree: () => void agree(),
    decline,
  };
}
