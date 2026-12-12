import { type Href, useRouter } from 'expo-router';
import { DocumentsScreen } from '../../features/firm/components/DocumentsScreen';

export default function FirmDocuments() {
  const router = useRouter();
  return (
    <DocumentsScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />
  );
}
