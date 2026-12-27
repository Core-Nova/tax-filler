import type { AdvanceTaxInput, AdvanceTaxLayout } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import type { PackRef } from '../api/advanceTaxQueries';
import {
  type AdvanceTaxDraft,
  type DraftCheck,
  type Income,
  type QuarterDraft,
  checkDraft,
  currentQuarter,
  quarterOf,
  withIncome,
  withQuarter,
  withoutIncome,
} from '../model/draft';
import { useDraft } from './useDraft';

type View =
  | { page: 'form' }
  | { page: 'income'; quarter: number; id: string | null }
  | { page: 'result'; input: AdvanceTaxInput };

export interface Calculator {
  pack: PackRef;
  layout: AdvanceTaxLayout;
  draft: AdvanceTaxDraft;
  /** The day the page is opened on, `YYYY-MM-DD`. */
  today: string;
  /** The quarter the page is about. */
  quarter: number;
  view: View;
  /** What is in the way of the calculation; shown from the first press of the button on. */
  check: DraftCheck | null;
  chooseQuarter: (quarter: number) => void;
  changeQuarter: (quarter: number, change: Partial<QuarterDraft>) => void;
  /** Opens an income (its id) or a new one (null). */
  openIncome: (quarter: number, id: string | null) => void;
  saveIncome: (quarter: number, income: Omit<Income, 'id'> & { id: string | null }) => void;
  removeIncome: (quarter: number, id: string) => void;
  compute: () => void;
  backToForm: () => void;
  startOver: () => void;
}

/** The page's state: which of its views is open, over the draft that is kept in memory. */
export function useCalculator(pack: PackRef, layout: AdvanceTaxLayout, today: string): Calculator {
  const { draft, change, startOver } = useDraft(pack);
  const [view, setView] = useState<View>({ page: 'form' });
  const [tried, setTried] = useState(false);
  const quarter = draft.quarter ?? currentQuarter(layout, today);
  const check = checkDraft(draft, quarter);
  const backToForm = useCallback(() => {
    setView({ page: 'form' });
  }, []);
  return {
    pack,
    layout,
    draft,
    today,
    quarter,
    view,
    check: tried ? check : null,
    chooseQuarter: (next) => {
      setTried(false);
      change((d) => ({ ...d, quarter: next }));
    },
    changeQuarter: (n, values) => {
      change((d) => withQuarter(d, n, values));
    },
    openIncome: (n, id) => {
      setView({ page: 'income', quarter: n, id });
    },
    saveIncome: (n, income) => {
      change((d) => withIncome(d, n, income));
      backToForm();
    },
    removeIncome: (n, id) => {
      change((d) => withoutIncome(d, n, id));
      backToForm();
    },
    compute: () => {
      setTried(true);
      if (check.input) setView({ page: 'result', input: check.input });
    },
    backToForm,
    startOver: () => {
      setTried(false);
      startOver();
    },
  };
}

/** The income a view is about; undefined for a new one. */
export const incomeOf = (draft: AdvanceTaxDraft, quarter: number, id: string | null) =>
  quarterOf(draft, quarter).incomes.find((i) => i.id === id);
