import { checkIdentifier } from '../../../interview/identifiers';
import type { AnswerValue } from '../../../interview/types';
import type { HomeAddressFields, SpouseFields } from '../../../api/finishTypes';

/** Who signed the mortgage contract (Appendix 10 Part V т. 3; `loanSignedBy` of `Spouse` in filing.yaml). */
export const LOAN_SIGNERS = ['self', 'spouse', 'both'] as const;
export type LoanSigner = (typeof LOAN_SIGNERS)[number];

export const SPOUSE_FIELDS = [
  'firstName',
  'middleName',
  'lastName',
  'personalId',
  'loanSignedBy',
] as const;
export type SpouseField = (typeof SPOUSE_FIELDS)[number];
export type SpouseForm = Record<SpouseField, string>;

export const HOME_FIELDS = ['region', 'municipality', 'settlement', 'postcode', 'street'] as const;
export type HomeField = (typeof HOME_FIELDS)[number];
export type HomeForm = Record<HomeField, string>;

/** Error codes by server path: `spouse.personalId`, `repairedHome.postcode`. */
export type ReliefErrors = Record<string, string>;

/** What the questionnaire says about the two reliefs. */
export interface ReliefContext {
  /** L7 and L7A are yes: the young-family relief is in play, so Part V т. 6 needs the spouse (whatever L7B says). */
  spouseNeeded: boolean;
  /** L9 is yes: the home repair relief is in play, so Part VIII т. 3 needs the address. */
  homeNeeded: boolean;
}

