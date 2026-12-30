import { addDays } from '../../../i18n/dates';
import { type ConsentPurpose, type Consents, TERMS } from './consents';

/** The notice starts with the e-mail, this many days before the version applies (terms 1.5; identity's `lead-days`). */
const LEAD_DAYS = 14;
/** After that day it stays for the month the reader has to answer the change (ЗЗП чл. 147б, ал. 3), then it is old news. */
const DAYS_AFTER = 31;

/** A new version of the terms to tell the person about, and the day it applies to them (as their e-mail says). */
export interface TermsChange {
  purpose: ConsentPurpose;
  appliesOn: string;
}

/**
 * The new version of the terms to announce on `today` (`YYYY-MM-DD`, Europe/Sofia), whether or not it must be accepted
 * again: the person accepted an earlier version, and the day the new one applies is near. Null otherwise.
 */
export function termsChangeOn(consents: Consents, today: string): TermsChange | null {
  const purpose = consents.purposes.find((p) => p.document === TERMS);
  if (!purpose || purpose.status !== 'given' || purpose.version === purpose.currentVersion) {
    return null;
  }
  const appliesOn = purpose.appliesOn ?? purpose.effectiveDate;
  if (!appliesOn) return null;
  const due = today >= addDays(appliesOn, -LEAD_DAYS) && today <= addDays(appliesOn, DAYS_AFTER);
  return due ? { purpose, appliesOn } : null;
}
