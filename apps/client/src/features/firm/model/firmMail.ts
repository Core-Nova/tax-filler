import type { BffFirmApi } from '@taxfiller/api-types';

export type FirmMailSettings = BffFirmApi.components['schemas']['FirmMailSettings'];
export type FirmMailInput = BffFirmApi.components['schemas']['FirmMailSettingsInput'];

/** What the form holds: text as typed (lower-cased on save), the chosen mailbox. */
export interface FirmMailForm {
  localPart: string;
  displayName: string;
  mailboxId: string | null;
  customDomain: string;
  customLocalPart: string;
}

const LOCAL = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const DOMAIN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const CUSTOM_LOCAL = /^[a-z0-9._-]{1,64}$/;

/** The form for [settings] (empty before the address is set). */
export function formOf(settings: FirmMailSettings | null | undefined): FirmMailForm {
  return {
    localPart: settings?.localPart ?? '',
    displayName: settings?.displayName ?? '',
    mailboxId: settings?.mailboxId ?? null,
    customDomain: settings?.customDomain ?? '',
    customLocalPart: settings?.customLocalPart ?? '',
  };
}

/** The fields that are not right yet, by name (`localPart`, `displayName`, `customDomain`, `customLocalPart`). */
export function formProblems(form: FirmMailForm): string[] {
  const problems: string[] = [];
  if (!LOCAL.test(form.localPart.trim().toLowerCase())) problems.push('localPart');
  const name = form.displayName.trim();
  if (name.length < 1 || name.length > 80) problems.push('displayName');
  const domain = form.customDomain.trim().toLowerCase();
  if (domain && !DOMAIN.test(domain)) problems.push('customDomain');
  const local = form.customLocalPart.trim().toLowerCase();
  if (local && !CUSTOM_LOCAL.test(local)) problems.push('customLocalPart');
  return problems;
}

/** The request body: lower case, empty optional fields as null; the custom local part only with a domain. */
export function inputOf(form: FirmMailForm): FirmMailInput {
  const domain = form.customDomain.trim().toLowerCase();
  const local = form.customLocalPart.trim().toLowerCase();
  return {
    localPart: form.localPart.trim().toLowerCase(),
    displayName: form.displayName.trim(),
    mailboxId: form.mailboxId,
    customDomain: domain || null,
    customLocalPart: domain && local ? local : null,
  };
}

/** The tone of the domain status for the badge. */
export function statusTone(
  status: FirmMailSettings['domainStatus'],
): 'success' | 'warning' | 'error' | 'neutral' {
  if (status === 'verified') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'failed') return 'error';
  return 'neutral';
}
