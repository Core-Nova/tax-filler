import { currencyLabel } from '../../../interview/logic';
import { useCopy } from '../../../i18n/useCopy';
import type { Calculator } from '../hooks/useCalculator';
import { type MoneyField, quarterOf } from '../model/draft';
import { MoneyInput } from './MoneyInput';

/** The contributions of a quarter or what was paid for it, as the person types it. */
export function QuarterMoney({
  calculator,
  quarter,
  field,
}: Readonly<{ calculator: Calculator; quarter: number; field: MoneyField }>) {
  const copyOf = useCopy();
  const { layout, draft, check, changeQuarter, pack } = calculator;
  const wrong = check?.problems.some((p) => p.quarter === quarter && p.field === field);
  return (
    <MoneyInput
      testID={`${field}-${String(quarter)}`}
      label={copyOf(`advanceTax.${field}.label`, {
        currency: currencyLabel(layout.currency),
        quarter: copyOf(`obligations.period.q${String(quarter)}`, { year: String(pack.year) }),
      })}
      hint={copyOf(`advanceTax.${field}.hint`)}
      error={wrong ? 'not_an_amount' : null}
      value={quarterOf(draft, quarter)[field]}
      onChange={(text) => {
        changeQuarter(quarter, { [field]: text });
      }}
    />
  );
}
