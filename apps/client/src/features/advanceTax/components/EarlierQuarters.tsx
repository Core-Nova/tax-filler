import { View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import { Section } from '../../../components/Section';
import { Card, LinkButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import type { Calculator } from '../hooks/useCalculator';
import { quarterOf } from '../model/draft';
import { quarterName } from '../model/words';
import { IncomeList } from './IncomeList';
import { QuarterMoney } from './QuarterMoney';

/** One earlier quarter: what was paid for it and, when the person wants the sums of the year, its incomes. */
function EarlierQuarter({
  calculator,
  quarter,
}: Readonly<{ calculator: Calculator; quarter: number }>) {
  const copyOf = useCopy();
  const { draft, pack, openIncome, changeQuarter } = calculator;
  const { incomes, noIncome } = quarterOf(draft, quarter);
  const name = quarterName(quarter, pack.year, copyOf);
  const add = copyOf(
    incomes.length > 0 ? 'advanceTax.incomes.addAnother' : 'advanceTax.earlier.open',
  );
  return (
    <Card testID={`earlier-${String(quarter)}`}>
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {name}
      </Text>
      <View style={{ gap: space.md }}>
        <QuarterMoney calculator={calculator} quarter={quarter} field="paid" />
        <IncomeList calculator={calculator} quarter={quarter} />
        {incomes.length > 0 ? (
          <QuarterMoney calculator={calculator} quarter={quarter} field="contributions" />
        ) : (
          <AnswerTile
            multi
            secondary
            testID={`earlier-none-${String(quarter)}`}
            label={copyOf('advanceTax.earlier.none')}
            accessibilityLabel={`${copyOf('advanceTax.earlier.none')}: ${name}`}
            selected={noIncome}
            onPress={() => {
              changeQuarter(quarter, { noIncome: !noIncome });
            }}
          />
        )}
        {noIncome ? null : (
          <LinkButton
            testID={`earlier-add-${String(quarter)}`}
            align="flex-start"
            label={add}
            accessibilityLabel={`${add}: ${name}`}
            onPress={() => {
              openIncome(quarter, null);
            }}
          />
        )}
      </View>
    </Card>
  );
}

/** The quarters before the chosen one; nothing for the first. */
export function EarlierQuarters({ calculator }: Readonly<{ calculator: Calculator }>) {
  const copyOf = useCopy();
  const earlier = calculator.layout.quarters.filter((q) => q.quarter < calculator.quarter);
  if (earlier.length === 0) return null;
  return (
    <Section
      testID="advance-tax-earlier"
      title={copyOf('advanceTax.earlier.title')}
      intro={copyOf('advanceTax.earlier.intro')}
    >
      {earlier.map(({ quarter }) => (
        <EarlierQuarter key={quarter} calculator={calculator} quarter={quarter} />
      ))}
    </Section>
  );
}
