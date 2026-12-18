import { useRouter } from 'expo-router';
import { RegistersScreen } from '../../features/firm/components/RegistersScreen';
import { WebOnlyGate } from '../../features/firm/components/WebOnlyGate';

export default function FirmRegisters() {
  const router = useRouter();
  return (
    <WebOnlyGate screen="registers" path="/firm/registers" back={() => router.back()}>
      <RegistersScreen />
    </WebOnlyGate>
  );
}
