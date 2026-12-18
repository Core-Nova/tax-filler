import { BillingScreen } from '../../features/firm/components/BillingScreen';
import { useOpenRecord } from '../../features/firm/hooks/useOpenRecord';

export default function FirmBilling() {
  const openRecord = useOpenRecord();
  return <BillingScreen onOpen={(type, id) => openRecord(type, id)} />;
}
