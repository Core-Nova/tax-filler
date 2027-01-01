import { useLocalSearchParams, useRouter } from 'expo-router';
import { isMonth, monthToFile } from '../../../features/firm/accounting/model/months';
import { PayrollFirmScreen } from '../../../features/firm/payroll/components/PayrollFirmScreen';
import { sofiaDay } from '../../../i18n/dates';

/** `/firm/payroll`: the payroll month due next across the client employers (TX18); `?month=2026-11` names another. */
export default function FirmPayroll() {
  const { month } = useLocalSearchParams<{ month?: string }>();
  const router = useRouter();
  return (
    <PayrollFirmScreen
      month={isMonth(month) ? month : monthToFile(sofiaDay(new Date()))}
      onMonth={(next) => {
        router.setParams({ month: next });
      }}
    />
  );
}
