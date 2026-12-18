import { Redirect, useLocalSearchParams } from 'expo-router';
import { BillingScreen } from '../../../features/firm/components/BillingScreen';
import { useOpenRecord } from '../../../features/firm/hooks/useOpenRecord';
import { parseTab } from '../../../features/firm/model/tabAreas';

/** `/firm/billing/<invoices|unbilled|rules>` (AF49); anything else goes to the area's own page. */
export default function FirmBillingTab() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const openRecord = useOpenRecord();
  const parsed = parseTab('billing', tab);
  if (!parsed) return <Redirect href="/firm/billing" />;
  return <BillingScreen tab={parsed} onOpen={(type, id) => openRecord(type, id)} />;
}
