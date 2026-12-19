import { checkIdentifier, isValidEgn } from '../../../interview/identifiers';
import type { AnswerValue } from '../../../interview/types';
import type { ChildFields } from '../../../api/finishTypes';

/** The six roles of the declarant on form 2005, Part II т. 1 to 6 (`role` of `Child` in filing.yaml). */
export const CHILD_ROLES = [
  'parent',
  'foster_parent',
  'guardian',
  'relative_family',
  'parent_after_divorce',
  'parent_unmarried',
] as const;
export type ChildRole = (typeof CHILD_ROLES)[number];

export const RESIDENCES = ['BG', 'EU_EEA'] as const;
export type Residence = (typeof RESIDENCES)[number];

export const MAX_CHILDREN = 20;

/** The text fields of one child on the screen, each with the path suffix the server names it by. */
export const CHILD_TEXT_PATHS = {
  firstName: 'firstName',
  middleName: 'middleName',
  lastName: 'lastName',
  personalId: 'personalId',
  birthDate: 'birthDate',
  decisionNumber: 'disabilityDecision.number',
  decisionDate: 'disabilityDecision.date',
  decisionValidUntil: 'disabilityDecision.validUntil',
  otherFirstName: 'otherParent.firstName',
  otherMiddleName: 'otherParent.middleName',
  otherLastName: 'otherParent.lastName',
  otherPersonalId: 'otherParent.personalId',
} as const;
export type ChildTextField = keyof typeof CHILD_TEXT_PATHS;
export type ChildChoiceField = 'residence' | 'role';
export type ChildFlagField = 'notInStateCare' | 'disabled' | 'hasOtherParent';

/** One child as the person edits it. `key` is stable across edits; `origin` is the place in the stored list. */
export interface ChildForm extends Record<ChildTextField | ChildChoiceField, string> {
  key: string;
  /** Index in the stored list when the child came from the server (its masked numbers belong to that place), else null. */
  origin: number | null;
  notInStateCare: boolean;
  disabled: boolean;
  hasOtherParent: boolean;
}

/** Error codes by full path (`children[1].birthDate`); `children` alone is the section. */
export type ChildErrors = Record<string, string>;

/** What the questionnaire says about the children (S3, L2). */
export interface ChildrenContext {
  /** S3 is yes: children are expected. */
  expected: boolean;
  /** L2: does any child have a disability decision; null when not answered or not known. */
  disabledAnswer: 'yes' | 'no' | null;
}

