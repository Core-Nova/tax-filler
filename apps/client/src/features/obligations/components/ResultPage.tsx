import type { ObligationQuestion, PersonObligations } from '@taxfiller/api-types';
import { View } from 'react-native';
import { useContentWidth } from '../../../components/contentWidth';
import { Section } from '../../../components/Section';
import { LinkButton, Screen, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { breakpoints, size, space } from '../../../theme/tokens';
import {
  ADVANCE_TAX_OBLIGATION,
  useAdvanceTaxOn,
  useOpenAdvanceTax,
  useRememberAdvanceTax,
} from '../../advanceTax';
import type { PackRef } from '../api/obligationQueries';
import { useObligations } from '../hooks/useObligations';
import type { Profile } from '../hooks/useProfile';
import { arrangeResult } from '../model/result';
import { AnswerList } from './AnswerList';
import type { CardContext } from './ObligationCard';
import { PageStateView } from './PageStateView';
import { AnnualCard, CardSection, HintList, NextCard, UndecidedList } from './ResultParts';
import { Timeline } from './Timeline';

interface ResultPageProps {
  pack: PackRef;
  questions: ObligationQuestion[];
  profile: Profile;
  /** The day the result is for, `YYYY-MM-DD`. */
  asOf: string;
  onLeave: () => void;
}

/** The result laid out: one column on the phone; on a wide page the dates stand left, the return and the hints right. */
function ResultBody({
  result,
  props,
}: Readonly<{ result: PersonObligations; props: ResultPageProps }>) {
  const { pack, questions, profile } = props;
  const copyOf = useCopy();
  const wide = useContentWidth() >= breakpoints.desktop;
  const parts = arrangeResult(result);
  const advanceTax = useAdvanceTaxOn();
  const openAdvanceTax = useOpenAdvanceTax();
  useRememberAdvanceTax(result.obligations.some((o) => o.key === ADVANCE_TAX_OBLIGATION));
  const context: CardContext = {
    currency: result.currency,
    questions,
    onQuestion: profile.openQuestion,
    ...(advanceTax
      ? {
          onAdvanceTax: (quarter?: number) => {
            openAdvanceTax(pack, quarter);
          },
        }
      : {}),
  };
  const annual = <AnnualCard result={result} pack={pack} />;
  const main = (
    <>
      {wide ? null : annual}
      <UndecidedList undecided={result.undecided} context={context} />
      <CardSection part="passed" obligations={parts.passed} context={context} />
      <CardSection part="undated" obligations={parts.undated} context={context} />
      {parts.months.length > 0 ? (
        <Section testID="obligation-timeline" title={copyOf('obligations.months.title')}>
          <Timeline months={parts.months} context={context} />
        </Section>
      ) : null}
      <CardSection part="once" obligations={parts.once} context={context} />
      <CardSection part="optional" obligations={parts.optional} context={context} />
    </>
  );
  return (
    <>
      <NextCard next={parts.next} openCount={profile.open.length} onResume={profile.resume} />
      <View
        testID="obligation-columns"
        style={
          wide
            ? { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl }
            : { gap: space.xl }
        }
      >
        <View style={wide ? { flex: 2, gap: space.xl } : { gap: space.xl }}>{main}</View>
        <View
          style={wide ? { flex: 1, minWidth: size.sidePanel, gap: space.xl } : { gap: space.xl }}
        >
          {wide ? annual : null}
          <HintList hints={result.hints} />
          <AnswerList profile={profile} />
        </View>
      </View>
    </>
  );
}

/** What the answers mean: read fresh from the engine for these answers, on this day. */
export function ResultPage(props: Readonly<ResultPageProps>) {
  const { pack, questions, profile, asOf, onLeave } = props;
  const { state, retry } = useObligations(pack, questions, profile.answers, asOf);
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <Screen
      scroll
      wide
      onBack={() => {
        onLeave();
        return true;
      }}
    >
      <LinkButton
        testID="obligation-home"
        align="flex-start"
        label={`‹ ${copyOf('obligations.home')}`}
        accessibilityLabel={copyOf('obligations.home')}
        onPress={onLeave}
      />
      <Text variant="question" accessibilityRole="header" testID="obligations-title">
        {copyOf('obligations.titleYear', { year: String(pack.year) })}
      </Text>
      {state.status === 'ready' ? (
        <ResultBody result={state.result} props={props} />
      ) : (
        <>
          <PageStateView status={state.status} onRetry={retry} />
          {state.status === 'loading' ? null : <AnswerList profile={profile} />}
        </>
      )}
      <Text variant="caption" color={colors.textSecondary} testID="obligation-not-advice">
        {copyOf('obligations.notAdvice')}
      </Text>
    </Screen>
  );
}
