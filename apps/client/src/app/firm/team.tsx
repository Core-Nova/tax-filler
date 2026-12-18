import { TeamScreen } from '../../features/firm/components/TeamScreen';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';

export default function FirmTeam() {
  const openRecord = useOpenRecord();
  return <TeamScreen onOpen={(type, id) => openRecord(type, id)} />;
}
