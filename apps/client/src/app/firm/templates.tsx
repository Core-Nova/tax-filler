import { type Href, useRouter } from 'expo-router';
import { TemplatesScreen } from '../../features/firm/components/TemplatesScreen';

export default function FirmTemplates() {
  const router = useRouter();
  return (
    <TemplatesScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />
  );
}
