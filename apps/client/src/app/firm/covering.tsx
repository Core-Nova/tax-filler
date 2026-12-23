import { useLocalSearchParams } from 'expo-router';
import { CoveringScreen } from '../../features/firm/components/CoveringScreen';
import { coveredParam } from '../../features/firm/model/covering';

/** `/firm/covering?for=<account id>`: the work routed to the member while covering for that colleague (AF05). */
export default function FirmCovering() {
  const params = useLocalSearchParams<{ for?: string }>();
  return <CoveringScreen accountId={coveredParam(params.for)} />;
}
