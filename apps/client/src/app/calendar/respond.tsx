import { useLocalSearchParams } from 'expo-router';
import { RespondScreen } from '../../features/calendarLink/RespondScreen';

/** The accept and decline links of a meeting invitation (AF16): `/calendar/respond?token=...`; public, no account. */
export default function CalendarRespondRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <RespondScreen token={typeof token === 'string' && token !== '' ? token : undefined} />;
}
