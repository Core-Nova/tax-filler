import { useLocalSearchParams } from 'expo-router';
import { PreparedScreen } from '../features/finish/components/Screens';

/** M15 Return prepared. `case` and `preparation` are ids of the return and its preparation. */
export default function PreparedRoute() {
  const params = useLocalSearchParams<{ case?: string; preparation?: string }>();
  return <PreparedScreen caseId={params.case} preparationId={params.preparation} />;
}
