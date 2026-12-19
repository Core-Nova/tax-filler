import { View } from 'react-native';
import { Card, Tap, Text } from '../../../components/ui';
import type { Language } from '../../../i18n/messages';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import type { useDirectory } from '../hooks/useDirectory';
import { type CalendarItem, daysWithItems, itemsOfDay } from '../model/calendar';
import { formatDate, formatTime, weekdayName } from '../../../i18n/dates';

export interface ListProps {
  items: CalendarItem[];
  days: string[];
  today: string;
  lang: Language;
  directory: ReturnType<typeof useDirectory>;
  onOpen: (meetingId: string) => void;
}

/** One line of text for an item, in the person's language; no title of a deadline is invented when the service sent none. */
function lineOf(
  item: CalendarItem,
  copyOf: ReturnType<typeof useCopy>,
  directory: ListProps['directory'],
): string {
  if (item.layer === 'absences') {
    const who = item.memberId ? directory.memberName(item.memberId) : '';
    return [copyOf('firm.cal.item.absence'), who].filter(Boolean).join(': ');
  }
  if (item.layer === 'deadlines') {
    return [copyOf('firm.cal.item.deadline'), item.title ?? item.ruleKey]
      .filter(Boolean)
      .join(': ');
  }
  const time = item.start && item.end ? `${formatTime(item.start)}-${formatTime(item.end)}` : '';
  const parts = [time, item.title ?? copyOf('firm.cal.item.untitled')];
  if (item.hasVideo) parts.push(copyOf('firm.cal.item.video'));
  if (item.status === 'cancelled') parts.push(copyOf('firm.cal.item.cancelled'));
  else if (item.response && item.response !== 'accepted') {
    parts.push(copyOf(`firm.cal.response.${item.response}`));
  }
  return parts.filter(Boolean).join(' · ');
}

const LAYER_TONE = { meetings: 'brand', deadlines: 'warning', absences: 'textSecondary' } as const;

function ItemButton({ item, props }: { item: CalendarItem; props: ListProps }) {
  const copyOf = useCopy();
  const colors = useColors();
  const label = lineOf(item, copyOf, props.directory);
  const tone = colors[LAYER_TONE[item.layer] as keyof typeof colors] as string;
  const text = (
    <Text color={item.status === 'cancelled' ? colors.textSecondary : colors.text}>{label}</Text>
  );
  const frame = {
    borderLeftWidth: 4,
    borderLeftColor: tone,
    paddingLeft: space.sm,
    paddingVertical: space.xs,
  };
  if (item.layer !== 'meetings') {
    return (
      <View style={frame} testID={`cal-item-${item.layer}-${item.id}`}>
        {text}
      </View>
    );
  }
  return (
    <Tap
      testID={`cal-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => props.onOpen(item.id)}
      style={frame}
    >
      {text}
    </Tap>
  );
}

function DayHeading({ day, lang, today }: { day: string; lang: Language; today: string }) {
  const colors = useColors();
  return (
    <Text
      variant="label"
      accessibilityRole="header"
      aria-level={2}
      color={day === today ? colors.brand : colors.textSecondary}
    >
      {`${weekdayName(day, lang)}, ${formatDate(day, lang)}`}
    </Text>
  );
}

/** Seven day cells side by side (wrapping on a narrow screen); every item is a line, a meeting opens on tap or Enter. */
export function WeekGrid(props: ListProps) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} testID="cal-week">
      {props.days.map((day) => {
        const items = itemsOfDay(props.items, day);
        return (
          <View
            key={day}
            style={{ flexGrow: 1, flexBasis: 150, minWidth: 150 }}
            testID={`cal-day-${day}`}
          >
            <Card>
              <View style={{ gap: space.sm }}>
                <DayHeading day={day} lang={props.lang} today={props.today} />
                {items.length === 0 ? (
                  <Text color={colors.textSecondary}>{copyOf('firm.cal.emptyDay')}</Text>
                ) : (
                  items.map((item) => (
                    <ItemButton key={`${item.layer}-${item.id}-${day}`} item={item} props={props} />
                  ))
                )}
              </View>
            </Card>
          </View>
        );
      })}
    </View>
  );
}

/** Only the days that have something, one under the other. */
export function AgendaList(props: ListProps) {
  const copyOf = useCopy();
  const entries = daysWithItems(props.items, props.days);
  if (entries.length === 0) return <Text testID="cal-empty">{copyOf('firm.cal.emptyWeek')}</Text>;
  return (
    <View style={{ gap: space.md }} testID="cal-agenda">
      {entries.map(({ day, items }) => (
        <Card key={day}>
          <View style={{ gap: space.sm }} testID={`cal-agenda-day-${day}`}>
            <DayHeading day={day} lang={props.lang} today={props.today} />
            {items.map((item) => (
              <ItemButton key={`${item.layer}-${item.id}`} item={item} props={props} />
            ))}
          </View>
        </Card>
      ))}
    </View>
  );
}
