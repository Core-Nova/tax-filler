import type { ObligationDate, ObligationQuestion, PersonObligation } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { comingDates, passedDates } from '../model/result';
import {
  actionWords,
  dueWords,
  movedWords,
  penaltyWords,
  periodWords,
  supportWords,
} from '../model/words';
import { Amounts, CheckMark, Mark } from './Hints';

export interface CardContext {
  currency: string;
  questions: ObligationQuestion[];
  onQuestion: (key: string) => void;
}

/** A date with its weekday, the period it is for, and the day in the law when it was moved. */
export function DateWords({ date }: Readonly<{ date: ObligationDate }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const moved = movedWords(date, lang, copyOf);
  const words = [dueWords(date, lang, copyOf), periodWords(date, lang, copyOf)];
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label" color={colors.brand} testID="obligation-due">
        {words.filter((w) => w).join(', ')}
      </Text>
      {moved ? (
        <Text variant="caption" color={colors.textSecondary} testID="obligation-moved">
          {moved}
        </Text>
      ) : null}
    </View>
  );
}

/** A small heading and its lines; nothing when there is nothing to say. */
function Part({
  title,
  lines,
  testID,
}: Readonly<{ title: string; lines: string[]; testID: string }>) {
  const colors = useColors();
  if (lines.length === 0) return null;
  return (
    <View style={{ gap: space.xs }} testID={testID}>
      <Text variant="caption" color={colors.textSecondary}>
        {title}
      </Text>
      {lines.map((line) => (
        <Text key={line} variant="label">
          {line}
        </Text>
      ))}
    </View>
  );
}

function Marks({ obligation }: Readonly<{ obligation: PersonObligation }>) {
  const copyOf = useCopy();
  const unchecked = obligation.verify || Boolean(obligation.penalty?.verify);
  if (!unchecked && !obligation.optional) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {obligation.optional ? (
        <Mark tone="quiet" label={copyOf('obligations.optional.mark')} />
      ) : null}
      {unchecked ? <CheckMark testID={`check-${obligation.key}`} /> : null}
    </View>
  );
}

/** The date question the dates wait for: named, and one press away. */
function MissingDate({
  obligation,
  context,
}: Readonly<{ obligation: PersonObligation; context: CardContext }>) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  const question = context.questions.find((q) => q.key === obligation.needsDate);
  if (!question) return null;
  return (
    <LinkButton
      testID={`needs-date-${obligation.key}`}
      align="flex-start"
      label={copyOf('obligations.undecided.answer', { question: localText(question.text, lang) })}
      onPress={() => {
        context.onQuestion(question.key);
      }}
    />
  );
}

/** The small print: what the app does for it, the pack's note and, in Bulgarian, the article of the law. */
function SmallPrint({ obligation }: Readonly<{ obligation: PersonObligation }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.xs }}>
      <Text
        variant="caption"
        color={colors.textSecondary}
        testID={`obligation-support-${obligation.key}`}
      >
        {supportWords(obligation, lang, copyOf)}
      </Text>
      {/* the reference is written in Bulgarian only, as the law is */}
      {lang === 'bg' ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('obligations.basis', { ref: obligation.legalRef })}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * One obligation in full: the date, what to do and where, why, what to prepare and what missing it costs. [date] is the
 * date this card stands for; left out, the card shows every date that is still ahead.
 */
export function ObligationCard({
  obligation,
  date,
  context,
}: Readonly<{ obligation: PersonObligation; date?: ObligationDate; context: CardContext }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const words = { currency: context.currency, lang, copyOf };
  const dates = date ? [date] : comingDates(obligation);
  const passed = date ? [] : passedDates(obligation);
  const note = localText(obligation.note, lang);
  return (
    <Card testID={`obligation-${obligation.key}`}>
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {localText(obligation.title, lang)}
      </Text>
      {dates.map((d) => (
        <DateWords key={`${d.ruleKey}-${d.due}`} date={d} />
      ))}
      {passed.length > 0 ? (
        <Text variant="label" color={colors.textSecondary} testID="obligation-passed-dates">
          {copyOf('obligations.passed.dates', {
            dates: passed.map((d) => formatDate(d.effectiveDue, lang)).join(', '),
          })}
        </Text>
      ) : null}
      <MissingDate obligation={obligation} context={context} />
      <Text variant="caption" color={colors.textSecondary}>
        {actionWords(obligation, copyOf)}
      </Text>
      <Marks obligation={obligation} />
      <Part
        title={copyOf('obligations.why')}
        lines={obligation.reasons.map((r) => localText(r.text, lang))}
        testID={`why-${obligation.key}`}
      />
      {note ? <Text variant="label">{note}</Text> : null}
      <Amounts amounts={obligation.amounts} testID={`obligation-amounts-${obligation.key}`} />
      <Part
        title={copyOf('obligations.prepare')}
        lines={obligation.documents.map((d) => localText(d.title, lang))}
        testID={`prepare-${obligation.key}`}
      />
      <Part
        title={copyOf('obligations.penalty')}
        lines={obligation.penalty ? penaltyWords(obligation.penalty, words) : []}
        testID={`penalty-${obligation.key}`}
      />
      <SmallPrint obligation={obligation} />
    </Card>
  );
}
