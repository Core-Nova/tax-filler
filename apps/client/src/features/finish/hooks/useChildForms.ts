import { useCallback, useRef, useState } from 'react';
import {
  type ChildChoiceField,
  type ChildErrors,
  type ChildFlagField,
  type ChildForm,
  type ChildTextField,
  type ChildrenContext,
  CHILD_TEXT_PATHS,
  MAX_CHILDREN,
  childForm,
  childIndexOf,
  childrenWithErrors,
  emptyChild,
  validateChildren,
} from '../model/children';
import type { ChildFields } from '../../../api/finishTypes';

/** Fields of a child that clear their own error (and the ones that depend on them) when edited. */
const CLEARS: Partial<Record<keyof ChildForm, string[]>> = {
  disabled: ['disabled', 'disabilityDecision.number', 'disabilityDecision.date'],
  personalId: ['personalId', 'birthDate'],
};

function pathOf(field: keyof ChildForm): string {
  if (field in CHILD_TEXT_PATHS) return CHILD_TEXT_PATHS[field as ChildTextField];
  return field;
}

/** The errors that remain after one field of the child at `index` was edited. */
function without(errors: ChildErrors, index: number, field: keyof ChildForm): ChildErrors {
  const own = CLEARS[field] ?? [pathOf(field)];
  const next = { ...errors };
  delete next.children;
  for (const suffix of own) delete next[`children[${index}].${suffix}`];
  return next;
}

/**
 * The children being edited: the list, which cards are open, the errors by path. Removing a child
 * drops the errors of every child (their places shift); `validate` opens the cards that have one.
 */
export function useChildForms(stored: readonly ChildFields[], ctx: ChildrenContext) {
  const counter = useRef(0);
  const nextKey = useCallback(() => `child-${(counter.current += 1)}`, []);
  const [forms, setForms] = useState<ChildForm[]>(() =>
    stored.map((c, i) => childForm(c, i, `child-${(counter.current += 1)}`)),
  );
  const [errors, setErrors] = useState<ChildErrors>({});
  const [open, setOpen] = useState<string[]>([]);

  const add = useCallback(() => {
    if (forms.length >= MAX_CHILDREN) return;
    const key = nextKey();
    setForms((list) => [...list, emptyChild(key)]);
    setOpen((o) => [...o, key]);
    setErrors((e) => without(e, -1, 'key'));
  }, [forms.length, nextKey]);

  const patch = useCallback(
    (key: string, change: Partial<ChildForm>, field: keyof ChildForm) => {
      const index = forms.findIndex((f) => f.key === key);
      setForms((list) => list.map((f) => (f.key === key ? { ...f, ...change } : f)));
      setErrors((e) => without(e, index, field));
    },
    [forms],
  );

  const setText = useCallback(
    (key: string, field: ChildTextField | ChildChoiceField, value: string) =>
      patch(key, { [field]: value }, field),
    [patch],
  );
  const setFlag = useCallback(
    (key: string, field: ChildFlagField, value: boolean) => patch(key, { [field]: value }, field),
    [patch],
  );

  const remove = useCallback((key: string) => {
    setForms((list) => list.filter((f) => f.key !== key));
    setOpen((o) => o.filter((k) => k !== key));
    setErrors({});
  }, []);

  /** Takes the disability mark off every child (the person declined the health-data consent). */
  const clearDisabled = useCallback(() => {
    setForms((list) => list.map((f) => (f.disabled ? { ...f, disabled: false } : f)));
    setErrors({});
  }, []);

  const toggle = useCallback(
    (key: string) => setOpen((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key])),
    [],
  );

  /** Checks the children; true when fine. Cards with errors open. */
  const validate = useCallback((): boolean => {
    const found = validateChildren(forms, ctx, stored);
    setErrors(found);
    const withErrors = childrenWithErrors(found).flatMap((i) => forms[i]?.key ?? []);
    setOpen((o) => [...new Set([...o, ...withErrors])]);
    return Object.keys(found).length === 0;
  }, [ctx, forms, stored]);

  /** Server errors by path; the cards they name open. */
  const showServerErrors = useCallback(
    (found: ChildErrors) => {
      setErrors(found);
      const keys = Object.keys(found).flatMap((p) => {
        const i = childIndexOf(p);
        return i === null ? [] : (forms[i]?.key ?? []);
      });
      setOpen((o) => [...new Set([...o, ...keys])]);
    },
    [forms],
  );

  return {
    forms,
    errors,
    open,
    add,
    setText,
    setFlag,
    remove,
    toggle,
    clearDisabled,
    validate,
    showServerErrors,
  };
}

export type ChildFormsState = ReturnType<typeof useChildForms>;
