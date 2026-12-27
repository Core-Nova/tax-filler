import { useState } from 'react';
import type { Language } from '../../../i18n/messages';
import { formatDecimal } from '../../../interview/logic';
import { useI18n } from '../../../providers';
import { type Income, readAmount } from '../model/draft';

type AmountError = 'required' | 'not_an_amount' | 'too_large';

export interface IncomeForm {
  kind: string | null;
  amount: string;
  /** Null until the person answers. */
  withheld: boolean | null;
  withheldAmount: string;
  errors: {
    kind: boolean;
    amount: AmountError | null;
    withheld: boolean;
    withheldAmount: AmountError | null;
  };
  setKind: (kind: string | null) => void;
  setAmount: (text: string) => void;
  setWithheld: (withheld: boolean) => void;
  setWithheldAmount: (text: string) => void;
  /** The income when everything needed is there; else null, and the errors are shown. */
  submit: () => (Omit<Income, 'id'> & { id: string | null }) | null;
}

const errorOf = (raw: string, optional: boolean): AmountError | null => {
  const read = readAmount(raw);
  if (!('error' in read) || (optional && read.error === 'required')) return null;
  return read.error;
};

const valueOf = (raw: string): string | null => {
  const read = readAmount(raw);
  return 'ok' in read ? read.ok : null;
};

const shownAs = (amount: string | null | undefined, lang: Language): string =>
  amount ? formatDecimal(amount, lang) : '';

/** The fields of one income; nothing leaves the form before `submit`. */
export function useIncomeForm(initial: Income | undefined): IncomeForm {
  const { lang } = useI18n();
  const [kind, setKind] = useState<string | null>(initial?.kind ?? null);
  const [amount, setAmount] = useState(() => shownAs(initial?.amount, lang));
  const [withheld, setWithheld] = useState<boolean | null>(initial?.withheld ?? null);
  const [withheldAmount, setWithheldAmount] = useState(() =>
    shownAs(initial?.withheldAmount, lang),
  );
  const [tried, setTried] = useState(false);
  const found = {
    kind: kind === null,
    amount: errorOf(amount, false),
    withheld: withheld === null,
    withheldAmount: withheld ? errorOf(withheldAmount, true) : null,
  };
  const none = { kind: false, amount: null, withheld: false, withheldAmount: null };
  return {
    kind,
    amount,
    withheld,
    withheldAmount,
    errors: tried ? found : none,
    setKind,
    setAmount,
    setWithheld,
    setWithheldAmount,
    submit: () => {
      setTried(true);
      const value = valueOf(amount);
      const complete = kind !== null && value !== null && withheld !== null;
      if (!complete || found.withheldAmount) return null;
      const kept = withheld ? valueOf(withheldAmount) : null;
      return { id: initial?.id ?? null, kind, amount: value, withheld, withheldAmount: kept };
    },
  };
}
