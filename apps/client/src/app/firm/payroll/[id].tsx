import { useLocalSearchParams, useRouter } from 'expo-router';
import { PayrollRunScreen } from '../../../features/firm/payroll/components/PayrollRunScreen';
import { parseSection } from '../../../features/firm/payroll/model/sections';

/** `/firm/payroll/<id>`: one payroll month of an employer (TX18); `?section=` keeps the place, so a section can be linked. */
export default function FirmPayrollMonth() {
  const { id, section } = useLocalSearchParams<{ id: string; section?: string }>();
  const router = useRouter();
  return (
    <PayrollRunScreen
      id={id}
      section={parseSection(section)}
      onSection={(next) => {
        router.setParams({ section: next });
      }}
    />
  );
}
