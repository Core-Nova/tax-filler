import type { FirmScreen, RecordType } from '@taxfiller/api-types';
import { FlatList, View } from 'react-native';
import { Card, Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { formatDate, weekdayName } from '../../../i18n/dates';
import { type AgendaDay, type AgendaItem, agenda, capacityOf } from '../model/planner';
import { PLANNER_TYPES } from '../model/rows';
import { useDirectory } from '../hooks/useDirectory';
import { ChipButton, PartialNote } from './FirmParts';
import { meetingTimes } from './MeetingsToday';

interface CalendarProps {
  screen: FirmScreen;
  memberId: string;
  week: string;
  isCurrent: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onRetry: () => void;
  onOpen: (type: RecordType, id: string) => void;
}

function ItemLine({
  item,
  onOpen,
  clientName,
}: {
  item: AgendaItem;
  onOpen: (type: RecordType, id: string) => void;
  clientName: (id: string) => string;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const type = PLANNER_TYPES[item.kind];
  const time = item.startsAt
    ? meetingTimes({ start: item.startsAt, ...(item.endsAt ? { end: item.endsAt } : {}) })
    : '';
  // a meeting names its client; the planner's other items do not show one (their record does)
  const client = item.kind === 'meeting' && item.clientId ? clientName(item.clientId) : '';
  const label = [time, copyOf(`firm.calendar.kind.${item.kind}`), client, item.state]
    .filter(Boolean)
    .join(' · ');
  const text = (
    <Text color={type ? colors.text : colors.textSecondary} testID={`agenda-${item.refId}`}>
      {label}
    </Text>
  );
  if (!type) return text;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onOpen(type, item.refId)}
    >
      {text}
    </Tap>
  );
}

function DayCard({
  day,
  onOpen,
  clientName,
}: {
  day: AgendaDay;
  onOpen: CalendarProps['onOpen'];
  clientName: (id: string) => string;
}) {
  const { lang } = useI18n();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={`agenda-day-${day.date}`}>
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {`${weekdayName(day.date, lang)}, ${formatDate(day.date, lang)}`}
        </Text>
        {day.items.map((item) => (
          <ItemLine
            key={`${item.kind}-${item.refId}`}
            item={item}
            onOpen={onOpen}
            clientName={clientName}
          />
        ))}
      </View>
    </Card>
  );
}

/** The calendar as an agenda by day for one week, with week switches and my planned hours. */
export function CalendarView(props: CalendarProps) {
  const { screen, memberId, week, isCurrent, onPrev, onNext, onToday, onRetry, onOpen } = props;
  const copyOf = useCopy();
  const colors = useColors();
  const { clientName } = useDirectory();
  const days = agenda(screen);
  const capacity = capacityOf(screen, memberId);
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
        <ChipButton
          testID="week-prev"
          label={`‹ ${copyOf('firm.calendar.prev')}`}
          onPress={onPrev}
        />
        <ChipButton
          testID="week-next"
          label={`${copyOf('firm.calendar.next')} ›`}
          onPress={onNext}
        />
        {isCurrent ? null : (
          <ChipButton
            testID="week-today"
            label={copyOf('firm.calendar.thisWeek')}
            onPress={onToday}
          />
        )}
      </View>
      <Text variant="label" color={colors.textSecondary} testID="week-label">
        {copyOf('firm.calendar.week', { week })}
      </Text>
      {capacity ? (
        <Text testID="calendar-capacity">
          {copyOf('firm.calendar.capacity', {
            planned: capacity.plannedHours,
            capacity: capacity.capacityHours,
          })}
        </Text>
      ) : null}
      {screen.partial?.length ? (
        <PartialNote name="planner" onRetry={onRetry} />
      ) : (
        <FlatList
          testID="agenda"
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
          data={days}
          keyExtractor={(day) => day.date}
          ListEmptyComponent={<Text testID="agenda-empty">{copyOf('firm.calendar.empty')}</Text>}
          renderItem={({ item }) => <DayCard day={item} onOpen={onOpen} clientName={clientName} />}
        />
      )}
    </>
  );
}
