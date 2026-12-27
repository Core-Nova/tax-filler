import { useLocalSearchParams, useRouter } from 'expo-router';
import { CorporateYearScreen } from '../../../features/firm/corporate/components/CorporateYearScreen';
import { parseSection } from '../../../features/firm/corporate/model/year';

/** `/firm/corporate/<id>`: one company tax year (TX19); `?section=` keeps the place, so a section can be linked. */
export default function FirmCorporateYear() {
  const { id, section } = useLocalSearchParams<{ id: string; section?: string }>();
  const router = useRouter();
  return (
    <CorporateYearScreen
      id={id}
      section={parseSection(section)}
      onSection={(next) => {
        router.setParams({ section: next });
      }}
    />
  );
}
