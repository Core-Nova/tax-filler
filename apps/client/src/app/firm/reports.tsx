import { useRouter } from 'expo-router';
import { ReportsScreen } from '../../features/firm/components/ReportsScreen';
import { WebOnlyGate } from '../../features/firm/components/WebOnlyGate';

export default function FirmReports() {
  const router = useRouter();
  return (
    <WebOnlyGate screen="reports" path="/firm/reports" back={() => router.back()}>
      <ReportsScreen />
    </WebOnlyGate>
  );
}
