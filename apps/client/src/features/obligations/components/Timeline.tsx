import { useState } from 'react';
import { View } from 'react-native';
import { Mark } from '../../../components/Mark';
import { SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space, stroke } from '../../../theme/tokens';
import type { TimelineEntry, TimelineMonth } from '../model/result';
import { monthName } from '../model/words';
import { type CardContext, DateWords, ObligationCard } from './ObligationCard';

/** Months shown at first: a self-employed person has dates in every month of the year. */
const FIRST_MONTHS = 3;

const entryKey = (e: TimelineEntry) => `${e.obligation.key}-${e.date.ruleKey}-${e.date.due}`;

/** A later date of an obligation that was told in full above: the day and the name are enough. */
function LaterDate({ entry }: Readonly<{ entry: TimelineEntry }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View
      testID={`later-${entry.obligation.key}`}
      style={{
        gap: space.xs,
        paddingVertical: space.sm,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <Text variant="label">{localText(entry.obligation.title, lang)}</Text>
      <DateWords date={entry.date} />
      {entry.date.optional ? (
        <Mark tone="quiet" label={copyOf('obligations.optional.mark')} />
      ) : null}
    </View>
  );
}

function Month({ month, context }: Readonly<{ month: TimelineMonth; context: CardContext }>) {
  const { lang } = useI18n();
  return (
    <View testID={`month-${month.month}`} style={{ gap: space.md }}>
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {monthName(month.month, lang)}
      </Text>
      {month.entries.map((e) =>
        e.first ? (
          <ObligationCard
            key={entryKey(e)}
            obligation={e.obligation}
            date={e.date}
            context={context}
          />
        ) : (
          <LaterDate key={entryKey(e)} entry={e} />
        ),
      )}
    </View>
  );
}

/** The duties that come back, by month; the first months at once, the rest on request. */
export function Timeline({
  months,
  context,
}: Readonly<{ months: TimelineMonth[]; context: CardContext }>) {
  const copyOf = useCopy();
  const [all, setAll] = useState(false);
  const shown = all ? months : months.slice(0, FIRST_MONTHS);
  const hidden = months.length - shown.length;
  return (
    <>
      {shown.map((m) => (
        <Month key={m.month} month={m} context={context} />
      ))}
      {hidden > 0 ? (
        <SecondaryButton
          testID="obligation-more-months"
          label={copyOf('obligations.months.more', { count: String(hidden) })}
          onPress={() => {
            setAll(true);
          }}
        />
      ) : null}
    </>
  );
}
