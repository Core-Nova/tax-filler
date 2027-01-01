import { useLocalSearchParams, useRouter } from 'expo-router';
import { BooksFirmScreen } from '../../../features/firm/books/components/BooksFirmScreen';
import { isMonth, monthToFile } from '../../../features/firm/accounting/model/months';
import { sofiaDay } from '../../../i18n/dates';

/** `/firm/books`: the month of the books across the clients (TX29); `?month=2026-11` names another than the last one. */
export default function FirmBooks() {
  const { month } = useLocalSearchParams<{ month?: string }>();
  const router = useRouter();
  return (
    <BooksFirmScreen
      month={isMonth(month) ? month : monthToFile(sofiaDay(new Date()))}
      onMonth={(next) => {
        router.setParams({ month: next });
      }}
    />
  );
}
