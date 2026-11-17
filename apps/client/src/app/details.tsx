import { useLocalSearchParams } from 'expo-router';
import { DetailsScreen } from '../features/finish/components/Screens';

/** M12 Your details. `?focus=<field>` puts the cursor in the field a fix-it card named. */
export default function DetailsRoute() {
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  return <DetailsScreen focus={focus} />;
}
