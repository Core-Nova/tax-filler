import { IntakeScreen } from '../../features/firm/components/IntakeScreen';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';

export default function FirmIntake() {
  const openRecord = useOpenRecord();
  return <IntakeScreen onOpen={(type, id) => openRecord(type, id)} />;
}
