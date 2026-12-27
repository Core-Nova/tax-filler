import type { AdvanceTaxKind } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { moneyWords } from '../../../i18n/money';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { Calculator } from '../hooks/useCalculator';
import { type Income, quarterOf } from '../model/draft';
import { percentWords } from '../model/words';

function IncomeRow({
  income,
  kind,
  currency,
  onEdit,
}: Readonly<{
  income: Income;
  kind: AdvanceTaxKind | undefined;
  currency: string;
  onEdit: () => void;
}>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const name = localText(kind?.name, lang) || income.kind;
  const amount = moneyWords(income.amount, currency, lang);
  const edit = copyOf('advanceTax.incomes.edit');
  return (
    <Card testID={`income-${income.id}`}>
      <Text variant="answer">{name}</Text>
      <Text variant="answer" testID={`income-amount-${income.id}`}>
        {amount}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {[
          kind
            ? `${copyOf('advanceTax.expenses', { percent: percentWords(kind.expensePercent, lang) })}.`
            : '',
          copyOf(
            income.withheld ? 'advanceTax.incomes.withheld' : 'advanceTax.incomes.notWithheld',
          ),
        ]
          .filter((part) => part !== '')
          .join(' ')}
      </Text>
      <LinkButton
        testID={`income-edit-${income.id}`}
        align="flex-start"
        label={edit}
        accessibilityLabel={`${edit}: ${name}, ${amount}`}
        onPress={onEdit}
      />
    </Card>
  );
}

/** The incomes typed for a quarter, each one press away from changing it. */
export function IncomeList({
  calculator,
  quarter,
}: Readonly<{ calculator: Calculator; quarter: number }>) {
  const { layout, draft, openIncome } = calculator;
  const { incomes } = quarterOf(draft, quarter);
  if (incomes.length === 0) return null;
  return (
    <View style={{ gap: space.md }}>
      {incomes.map((income) => (
        <IncomeRow
          key={income.id}
          income={income}
          kind={layout.kinds.find((k) => k.code === income.kind)}
          currency={layout.currency}
          onEdit={() => {
            openIncome(quarter, income.id);
          }}
        />
      ))}
    </View>
  );
}
