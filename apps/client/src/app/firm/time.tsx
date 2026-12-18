import { TimeScreen } from '../../features/firm/components/TimeScreen';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';

export default function FirmTime() {
  const openRecord = useOpenRecord();
  return <TimeScreen onOpen={(type, id) => openRecord(type, id)} />;
}
