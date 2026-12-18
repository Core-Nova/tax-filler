import { TemplatesScreen } from '../../features/firm/components/TemplatesScreen';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';

export default function FirmTemplates() {
  const openRecord = useOpenRecord();
  return <TemplatesScreen onOpen={(type, id) => openRecord(type, id)} />;
}
