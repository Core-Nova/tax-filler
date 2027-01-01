import { useLocalSearchParams, useRouter } from 'expo-router';
import { VatFirmScreen } from '../../../features/firm/vat/components/VatFirmScreen';
import { isMonth, monthToFile } from '../../../features/firm/accounting/model/months';
import { sofiaDay } from '../../../i18n/dates';

/** `/firm/vat`: the VAT month due next across the clients (TX17); `?month=2026-11` names another. */
export default function FirmVat() {
  const { month } = useLocalSearchParams<{ month?: string }>();
  const router = useRouter();
  return (
    <VatFirmScreen
      month={isMonth(month) ? month : monthToFile(sofiaDay(new Date()))}
      onMonth={(next) => {
        router.setParams({ month: next });
      }}
    />
  );
}