const isMasked = (v: string | null | undefined) => (v ?? '').includes('*');
const NAME = /^\p{L}[\p{L} '.-]*$/u;
const MAX_NAME = 100;
const MAX_TEXT = 100;

export function childrenContext(
  answers: Record<string, AnswerValue> | null | undefined,
): ChildrenContext {
  const l2 = answers?.L2;
  return {
    expected: answers?.S3 === 'yes',
    disabledAnswer: l2 === 'yes' || l2 === 'no' ? l2 : null,
  };
}

/** The section shows when the questionnaire expects children, or when some are stored (so they can be removed). */
export function showChildren(ctx: ChildrenContext, children: readonly unknown[]): boolean {
  return ctx.expected || children.length > 0;
}

const text = (v: string | null | undefined) => v ?? '';

export function emptyChild(key: string): ChildForm {
  return {
    key,
    origin: null,
    firstName: '',
    middleName: '',
    lastName: '',
    personalId: '',
    birthDate: '',
    residence: '',
    role: '',
    decisionNumber: '',
    decisionDate: '',
    decisionValidUntil: '',
    otherFirstName: '',
    otherMiddleName: '',
    otherLastName: '',
    otherPersonalId: '',
    notInStateCare: false,
    disabled: false,
    hasOtherParent: false,
  };
}

/** A stored child as a form: `index` is its place in the stored list. */
export function childForm(c: ChildFields, index: number, key: string): ChildForm {
  const other = c.otherParent;
  const decision = c.disabilityDecision;
  return {
    ...emptyChild(key),
    origin: index,
    firstName: text(c.firstName),
    middleName: text(c.middleName),
    lastName: text(c.lastName),
    personalId: text(c.personalId),
    birthDate: text(c.birthDate),
    residence: text(c.residence),
    role: text(c.role),
    decisionNumber: text(decision?.number),
    decisionDate: text(decision?.date),
    decisionValidUntil: text(decision?.validUntil),
    otherFirstName: text(other?.firstName),
    otherMiddleName: text(other?.middleName),
    otherLastName: text(other?.lastName),
    otherPersonalId: text(other?.personalId),
    notInStateCare: c.notInStateCare === true,
    disabled: c.disabled === true,
    hasOtherParent: other != null,
  };
}

/** A date typed as `ГГГГ-ММ-ДД` or `ДД.ММ.ГГГГ` as ISO text, or null when it is not a real date. */
export function normaliseDate(raw: string): string | null {
  const v = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const bg = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);
  const parts = iso ? [iso[1], iso[2], iso[3]] : bg ? [bg[3], bg[2], bg[1]] : null;
  if (!parts) return null;
  const [y, m, d] = parts.map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const orNull = (v: string) => (v.trim() === '' ? null : v.trim());
const dateOrRaw = (v: string) => (v.trim() === '' ? null : (normaliseDate(v) ?? v.trim()));
const idOrNull = (v: string) => (v.trim() === '' ? null : v.replace(/\s/g, ''));

function decisionOf(f: ChildForm): ChildFields['disabilityDecision'] {
  if (!f.disabled) return null;
  const number = orNull(f.decisionNumber);
  const date = dateOrRaw(f.decisionDate);
  const validUntil = dateOrRaw(f.decisionValidUntil);
  return number || date || validUntil ? { number, date, validUntil } : null;
}

function otherOf(f: ChildForm): ChildFields['otherParent'] {
  if (!f.hasOtherParent) return null;
  const other = {
    firstName: orNull(f.otherFirstName),
    middleName: orNull(f.otherMiddleName),
    lastName: orNull(f.otherLastName),
    personalId: idOrNull(f.otherPersonalId),
  };
  return Object.values(other).some((v) => v !== null) ? other : null;
}

/** One child as the save body wants it: blank is null, a masked number is sent back as it is (the server keeps the stored one). */
export function childBody(f: ChildForm): ChildFields {
  return {
    firstName: orNull(f.firstName),
    middleName: orNull(f.middleName),
    lastName: orNull(f.lastName),
    personalId: idOrNull(f.personalId),
    birthDate: dateOrRaw(f.birthDate),
    residence: orNull(f.residence),
    role: orNull(f.role),
    notInStateCare: f.notInStateCare ? true : null,
    disabled: f.disabled,
    disabilityDecision: decisionOf(f),
    otherParent: otherOf(f),
  };
}

/**
 * The server matches a masked number with the stored one by the child's place in the list. A child
 * that moved (an earlier one was removed) with a masked number needs the whole numbers first.
 */
export function needsWholeNumbers(forms: readonly ChildForm[]): boolean {
  return forms.some(
    (f, i) =>
      f.origin !== null &&
      f.origin !== i &&
      (isMasked(f.personalId) || (f.hasOtherParent && isMasked(f.otherPersonalId))),
  );
}

/** Puts the whole numbers (from a revealed read of the stored list) in place of the masks of children that moved. */
export function withWholeNumbers(
  bodies: ChildFields[],
  forms: readonly ChildForm[],
  whole: readonly ChildFields[],
): ChildFields[] {
  return bodies.map((body, i) => {
    const origin = forms[i]?.origin;
    const stored = origin == null || origin === i ? undefined : whole[origin];
    if (!stored) return body;
    const other = body.otherParent;
    return {
      ...body,
      personalId: isMasked(body.personalId) ? (stored.personalId ?? null) : body.personalId,
      otherParent:
        other && isMasked(other.personalId)
          ? { ...other, personalId: stored.otherParent?.personalId ?? null }
          : other,
    };
  });
}

/** The counts the server derives from the children; sent equal so that it finds no mismatch. */
export function withCounts(
  details: Record<string, string>,
  forms: readonly ChildForm[],
): Record<string, string> {
  if (forms.length === 0) return details;
  return {
    ...details,
    'children.count': String(forms.length),
    'children.disabled_count': String(forms.filter((f) => f.disabled).length),
  };
}

function nameError(value: string, required: boolean): string | null {
  const v = value.trim();
  if (v === '') return required ? 'required' : null;
  return v.length > MAX_NAME || !NAME.test(v) ? 'invalid_name' : null;
}

/** A number: ЕГН or ЛНЧ by checksum, or the mask that came with this very child. */
function numberError(value: string, mask: string | null, required: boolean): string | null {
  const v = value.trim();
  if (v === '') return required ? 'required' : null;
  if (mask !== null && v === mask) return null;
  return 'error' in checkIdentifier(v, ['EGN', 'LNCH']) ? 'invalid_egn' : null;
}

function dateError(value: string, required: boolean): string | null {
  const v = value.trim();
  if (v === '') return required ? 'required' : null;
  return normaliseDate(v) === null ? 'invalid_date' : null;
}

/** The mask stored for a child's number, only while the child is still in its place. */
function keptMask(stored: readonly ChildFields[], f: ChildForm, other: boolean): string | null {
  if (f.origin === null) return null;
  const s = stored[f.origin];
  const value = other ? s?.otherParent?.personalId : s?.personalId;
  // a child that moved keeps its mask too: the whole number is fetched at save time
  return isMasked(value) ? (value ?? null) : null;
}

function addIf(errors: ChildErrors, path: string, code: string | null) {
  if (code) errors[path] = code;
}

function personErrors(f: ChildForm, p: string, stored: readonly ChildFields[]) {
  const errors: ChildErrors = {};
  addIf(errors, `${p}.firstName`, nameError(f.firstName, true));
  addIf(errors, `${p}.middleName`, nameError(f.middleName, false));
  addIf(errors, `${p}.lastName`, nameError(f.lastName, true));
  addIf(errors, `${p}.personalId`, numberError(f.personalId, keptMask(stored, f, false), true));
  // the birth date can go only when the number is an ЕГН, which holds it
  const idIsEgn = isValidEgn(f.personalId.trim()) || isMasked(f.personalId);
  addIf(errors, `${p}.birthDate`, dateError(f.birthDate, !idIsEgn));
  return errors;
}

function otherErrors(f: ChildForm, p: string, stored: readonly ChildFields[]) {
  const errors: ChildErrors = {};
  if (!f.hasOtherParent) return errors;
  const any = [f.otherFirstName, f.otherMiddleName, f.otherLastName, f.otherPersonalId].some(
    (v) => v.trim() !== '',
  );
  addIf(errors, `${p}.otherParent.firstName`, nameError(f.otherFirstName, any));
  addIf(errors, `${p}.otherParent.middleName`, nameError(f.otherMiddleName, false));
  addIf(errors, `${p}.otherParent.lastName`, nameError(f.otherLastName, any));
  addIf(
    errors,
    `${p}.otherParent.personalId`,
    numberError(f.otherPersonalId, keptMask(stored, f, true), false),
  );
  return errors;
}

function decisionErrors(f: ChildForm, p: string) {
  const errors: ChildErrors = {};
  if (!f.disabled) return errors;
  const number = f.decisionNumber.trim();
  if (number.length > MAX_TEXT) errors[`${p}.disabilityDecision.number`] = 'invalid_text';
  addIf(errors, `${p}.disabilityDecision.date`, dateError(f.decisionDate, false));
  addIf(errors, `${p}.disabilityDecision.validUntil`, dateError(f.decisionValidUntil, false));
  return errors;
}

function oneChildErrors(f: ChildForm, i: number, stored: readonly ChildFields[]): ChildErrors {
  const p = `children[${i}]`;
  const errors = { ...personErrors(f, p, stored), ...decisionErrors(f, p) };
  if (!(RESIDENCES as readonly string[]).includes(f.residence)) {
    errors[`${p}.residence`] = 'invalid_residence';
  }
  if (!(CHILD_ROLES as readonly string[]).includes(f.role)) errors[`${p}.role`] = 'invalid_role';
  if (!f.notInStateCare) errors[`${p}.notInStateCare`] = 'required';
  return { ...errors, ...otherErrors(f, p, stored) };
}

/** Counts against the questionnaire: children expected, a disability answered yes or no. */
function consistencyErrors(forms: readonly ChildForm[], ctx: ChildrenContext): ChildErrors {
  const errors: ChildErrors = {};
  if (forms.length > MAX_CHILDREN) errors.children = 'too_many_children';
  else if (ctx.expected && forms.length === 0) errors.children = 'children_required';
  const disabled = forms.filter((f) => f.disabled).length;
  if (ctx.disabledAnswer === 'yes' && forms.length > 0 && disabled === 0) {
    errors.children = 'disabled_child_required';
  }
  if (ctx.disabledAnswer === 'no') {
    forms.forEach((f, i) => {
      if (f.disabled) errors[`children[${i}].disabled`] = 'disabled_not_expected';
    });
  }
  return errors;
}

/** Shape checks and the questionnaire's counts; the server checks the same again and decides. */
export function validateChildren(
  forms: readonly ChildForm[],
  ctx: ChildrenContext,
  stored: readonly ChildFields[],
): ChildErrors {
  const errors = consistencyErrors(forms, ctx);
  forms.forEach((f, i) => Object.assign(errors, oneChildErrors(f, i, stored)));
  return errors;
}

/** The server's errors for the children (`children[1].birthDate`, `children`); a count mismatch lands on the section. */
export function serverChildErrors(
  errors: readonly { field: string; code: string }[] | undefined,
): ChildErrors {
  const out: ChildErrors = {};
  for (const e of errors ?? []) {
    if (e.field === 'children' || e.field.startsWith('children[')) out[e.field] = e.code;
    else if (e.field.startsWith('details.children.')) out.children = e.code;
  }
  return out;
}

/** The index of a child named by an error path, or null. */
export function childIndexOf(path: string): number | null {
  const m = /^children\[(\d+)\]/.exec(path);
  return m ? Number(m[1]) : null;
}

/** The indexes of the children that have an error. */
export function childrenWithErrors(errors: ChildErrors): number[] {
  const set = new Set<number>();
  for (const path of Object.keys(errors)) {
    const i = childIndexOf(path);
    if (i !== null) set.add(i);
  }
  return [...set];
}
