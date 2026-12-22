import { useLocalSearchParams } from 'expo-router';
import { JoinScreen } from '../../../features/publicPage';

/** Join a firm from its page, signed in (AF56). */
export default function FirmJoin() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <JoinScreen slug={slug} />;
}
