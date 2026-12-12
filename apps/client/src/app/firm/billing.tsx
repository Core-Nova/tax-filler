import { type Href, useRouter } from 'expo-router';
import { BillingScreen } from '../../features/firm/components/BillingScreen';

export default function FirmBilling() {
  const router = useRouter();
  return <BillingScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />;
}
