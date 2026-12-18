import { NraScreen } from '../../features/firm/components/NraScreen';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';

export default function FirmNra() {
  const openRecord = useOpenRecord();
  return <NraScreen onOpen={(type, id) => openRecord(type, id)} />;
}
