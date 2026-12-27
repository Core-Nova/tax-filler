import type { AdvanceTaxSums } from '@taxfiller/api-types';
import { Section } from '../../../components/Section';
import { Card } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { AmountRow } from './AmountRow';

const ROWS = ['income', 'expenses', 'contributions', 'tax', 'withheld', 'paid'] as const;

/** The sums since the start of the year, over the quarters that were entered. */
export function YearSums({ sums, currency }: Readonly<{ sums: AdvanceTaxSums; currency: string }>) {
  const copyOf = useCopy();
  return (
    <Section
      testID="advance-tax-year"
      title={copyOf('advanceTax.year.title')}
      intro={copyOf('advanceTax.year.intro')}
    >
      <Card>
        {ROWS.map((row) => (
          <AmountRow
            key={row}
            testID={`year-${row}`}
            label={copyOf(`advanceTax.year.${row}`)}
            amount={sums[row]}
            currency={currency}
          />
        ))}
      </Card>
    </Section>
  );
}
