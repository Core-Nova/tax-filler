import { useLocalSearchParams } from 'expo-router';
import { RecordScreen } from '../../../../features/firm/components/RecordScreen';

export default function FirmRecord() {
  const { type, id } = useLocalSearchParams<{ type: string; id: string }>();
  return <RecordScreen type={String(type)} id={String(id)} />;
}
