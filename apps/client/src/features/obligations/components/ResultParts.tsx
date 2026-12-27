import type { PersonObligation, PersonObligations } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { Card, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PackRef } from '../api/obligationQueries';
import { useStartReturn } from '../hooks/useStartReturn';
import { type TimelineEntry, canStartReturn, requiredReturn } from '../model/result';
import { type CardContext, DateWords, ObligationCard } from './ObligationCard';

/** A titled part of the result with one line about it; the title is a second-level heading. */
export function Section({
  title,
  intro,
  children,
  testID,
}: Readonly<{ title: string; intro?: string; children: React.ReactNode; testID: string }>) {
  const colors = useColors();
  return (
    <View testID={testID} style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {title}
        </Text>
        {intro ? <Text color={colors.textSecondary}>{intro}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** The first line of the result: what comes next and when, and whether the list is complete. */
export function NextCard({
  next,
  openCount,
  onResume,
}: Readonly<{ next: TimelineEntry | null; openCount: number; onResume: () => void }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const without = openCount > 0 ? 'obligations.next.open' : 'obligations.next.none';
  return (
    <Card testID="obligation-next">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {copyOf('obligations.next.title')}
      </Text>
      {next ? (
        <>
          <Text
            variant="title"
            accessibilityRole="header"
            aria-level={3}
            testID="obligation-next-title"
          >
            {localText(next.obligation.title, lang)}
          </Text>
          <DateWords date={next.date} />
        </>
      ) : (
        <Text testID="obligation-next-none">{copyOf(without)}</Text>
      )}
      {openCount > 0 ? (
        <Text variant="label" color={colors.warning} testID="obligation-incomplete">
          {copyOf('obligations.next.incomplete', { count: String(openCount) })}
        </Text>
      ) : null}
      {openCount > 0 ? (
        <SecondaryButton
          testID="obligation-resume"
          label={copyOf('obligations.next.resume')}
          onPress={onResume}
        />
      ) : null}
    </Card>
  );
}

function StartReturn({ pack }: Readonly<{ pack: PackRef }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const { start, starting, failed } = useStartReturn(pack);
  return (
    <>
      <PrimaryButton
        testID="obligation-start-return"
        label={copyOf('obligations.annual.start', { year: String(pack.year) })}
        loading={starting}
        onPress={start}
      />
      {failed ? (
        <Text
          variant="caption"
          color={colors.error}
          accessibilityRole="alert"
          testID="obligation-start-failed"
        >
          {copyOf('obligations.annual.startFailed')}
        </Text>
      ) : null}
    </>
  );
}

/** The yearly return in the engine's own words, and the way to start it when this app can prepare that kind. */
export function AnnualCard({
  result,
  pack,
}: Readonly<{ result: PersonObligations; pack: PackRef }>) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  const required = requiredReturn(result);
  return (
    <Card testID={`obligation-annual-${result.annualReturn.status}`}>
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {copyOf('obligations.annual.title')}
      </Text>
      <Text testID="obligation-annual-text">{localText(result.annualReturn.text, lang)}</Text>
      {canStartReturn(required) ? <StartReturn pack={pack} /> : null}
      {required && !canStartReturn(required) ? (
        <Text variant="label" testID="obligation-annual-unsupported">
          {copyOf('obligations.annual.unsupported')}
        </Text>
      ) : null}
    </Card>
  );
}

/** Undecided entries shown at first: after a few answers there are dozens, and the dates stand below them. */
const FIRST_UNDECIDED = 5;

/** What the answers do not settle: the obligation and the questions that would, each one press away. */
export function UndecidedList({
  undecided,
  context,
}: Readonly<{ undecided: PersonObligations['undecided']; context: CardContext }>) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  const [all, setAll] = useState(false);
  if (undecided.length === 0) return null;
  const shown = all ? undecided : undecided.slice(0, FIRST_UNDECIDED);
  return (
    <Section
      testID="obligation-undecided"
      title={copyOf('obligations.undecided.title')}
      intro={copyOf('obligations.undecided.intro')}
    >
      {shown.map((u) => (
        <Card key={u.key} testID={`undecided-${u.key}`}>
          <Text variant="answer" accessibilityRole="header" aria-level={3}>
            {localText(u.title, lang)}
          </Text>
          {context.questions
            .filter((q) => u.missing.includes(q.key))
            .map((q) => (
              <LinkButton
                key={q.key}
                testID={`undecided-${u.key}-${q.key}`}
                align="flex-start"
                label={copyOf('obligations.undecided.answer', {
                  question: localText(q.text, lang),
                })}
                onPress={() => {
                  context.onQuestion(q.key);
                }}
              />
            ))}
        </Card>
      ))}
      {shown.length < undecided.length ? (
        <SecondaryButton
          testID="obligation-more-undecided"
          label={copyOf('obligations.undecided.more', { count: String(undecided.length) })}
          onPress={() => {
            setAll(true);
          }}
        />
      ) : null}
    </Section>
  );
}

/** A part made of whole obligation cards (`once`, `passed`, `undated`, `optional`); nothing when it is empty. */
export function CardSection({
  part,
  obligations,
  context,
}: Readonly<{
  part: 'once' | 'passed' | 'undated' | 'optional';
  obligations: PersonObligation[];
  context: CardContext;
}>) {
  const copyOf = useCopy();
  if (obligations.length === 0) return null;
  return (
    <Section
      testID={`obligation-part-${part}`}
      title={copyOf(`obligations.${part}.title`)}
      intro={copyOf(`obligations.${part}.intro`)}
    >
      {obligations.map((o) => (
        <ObligationCard key={o.key} obligation={o} context={context} />
      ))}
    </Section>
  );
}

export function HintList({ hints }: Readonly<{ hints: PersonObligations['hints'] }>) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  if (hints.length === 0) return null;
  return (
    <Section testID="obligation-hints" title={copyOf('obligations.hints.title')}>
      {hints.map((h) => (
        <Text key={h.key} testID={`hint-${h.key}`}>
          {localText(h.text, lang)}
        </Text>
      ))}
    </Section>
  );
}
