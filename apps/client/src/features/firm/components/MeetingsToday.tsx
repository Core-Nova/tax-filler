import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { formatTime } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useDirectory } from '../hooks/useDirectory';
import type { MeetingRow } from '../model/today';

/** `09:00–09:30` (the firm's time zone, as every other time on the screens); `09:00` when no end is known. */
export function meetingTimes(meeting: Pick<MeetingRow, 'start' | 'end'>): string {
  const start = formatTime(meeting.start);
  const end = meeting.end ? formatTime(meeting.end) : '';
  return end ? `${start}–${end}` : start;
}

/**
 * Today's meetings of the member (the "Meetings today" block): time range, client and status; a row opens the
 * meeting record. The client is named from the firm's directory, a short id while that list is not there.
 */
export function MeetingsToday({
  meetings,
  onOpen,
}: Readonly<{
  meetings: MeetingRow[];
  onOpen: (id: string) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { clientName } = useDirectory();
  if (meetings.length === 0) {
    return <Text testID="today-meetings-empty">{copyOf('firm.today.noMeetings')}</Text>;
  }
  return (
    <View style={{ gap: space.sm }} testID="today-meetings">
      {meetings.map((meeting) => {
        const time = meetingTimes(meeting);
        const client = meeting.clientId ? clientName(meeting.clientId) : '';
        const label = [time, client, meeting.status].filter(Boolean).join(' · ');
        return (
          <Tap
            key={meeting.id}
            testID={`today-meeting-${meeting.id}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => {
              onOpen(meeting.id);
            }}
            style={{ gap: space.xs }}
          >
            <Text variant="answer">{time}</Text>
            {client ? <Text>{client}</Text> : null}
            <Text variant="caption" color={colors.textSecondary}>
              {meeting.status}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}
