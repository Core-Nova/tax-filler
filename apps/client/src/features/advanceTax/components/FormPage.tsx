import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { useContentWidth } from '../../../components/contentWidth';
import { Section } from '../../../components/Section';
import { Card, PrimaryButton, Screen, SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, size, space } from '../../../theme/tokens';
import type { Calculator } from '../hooks/useCalculator';
import { hasIncome, quarterOf } from '../model/draft';
import { EarlierQuarters } from './EarlierQuarters';
import { HomeLink } from './HomeLink';
import { IncomeList } from './IncomeList';
import { QuarterChooser } from './QuarterChooser';
import { QuarterMoney } from './QuarterMoney';

/** What came in during the chosen quarter. */
function Incomes({ calculator }: Readonly<{ calculator: Calculator }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const { quarter, draft, check, openIncome } = calculator;
  const none = quarterOf(draft, quarter).incomes.length === 0;
  return (
    <Section
      testID="advance-tax-incomes"
      title={copyOf('advanceTax.incomes.title')}
      intro={copyOf('advanceTax.incomes.intro')}
    >
      {none && check?.noIncome ? (
        <Text testID="advance-tax-no-income" color={colors.error} accessibilityRole="alert">
          {copyOf('advanceTax.incomes.missing')}
        </Text>
      ) : null}
      {none && !check?.noIncome ? (
        <Text testID="advance-tax-no-income" color={colors.textSecondary}>
          {copyOf('advanceTax.incomes.empty')}
        </Text>
      ) : null}
      <IncomeList calculator={calculator} quarter={quarter} />
      <SecondaryButton
        testID="advance-tax-add-income"
        label={copyOf(none ? 'advanceTax.incomes.add' : 'advanceTax.incomes.addAnother')}
        onPress={() => {
          openIncome(quarter, null);
        }}
      />
    </Section>
  );
}

/** The fields of a quarter with advance tax: one column on the phone, two on a wide page. */
function QuarterForm({ calculator }: Readonly<{ calculator: Calculator }>) {
  const copyOf = useCopy();
  const wide = useContentWidth() >= breakpoints.desktop;
  const { quarter } = calculator;
  const column = { gap: space.xl } as const;
  return (
    <View
      style={wide ? { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl } : column}
      testID="advance-tax-form"
    >
      <View style={wide ? { ...column, flex: 1 } : column}>
        <Incomes calculator={calculator} />
        <Section
          testID="advance-tax-contributions"
          title={copyOf('advanceTax.contributions.title')}
        >
          <QuarterMoney calculator={calculator} quarter={quarter} field="contributions" />
        </Section>
        <Section testID="advance-tax-paid" title={copyOf('advanceTax.paid.title')}>
          <QuarterMoney calculator={calculator} quarter={quarter} field="paid" />
        </Section>
      </View>
      {quarter > 1 ? (
        <View style={wide ? { ...column, flex: 1 } : column}>
          <EarlierQuarters calculator={calculator} />
        </View>
      ) : null}
    </View>
  );
}

function ComputeButton({ calculator }: Readonly<{ calculator: Calculator }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const wide = useContentWidth() >= breakpoints.tablet;
  const { check, compute } = calculator;
  return (
    <>
      {check && !check.input ? (
        <Text color={colors.error} accessibilityRole="alert" testID="advance-tax-fix">
          {copyOf('advanceTax.fix')}
        </Text>
      ) : null}
      <View style={wide ? { width: size.frameButton } : { width: '100%' }}>
        <PrimaryButton
          testID="advance-tax-compute"
          label={copyOf('advanceTax.compute')}
          onPress={compute}
        />
      </View>
    </>
  );
}

/** What the person fills in. The quarter without advance tax has nothing to fill in: the page says why. */
export function FormPage({
  calculator,
  onLeave,
}: Readonly<{ calculator: Calculator; onLeave: () => void }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const { layout, quarter, draft, pack, startOver } = calculator;
  const taxed = Boolean(layout.quarters.find((q) => q.quarter === quarter)?.due);
  return (
    <Screen scroll wide footer={taxed ? <ComputeButton calculator={calculator} /> : undefined}>
      <HomeLink onLeave={onLeave} />
      <Text variant="question" accessibilityRole="header" testID="advance-tax-title">
        {copyOf('advanceTax.titleYear', { year: String(pack.year) })}
      </Text>
      <Text>{copyOf('advanceTax.intro')}</Text>
      <Text variant="caption" color={colors.textSecondary} testID="advance-tax-private">
        {copyOf('advanceTax.private')}
      </Text>
      <QuarterChooser calculator={calculator} />
      {taxed ? (
        <QuarterForm key={quarter} calculator={calculator} />
      ) : (
        <Card testID="advance-tax-none-due">
          <Text aria-live="polite">{localText(layout.noAdvance, lang)}</Text>
        </Card>
      )}
      {hasIncome(draft) ? (
        <DangerAction
          compact
          testID="advance-tax-start-over"
          label={copyOf('advanceTax.startOver')}
          onConfirm={startOver}
        />
      ) : null}
    </Screen>
  );
}
