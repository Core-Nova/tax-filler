import type {
  ChildFields,
  DetailsFields,
  DetailsResponse,
  FieldError,
  HomeAddressFields,
  PutDetailsBody,
  SpouseFields,
} from '../../../api/finishTypes';
import { type ChildrenContext, childrenContext } from './children';
import { type ReliefContext, reliefContext } from './reliefParties';
import { isBulgarianIban, isValidEgn, isValidIban } from './validators';

export const FIELDS = [
  'firstName',
  'middleName',
  'lastName',
  'egn',
  'iban',
  'address',
  'phone',
  'email',
] as const;
export type FieldName = (typeof FIELDS)[number];
export type Form = Record<FieldName, string>;
export type FieldErrors = Partial<Record<FieldName, string>>;

/** What was loaded: the form to show, and what a save must send back besides the form. */
export interface Loaded {
  form: Form;
  /** The values come from documents, nothing was stored yet. */
  prefilled: boolean;
  /** The masked personal number as stored (`******1234`), sent back unchanged to keep it. */
  maskedEgn: string;
  /** Counts and relief amounts: not on this screen, echoed so that a save does not clear them. */
  extra: Record<string, string>;
  /** Tax residence and the children of forms 2005 and 2006 as stored (masked numbers); the screen edits them. */
  taxResidence: string | null;
  children: ChildFields[];
  /** What the questionnaire says about children (S3, L2). */
  childrenContext: ChildrenContext;
  /** What the questionnaire says about the young-family relief (L7, L7A) and the home repair (L9). */
  reliefContext: ReliefContext;
  /** The spouse (Appendix 10 Part V) and the repaired home (Part VIII) as stored (masked number); the screen edits them. */
  spouse: SpouseFields | null;
  repairedHome: HomeAddressFields | null;
  version: number;
}

const isMasked = (v: string) => v.includes('*');

function formOf(fields: DetailsFields | null | undefined, dropMasked: boolean): Form {
  const form = {} as Form;
  for (const name of FIELDS) form[name] = (fields?.[name] ?? '').trim();
  // a masked suggestion cannot be saved as a number: leave the field for the person to type
  if (dropMasked && isMasked(form.egn)) form.egn = '';
  return form;
}

const isEmpty = (form: Form) => FIELDS.every((n) => form[n] === '');

/** Stored values win; with nothing stored, the suggestions from documents fill the form. */
export function loadForm(resp: DetailsResponse): Loaded {
  const stored = formOf(resp.stored, false);
  const suggestion = resp.suggested ? formOf(resp.suggested, true) : null;
  const usingSuggestion = isEmpty(stored) && suggestion !== null && !isEmpty(suggestion);
  return {
    form: usingSuggestion ? suggestion : stored,
    prefilled: usingSuggestion,
    maskedEgn: isMasked(stored.egn) ? stored.egn : '',
    extra: resp.stored.details ?? {},
    taxResidence: resp.stored.taxResidence ?? null,
    children: resp.stored.children ?? [],
    childrenContext: childrenContext(resp.answers),
    reliefContext: reliefContext(resp.answers),
    spouse: resp.stored.spouse ?? null,
    repairedHome: resp.stored.repairedHome ?? null,
    version: resp.case.version,
  };
}

function valueOf(form: Form, name: FieldName): string | null {
  const v = form[name].trim();
  return v === '' ? null : v;
}

/**
 * The save body: blank becomes null (clears), the details are echoed, the masked number is kept.
 * Tax residence, children, spouse and repaired home are echoed as stored unless the screen passes its own (`edited`).
 */
export function toPutBody(
  form: Form,
  loaded: Pick<Loaded, 'extra'> &
    Partial<Pick<Loaded, 'taxResidence' | 'children' | 'spouse' | 'repairedHome'>>,
  edited: Partial<
    Pick<PutDetailsBody, 'taxResidence' | 'children' | 'details' | 'spouse' | 'repairedHome'>
  > = {},
): PutDetailsBody {
  return {
    firstName: valueOf(form, 'firstName'),
    middleName: valueOf(form, 'middleName'),
    lastName: valueOf(form, 'lastName'),
    egn: valueOf(form, 'egn'),
    iban: valueOf(form, 'iban'),
    address: valueOf(form, 'address'),
    phone: valueOf(form, 'phone'),
    email: valueOf(form, 'email'),
    details: edited.details ?? loaded.extra,
    taxResidence:
      edited.taxResidence === undefined ? (loaded.taxResidence ?? null) : edited.taxResidence,
    children: edited.children ?? loaded.children ?? [],
    spouse: edited.spouse === undefined ? (loaded.spouse ?? null) : edited.spouse,
    repairedHome:
      edited.repairedHome === undefined ? (loaded.repairedHome ?? null) : edited.repairedHome,
  };
}

/** Shape checks only: the error code of each field that is wrong, as the server would name it. */
export function validateForm(form: Form, maskedEgn: string): FieldErrors {
  const errors: FieldErrors = {};
  const egn = form.egn.trim();
  const unchangedMask = maskedEgn !== '' && egn === maskedEgn;
  if (egn !== '' && !unchangedMask && !isValidEgn(egn)) errors.egn = 'invalid_egn';
  const iban = form.iban.trim();
  if (iban !== '') {
    if (!isValidIban(iban)) errors.iban = 'invalid_iban';
    else if (!isBulgarianIban(iban)) errors.iban = 'iban_not_bulgarian';
  }
  return errors;
}

/** The server's per-field errors (`details.*` ones are not on this screen). */
export function serverErrors(errors: FieldError[] | undefined): FieldErrors {
  const out: FieldErrors = {};
  for (const e of errors ?? []) {
    if ((FIELDS as readonly string[]).includes(e.field)) out[e.field as FieldName] = e.code;
  }
  return out;
}

/** The field a missing entry or an Edit link names (`name` is the first name); null when not on this screen. */
export function fieldForKey(key: string | undefined): FieldName | null {
  if (!key) return null;
  if (key === 'name') return 'firstName';
  return (FIELDS as readonly string[]).includes(key) ? (key as FieldName) : null;
}
