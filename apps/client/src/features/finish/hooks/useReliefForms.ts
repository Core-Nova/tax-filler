import { useCallback, useState } from 'react';
import {
  type HomeField,
  type HomeForm,
  type ReliefContext,
  type ReliefErrors,
  type SpouseField,
  type SpouseForm,
  emptyHome,
  emptySpouse,
  homeBody,
  homeForm,
  showHome,
  showSpouse,
  spouseBody,
  spouseForm,
  validateHome,
  validateSpouse,
} from '../model/reliefParties';
import type { HomeAddressFields, SpouseFields } from '../../../api/finishTypes';

/** The mask the server stored for the spouse's number: the only one that may stay in the field. */
const storedMask = (s: SpouseFields | null) => (s?.personalId?.includes('*') ? s.personalId : null);

/**
 * The spouse (Appendix 10 Part V т. 6) and the repaired home's address (Part VIII т. 3) being edited, with the
 * errors by server path. A section shows when its relief is in play or something is stored.
 */
export function useReliefForms(
  storedSpouse: SpouseFields | null,
  storedHome: HomeAddressFields | null,
  ctx: ReliefContext,
) {
  const [spouse, setSpouseForm] = useState<SpouseForm>(() => spouseForm(storedSpouse));
  const [home, setHomeForm] = useState<HomeForm>(() => homeForm(storedHome));
  const [errors, setErrors] = useState<ReliefErrors>({});

  const dropError = useCallback((path: string) => {
    setErrors((e) => {
      const next = { ...e };
      delete next[path];
      return next;
    });
  }, []);

  const setSpouse = useCallback(
    (field: SpouseField, value: string) => {
      setSpouseForm((f) => ({ ...f, [field]: value }));
      dropError(`spouse.${field}`);
    },
    [dropError],
  );
  const setHome = useCallback(
    (field: HomeField, value: string) => {
      setHomeForm((f) => ({ ...f, [field]: value }));
      dropError(`repairedHome.${field}`);
    },
    [dropError],
  );

  const clearSpouse = useCallback(() => {
    setSpouseForm(emptySpouse());
    setErrors((e) =>
      Object.fromEntries(Object.entries(e).filter(([p]) => !p.startsWith('spouse.'))),
    );
  }, []);
  const clearHome = useCallback(() => {
    setHomeForm(emptyHome());
    setErrors((e) =>
      Object.fromEntries(Object.entries(e).filter(([p]) => !p.startsWith('repairedHome.'))),
    );
  }, []);

  const spouseShown = showSpouse(ctx, storedSpouse);
  const homeShown = showHome(ctx, storedHome);

  /** Checks the sections that show; true when fine. */
  const validate = useCallback((): boolean => {
    const found = {
      ...(spouseShown ? validateSpouse(spouse, ctx, storedMask(storedSpouse)) : {}),
      ...(homeShown ? validateHome(home, ctx) : {}),
    };
    setErrors(found);
    return Object.keys(found).length === 0;
  }, [ctx, home, homeShown, spouse, spouseShown, storedSpouse]);

  /** What a save sends: the edited objects when their section shows, else what is stored. */
  const bodies = useCallback(
    () => ({
      spouse: spouseShown ? spouseBody(spouse) : storedSpouse,
      repairedHome: homeShown ? homeBody(home) : storedHome,
    }),
    [home, homeShown, spouse, spouseShown, storedHome, storedSpouse],
  );

  return {
    spouse,
    home,
    errors,
    spouseShown,
    homeShown,
    setSpouse,
    setHome,
    clearSpouse,
    clearHome,
    validate,
    bodies,
    showServerErrors: setErrors,
  };
}

export type ReliefFormsState = ReturnType<typeof useReliefForms>;
