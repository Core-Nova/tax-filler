import { useLocalSearchParams } from 'expo-router';
import { JoinByIdScreen } from '../../../../features/publicPage';

/** The link of the sign-in-and-join mail: finds the firm's address and moves on to its join screen (AF56). */
export default function FirmJoinById() {
  const { firmId } = useLocalSearchParams<{ firmId: string }>();
  return <JoinByIdScreen firmId={firmId} />;
}
