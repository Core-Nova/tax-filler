import { useLocalSearchParams, useRouter } from 'expo-router';
import { VatMonthScreen, parseSection } from '../../../features/firm/vat/components/VatMonthScreen';

/** `/firm/vat/<id>`: one VAT month of a company (TX17); `?section=` keeps the place, so a section can be linked. */
export default function FirmVatMonth() {
  const { id, section } = useLocalSearchParams<{ id: string; section?: string }>();
  const router = useRouter();
  return (
    <VatMonthScreen
      id={id}
      section={parseSection(section)}
      onSection={(next) => {
        router.setParams({ section: next });
      }}
    />
  );
}
