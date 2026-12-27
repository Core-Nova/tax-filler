import type { AdvanceTaxGroup, AdvanceTaxLine, AdvanceTaxQuarter } from '@taxfiller/api-types';
import { Section } from '../../../components/Section';
import { Card, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { isZero, minus, percentWords } from '../model/words';
import { AmountRow } from './AmountRow';
import { LegalBasis } from './LegalBasis';

/** One income: what came in, less the expenses the law allows. */
function LineCard({ line, currency }: Readonly<{ line: AdvanceTaxLine; currency: string }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const percent = percentWords(line.expensePercent, lang);
  return (
    <Card testID={`step-line-${line.ref ?? line.kind}`}>
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {localText(line.name, lang)}
      </Text>
      <AmountRow
        label={copyOf('advanceTax.steps.received')}
        amount={line.amount}
        currency={currency}
      />
      <AmountRow
        label={copyOf('advanceTax.steps.expenses', { percent })}
        amount={minus(line.expenses)}
        currency={currency}
      />
      <AmountRow
        strong
        label={copyOf('advanceTax.steps.taxable')}
        amount={line.taxable}
        currency={currency}
      />
      {isZero(line.withheld) ? null : (
        <AmountRow
          label={copyOf('advanceTax.steps.withheld')}
          amount={line.withheld}
          currency={currency}
        />
      )}
      <Text variant="caption" color={colors.textSecondary}>
        {localText(line.explanation, lang)}
      </Text>
      <LegalBasis legalRef={line.legalRef} />
    </Card>
  );
}

/** The incomes one article taxes together: less the contributions, times the rate. */
function GroupCard({ group, currency }: Readonly<{ group: AdvanceTaxGroup; currency: string }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <Card testID={`step-group-${group.group}`}>
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {localText(group.name, lang)}
      </Text>
      <AmountRow
        label={copyOf('advanceTax.steps.taxable')}
        amount={group.taxable}
        currency={currency}
      />
      <AmountRow
        label={copyOf('advanceTax.steps.contributions')}
        amount={minus(group.contributions)}
        currency={currency}
      />
      <AmountRow label={copyOf('advanceTax.steps.base')} amount={group.base} currency={currency} />
      <AmountRow
        strong
        testID={`step-tax-${group.group}`}
        label={copyOf('advanceTax.steps.tax', { percent: percentWords(group.percent, lang) })}
        amount={group.tax}
        currency={currency}
      />
      <Text variant="caption" color={colors.textSecondary}>
        {localText(group.explanation, lang)}
      </Text>
      <LegalBasis legalRef={group.legalRef} />
    </Card>
  );
}

/** What was paid already and what is left; only when something was paid. */
function PaidCard({
  quarter,
  currency,
}: Readonly<{ quarter: AdvanceTaxQuarter; currency: string }>) {
  const copyOf = useCopy();
  const over = !isZero(quarter.overpaid);
  if (isZero(quarter.sums.paid)) return null;
  return (
    <Card testID="step-paid">
      <AmountRow
        label={copyOf('advanceTax.steps.total')}
        amount={quarter.sums.tax}
        currency={currency}
      />
      <AmountRow
        label={copyOf('advanceTax.steps.paid')}
        amount={minus(quarter.sums.paid)}
        currency={currency}
      />
      <AmountRow
        strong
        testID="step-left"
        label={copyOf(over ? 'advanceTax.steps.over' : 'advanceTax.steps.left')}
        amount={over ? quarter.overpaid : quarter.toPay}
        currency={currency}
      />
    </Card>
  );
}

/** How the tax of the quarter came about, line by line, in the engine's own explanations. */
export function Steps({
  quarter,
  currency,
}: Readonly<{ quarter: AdvanceTaxQuarter; currency: string }>) {
  const copyOf = useCopy();
  return (
    <Section testID="advance-tax-steps" title={copyOf('advanceTax.steps.title')}>
      {quarter.lines.map((line, i) => (
        <LineCard key={line.ref ?? `${line.kind}-${String(i)}`} line={line} currency={currency} />
      ))}
      {quarter.groups.map((group) => (
        <GroupCard key={group.group} group={group} currency={currency} />
      ))}
      <PaidCard quarter={quarter} currency={currency} />
    </Section>
  );
}
