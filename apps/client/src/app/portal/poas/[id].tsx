import { useLocalSearchParams } from 'expo-router';
import { PoaScreen } from '../../../features/journey';

/** One power of attorney to read and sign (AF59, flag `portal.journey`); the signing notice links here. */
export default function PortalPoa() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PoaScreen id={id} />;
}
