import { useLocalSearchParams } from 'expo-router';
import { EngagementsScreen } from '../../features/firm/components/EngagementsScreen';

/** `/firm/engagements`, or `?tab=services` for the firm's own catalogue. */
export default function FirmEngagements() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <EngagementsScreen tab={tab ?? ''} />;
}
