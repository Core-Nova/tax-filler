import { useRouter } from 'expo-router';
import { DocumentsScreen } from '../../features/firm/components/DocumentsScreen';
import { WebOnlyGate } from '../../features/firm/components/WebOnlyGate';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';

export default function FirmDocuments() {
  const router = useRouter();
  const openRecord = useOpenRecord();
  return (
    <WebOnlyGate screen="documents" path="/firm/documents" back={() => router.back()}>
      <DocumentsScreen onOpen={(type, id) => openRecord(type, id)} />
    </WebOnlyGate>
  );
}
