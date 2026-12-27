import type { AdvanceTaxQuarter } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { moneyWords } from '../../../i18n/money';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { Calculator } from '../hooks/useCalculator';
import { dueWords, isZero, movedWords, quarterName } from '../model/words';

/** Until when it is declared and paid, why the day differs from the one in the law, and whether it has passed. */
function OwedDate({ quarter, today }: Readonly<{ quarter: AdvanceTaxQuarter; today: string }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const { due } = quarter;
  if (!due || quarter.status !== 'OWED') return null;
  const moved = movedWords(due, lang, copyOf);
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="answer" color={colors.brand} testID="advance-tax-result-due">
        {copyOf('advanceTax.fileBy', { until: dueWords(due, lang, copyOf) })}
      </Text>
      {moved ? (
        <Text variant="caption" color={colors.textSecondary}>
          {moved}
        </Text>
      ) : null}
      {(due.effectiveDue ?? due.due) < today ? (
        <Text color={colors.warning} testID="advance-tax-result-passed">
          {copyOf('advanceTax.passed')}
        </Text>
      ) : null}
    </View>
  );
}

/** The answer first: what is left to pay for the quarter and by when. */
export function OwedCard({
  quarter,
  calculator,
}: Readonly<{ quarter: AdvanceTaxQuarter; calculator: Calculator }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const { layout, pack, today } = calculator;
  const { tax, paid } = quarter.sums;
  const nothing = isZero(quarter.toPay);
  const paidWords = {
    tax: moneyWords(tax, layout.currency, lang),
    paid: moneyWords(paid, layout.currency, lang),
  };
  const partly = copyOf(nothing ? 'advanceTax.result.settled' : 'advanceTax.result.of', paidWords);
  return (
    <Card testID="advance-tax-owed">
      <Text variant="label" color={colors.textSecondary}>
        {quarterName(quarter.quarter, pack.year, copyOf)}
      </Text>
      <Text variant="title" accessibilityRole="header" aria-level={2} testID="advance-tax-to-pay">
        {nothing
          ? copyOf('advanceTax.result.nothingToPay')
          : `${copyOf('advanceTax.result.toPay')}: ${moneyWords(quarter.toPay, layout.currency, lang)}`}
      </Text>
      <OwedDate quarter={quarter} today={today} />
      {isZero(paid) || isZero(tax) ? null : <Text testID="advance-tax-partly">{partly}</Text>}
      <Text color={colors.textSecondary}>{localText(quarter.explanation, lang)}</Text>
    </Card>
  );
}
