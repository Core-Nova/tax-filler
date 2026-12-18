import { AmlScreen } from '../../features/firm/components/AmlScreen';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';

export default function FirmAml() {
  const openRecord = useOpenRecord();
  return <AmlScreen onOpen={(type, id) => openRecord(type, id)} />;
}
