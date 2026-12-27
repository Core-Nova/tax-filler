import { View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Section } from '../../../components/Section';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { currencyLabel } from '../../../interview/logic';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type Calculator, incomeOf } from '../hooks/useCalculator';
import { type IncomeForm, useIncomeForm } from '../hooks/useIncomeForm';
import { quarterName } from '../model/words';
import { KindPicker } from './KindPicker';
import { MoneyInput } from './MoneyInput';

/** Whether the payer kept tax, and how much when the person knows it. */
function Withheld({ form, currency }: Readonly<{ form: IncomeForm; currency: string }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const question = copyOf('advanceTax.income.withheldQuestion');
  return (
    <Section
      testID="income-withheld"
      title={question}
      intro={copyOf('advanceTax.income.withheldHelp')}
    >
      <View role="group" aria-label={question} style={{ gap: space.md }}>
        <AnswerTile
          testID="income-withheld-no"
          label={copyOf('advanceTax.income.no')}
          selected={form.withheld === false}
          onPress={() => {
            form.setWithheld(false);
          }}
        />
        <AnswerTile
          testID="income-withheld-yes"
          label={copyOf('advanceTax.income.yes')}
          selected={form.withheld === true}
          onPress={() => {
            form.setWithheld(true);
          }}
        />
      </View>
      {form.errors.withheld ? (
        <Text color={colors.error} accessibilityRole="alert" testID="income-withheld-missing">
          {copyOf('advanceTax.income.withheldMissing')}
        </Text>
      ) : null}
      {form.withheld ? (
        <MoneyInput
          testID="income-withheld-amount"
          label={copyOf('advanceTax.income.withheldAmount', { currency })}
          hint={copyOf('advanceTax.income.withheldAmountHint')}
          error={form.errors.withheldAmount}
          value={form.withheldAmount}
          onChange={form.setWithheldAmount}
        />
      ) : null}
    </Section>
  );
}

/** One income of a quarter: its kind, the amount received and whether the payer kept tax. */
export function IncomePage({
  calculator,
  quarter,
  id,
}: Readonly<{ calculator: Calculator; quarter: number; id: string | null }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const { draft, layout, pack, backToForm, saveIncome, removeIncome } = calculator;
  const form = useIncomeForm(incomeOf(draft, quarter, id));
  const currency = currencyLabel(layout.currency);
  return (
    <Screen
      scroll
      onBack={() => {
        backToForm();
        return true;
      }}
      footer={
        <PrimaryButton
          testID="income-save"
          label={copyOf('advanceTax.income.save')}
          onPress={() => {
            const income = form.submit();
            if (income) saveIncome(quarter, income);
          }}
        />
      }
    >
      <LinkButton
        testID="income-back"
        align="flex-start"
        label={`‹ ${copyOf('common.back')}`}
        accessibilityLabel={copyOf('common.back')}
        onPress={backToForm}
      />
      <Text variant="question" accessibilityRole="header" testID="income-title">
        {copyOf(id ? 'advanceTax.income.edit' : 'advanceTax.income.add')}
      </Text>
      <Text color={colors.textSecondary}>{quarterName(quarter, pack.year, copyOf)}</Text>
      <Section testID="income-kinds" title={copyOf('advanceTax.income.kind')}>
        <KindPicker
          kinds={layout.kinds}
          country={pack.country}
          chosen={form.kind}
          missing={form.errors.kind}
          onChoose={form.setKind}
        />
      </Section>
      <MoneyInput
        testID="income-amount"
        label={copyOf('advanceTax.income.amount', { currency })}
        hint={copyOf('advanceTax.income.amountHint')}
        error={form.errors.amount}
        value={form.amount}
        onChange={form.setAmount}
      />
      <Withheld form={form} currency={currency} />
      {id ? (
        <DangerAction
          compact
          testID="income-remove"
          label={copyOf('advanceTax.income.remove')}
          message={copyOf('advanceTax.income.removeAsk')}
          onConfirm={() => {
            removeIncome(quarter, id);
          }}
        />
      ) : null}
    </Screen>
  );
}
