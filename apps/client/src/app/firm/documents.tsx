import { useLocalSearchParams, useRouter } from 'expo-router';
import { DocumentsScreen } from '../../features/firm/components/DocumentsScreen';
import { WebOnlyGate } from '../../features/firm/components/WebOnlyGate';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';
import { idParam } from '../../features/firm/model/inbox';

/** `/firm/documents?client=<id>&entity=<id>`: all files, opened on one client (and company) when the address names one. */
export default function FirmDocuments() {
  const router = useRouter();
  const openRecord = useOpenRecord();
  const params = useLocalSearchParams<{ client?: string; entity?: string }>();
  return (
    <WebOnlyGate screen="documents" path="/firm/documents" back={() => router.back()}>
      <DocumentsScreen
        onOpen={(type, id) => openRecord(type, id)}
        initial={{
          clientId: idParam(params.client) ?? '',
          entityId: idParam(params.entity) ?? '',
        }}
      />
    </WebOnlyGate>
  );
}
