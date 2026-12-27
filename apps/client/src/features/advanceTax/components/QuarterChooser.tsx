import { View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import { useContentWidth } from '../../../components/contentWidth';
import { Section } from '../../../components/Section';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, size, space } from '../../../theme/tokens';
import type { Calculator } from '../hooks/useCalculator';
import { lastDayOf } from '../model/draft';
import { dueWords, movedWords } from '../model/words';

/** Until when the chosen quarter is declared and paid; nothing for the quarter without advance tax. */
function QuarterDate({ calculator }: Readonly<{ calculator: Calculator }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const due = calculator.layout.quarters.find((q) => q.quarter === calculator.quarter)?.due;
  if (!due) return null;
  const moved = movedWords(due, lang, copyOf);
  const passed = (lastDayOf(due) ?? '') < calculator.today;
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label" color={colors.brand} testID="advance-tax-due" aria-live="polite">
        {copyOf('advanceTax.fileBy', { until: dueWords(due, lang, copyOf) })}
      </Text>
      {moved ? (
        <Text variant="caption" color={colors.textSecondary}>
          {moved}
        </Text>
      ) : null}
      {passed ? (
        <Text variant="caption" color={colors.warning} testID="advance-tax-passed">
          {copyOf('advanceTax.passed')}
        </Text>
      ) : null}
    </View>
  );
}

/** The four quarters, the one whose date comes next chosen already. */
export function QuarterChooser({ calculator }: Readonly<{ calculator: Calculator }>) {
  const copyOf = useCopy();
  const wide = useContentWidth() >= breakpoints.tablet;
  return (
    <Section testID="advance-tax-quarters" title={copyOf('advanceTax.quarter.label')}>
      <View
        role="group"
        aria-label={copyOf('advanceTax.quarter.label')}
        style={
          wide
            ? { flexDirection: 'row', flexWrap: 'wrap', gap: space.md }
            : { flexDirection: 'column', gap: space.md }
        }
      >
        {calculator.layout.quarters.map(({ quarter }) => (
          <View
            key={quarter}
            style={wide ? { flexGrow: 1, flexBasis: size.stageList } : { width: '100%' }}
          >
            <AnswerTile
              testID={`advance-tax-quarter-${String(quarter)}`}
              label={copyOf(`advanceTax.q${String(quarter)}.tile`)}
              selected={quarter === calculator.quarter}
              onPress={() => {
                calculator.chooseQuarter(quarter);
              }}
            />
          </View>
        ))}
      </View>
      <QuarterDate calculator={calculator} />
    </Section>
  );
}