const MAX_NAME = 100;
const MAX_TEXT = 100;
const MAX_STREET = 200;
const NAME = /^\p{L}[\p{L} '.-]*$/u;
const POSTCODE = /^[0-9]{4}$/;

const isMasked = (v: string | null | undefined) => (v ?? '').includes('*');
const text = (v: string | null | undefined) => v ?? '';
const orNull = (v: string) => (v.trim() === '' ? null : v.trim());

export function reliefContext(
  answers: Record<string, AnswerValue> | null | undefined,
): ReliefContext {
  return {
    spouseNeeded: answers?.L7 === 'yes' && answers?.L7A === 'yes',
    homeNeeded: answers?.L9 === 'yes',
  };
}

const isBlank = (values: readonly string[]) => values.every((v) => v.trim() === '');

export function emptySpouse(): SpouseForm {
  return { firstName: '', middleName: '', lastName: '', personalId: '', loanSignedBy: '' };
}

export function emptyHome(): HomeForm {
  return { region: '', municipality: '', settlement: '', postcode: '', street: '' };
}

export function spouseForm(s: SpouseFields | null | undefined): SpouseForm {
  return {
    firstName: text(s?.firstName),
    middleName: text(s?.middleName),
    lastName: text(s?.lastName),
    personalId: text(s?.personalId),
    loanSignedBy: text(s?.loanSignedBy),
  };
}

export function homeForm(h: HomeAddressFields | null | undefined): HomeForm {
  return {
    region: text(h?.region),
    municipality: text(h?.municipality),
    settlement: text(h?.settlement),
    postcode: text(h?.postcode),
    street: text(h?.street),
  };
}

/** The section shows when the relief is in play, or when something is stored (so it can be changed or removed). */
export const showSpouse = (ctx: ReliefContext, stored: SpouseFields | null | undefined) =>
  ctx.spouseNeeded || stored != null;
export const showHome = (ctx: ReliefContext, stored: HomeAddressFields | null | undefined) =>
  ctx.homeNeeded || stored != null;

/** The save body: nothing entered is null (clears), a masked number goes back as it is (the server keeps the stored one). */
export function spouseBody(f: SpouseForm): SpouseFields | null {
  if (isBlank(Object.values(f))) return null;
  return {
    firstName: orNull(f.firstName),
    middleName: orNull(f.middleName),
    lastName: orNull(f.lastName),
    personalId: f.personalId.trim() === '' ? null : f.personalId.replace(/\s/g, ''),
    loanSignedBy: orNull(f.loanSignedBy),
  };
}

export function homeBody(f: HomeForm): HomeAddressFields | null {
  if (isBlank(Object.values(f))) return null;
  return {
    region: orNull(f.region),
    municipality: orNull(f.municipality),
    settlement: orNull(f.settlement),
    postcode: orNull(f.postcode),
    street: orNull(f.street),
  };
}

function nameError(value: string, required: boolean): string | null {
  const v = value.trim();
  if (v === '') return required ? 'required' : null;
  return v.length > MAX_NAME || !NAME.test(v) ? 'invalid_name' : null;
}

function textError(value: string, required: boolean, max: number, code: string): string | null {
  const v = value.trim();
  if (v === '') return required ? 'required' : null;
  return v.length > max ? code : null;
}

function addIf(errors: ReliefErrors, path: string, code: string | null) {
  if (code) errors[path] = code;
}

/**
 * The spouse: when the relief is in play (or something is entered) names and number are needed; the signer of the loan
 * only while the relief is in play. `mask` is the number as stored, the only mask that may stay.
 */
export function validateSpouse(
  f: SpouseForm,
  ctx: ReliefContext,
  mask: string | null,
): ReliefErrors {
  const errors: ReliefErrors = {};
  const empty = isBlank(Object.values(f));
  if (empty && !ctx.spouseNeeded) return errors;
  addIf(errors, 'spouse.firstName', nameError(f.firstName, true));
  addIf(errors, 'spouse.middleName', nameError(f.middleName, false));
  addIf(errors, 'spouse.lastName', nameError(f.lastName, true));
  const id = f.personalId.trim();
  if (id === '') errors['spouse.personalId'] = 'required';
  else if (!(isMasked(mask) && id === mask) && 'error' in checkIdentifier(id, ['EGN', 'LNCH'])) {
    errors['spouse.personalId'] = 'invalid_egn';
  }
  const signer = f.loanSignedBy.trim();
  if (signer === '' && ctx.spouseNeeded) errors['spouse.loanSignedBy'] = 'invalid_choice';
  else if (signer !== '' && !(LOAN_SIGNERS as readonly string[]).includes(signer)) {
    errors['spouse.loanSignedBy'] = 'invalid_choice';
  }
  return errors;
}

/** The address of the repaired home (Part VIII т. 3.1 to 3.5): all five when the relief is in play. */
export function validateHome(f: HomeForm, ctx: ReliefContext): ReliefErrors {
  const errors: ReliefErrors = {};
  if (isBlank(Object.values(f)) && !ctx.homeNeeded) return errors;
  const need = ctx.homeNeeded;
  addIf(errors, 'repairedHome.region', textError(f.region, need, MAX_TEXT, 'invalid_text'));
  addIf(
    errors,
    'repairedHome.municipality',
    textError(f.municipality, need, MAX_TEXT, 'invalid_text'),
  );
  addIf(errors, 'repairedHome.settlement', textError(f.settlement, true, MAX_TEXT, 'invalid_text'));
  addIf(errors, 'repairedHome.street', textError(f.street, true, MAX_STREET, 'invalid_address'));
  const code = f.postcode.trim();
  if (code === '' ? need : !POSTCODE.test(code)) {
    errors['repairedHome.postcode'] = code === '' ? 'required' : 'invalid_postcode';
  }
  return errors;
}

/** The server's errors for the two objects, by path; anything else is not on these sections. */
export function serverReliefErrors(
  errors: readonly { field: string; code: string }[] | undefined,
): ReliefErrors {
  const out: ReliefErrors = {};
  for (const e of errors ?? []) {
    if (e.field.startsWith('spouse.') || e.field.startsWith('repairedHome.')) out[e.field] = e.code;
  }
  return out;
}
