import type { AdvanceTaxInput, AdvanceTaxResult } from '@taxfiller/api-types';
import { View } from 'react-native';
import { useContentWidth } from '../../../components/contentWidth';
import { PageState } from '../../../components/PageState';
import { LinkButton, Screen, SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { breakpoints, space } from '../../../theme/tokens';
import type { Calculator } from '../hooks/useCalculator';
import { useResult } from '../hooks/useResult';
import { Findings, Notes } from './Findings';
import { FormCells } from './FormCells';
import { HowTo } from './HowTo';
import { OwedCard } from './OwedCard';
import { Steps } from './Steps';
import { YearSums } from './YearSums';

/** The result in the order it is needed; on a wide page the calculation stands left, the form and the filing right. */
function ResultBody({
  result,
  calculator,
}: Readonly<{ result: AdvanceTaxResult; calculator: Calculator }>) {
  const copyOf = useCopy();
  const wide = useContentWidth() >= breakpoints.desktop;
  const quarter = result.quarters.find((q) => q.quarter === calculator.quarter);
  if (!quarter) return null;
  const column = { gap: space.xl } as const;
  const half = wide ? { ...column, flex: 1 } : column;
  return (
    <View style={column}>
      <OwedCard quarter={quarter} calculator={calculator} />
      <Findings result={result} />
      <View
        testID="advance-tax-columns"
        style={wide ? { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl } : column}
      >
        <View style={half}>
          <Steps quarter={quarter} currency={result.currency} />
          <YearSums sums={quarter.yearToDate} currency={result.currency} />
        </View>
        <View style={half}>
          <FormCells cells={quarter.cells} result={result} />
          {quarter.status === 'OWED' ? <HowTo form={result.form} /> : null}
          <Notes
            testID="advance-tax-verify"
            title={copyOf('advanceTax.verify.title')}
            intro={copyOf('advanceTax.verify.intro')}
            notes={result.verify}
          />
          <Notes
            testID="advance-tax-not-checked"
            title={copyOf('advanceTax.notChecked.title')}
            notes={result.notChecked}
          />
        </View>
      </View>
    </View>
  );
}

/** What the amounts mean: computed fresh by the engine for what was typed. */
export function ResultPage({
  calculator,
  input,
}: Readonly<{ calculator: Calculator; input: AdvanceTaxInput }>) {
  const { pack, backToForm } = calculator;
  const { state, retry } = useResult(pack, input);
  const colors = useColors();
  const copyOf = useCopy();
  const edit = copyOf('advanceTax.result.edit');
  const texts = {
    unavailable: copyOf('advanceTax.unavailable'),
    offline: copyOf('advanceTax.offline'),
    failed: copyOf('advanceTax.computeFailed'),
  };
  return (
    <Screen
      scroll
      wide
      onBack={() => {
        backToForm();
        return true;
      }}
    >
      <LinkButton
        testID="advance-tax-back"
        align="flex-start"
        label={`‹ ${edit}`}
        accessibilityLabel={edit}
        onPress={backToForm}
      />
      <Text variant="question" accessibilityRole="header" testID="advance-tax-title">
        {copyOf('advanceTax.titleYear', { year: String(pack.year) })}
      </Text>
      {state.status === 'ready' ? (
        <ResultBody result={state.result} calculator={calculator} />
      ) : (
        <PageState name="advance-tax" status={state.status} texts={texts} onRetry={retry} />
      )}
      <Text variant="caption" color={colors.textSecondary} testID="advance-tax-not-advice">
        {`${copyOf('advanceTax.notAdvice')} ${copyOf('advanceTax.private')}`}
      </Text>
      <SecondaryButton
        testID="advance-tax-other-quarter"
        label={copyOf('advanceTax.quarter.change')}
        onPress={backToForm}
      />
    </Screen>
  );
}
