import { useLocalSearchParams, useRouter } from 'expo-router';
import { BooksScreen } from '../../../features/firm/books/components/BooksScreen';
import { parseSection } from '../../../features/firm/books/model/places';
import { isMonth, monthToFile } from '../../../features/firm/accounting/model/months';
import { sofiaDay } from '../../../i18n/dates';

/** `/firm/books/<company>`: the books of one company (TX29); `?section=` and `?month=` keep the place, so it can be linked. */
export default function FirmCompanyBooks() {
  const { id, section, month } = useLocalSearchParams<{
    id: string;
    section?: string;
    month?: string;
  }>();
  const router = useRouter();
  return (
    <BooksScreen
      entityId={id}
      section={parseSection(section)}
      month={isMonth(month) ? month : monthToFile(sofiaDay(new Date()))}
      onPlace={(place) => {
        router.setParams(place);
      }}
    />
  );
}
