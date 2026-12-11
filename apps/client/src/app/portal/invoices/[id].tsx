import { useLocalSearchParams } from 'expo-router';
import { InvoiceScreen } from '../../../features/portal/components/InvoicesScreen';

export default function PortalInvoice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <InvoiceScreen id={String(id)} />;
}
