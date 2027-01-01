import { useRouter } from 'expo-router';
import { useLoad } from '../../../../api/query/useLoad';
import { SecondaryButton, Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useI18n } from '../../../../providers';
import { StatusChip } from '../../../records/components/PanelParts';
import { Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { usePageFlags } from '../../hooks/usePageFlags';
import { Fact } from '../../accounting/components/Parts';
import { monthLabel, monthToFile } from '../../accounting/model/months';
import { useAmounts } from '../hooks/useAmounts';
import { useBooksApi } from '../hooks/useBooks';
import { seesBooks } from '../model/access';
import { booksHref } from '../model/places';

function BooksCard({ entityId }: Readonly<{ entityId: string }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const router = useRouter();
  const { lang } = useI18n();
  const month = monthToFile(sofiaDay(new Date()));
  const { state, reload } = useLoad(
    () => api.desk(entityId, month),
    `${lang}:${entityId}:${month}`,
  );
  const { count } = useAmounts();
  return (
    <Section
      id="client-books"
      title={copyOf('firm.books.title')}
      note={copyOf('firm.books.client.what')}
    >
      <LoadGate load={state} onRetry={reload}>
        {(desk) => (
          <>
            <Text variant="label">
              {copyOf('firm.books.month.title', { month: monthLabel(month) })}
            </Text>
            {desk.month ? (
              <StatusChip status={desk.month.status} />
            ) : (
              <Text testID="client-books-none">{copyOf('firm.books.month.none')}</Text>
            )}
            <Fact label={copyOf('firm.books.month.drafts')} value={count(desk.drafts)} />
            <Fact label={copyOf('firm.books.month.bank')} value={count(desk.bankOpen)} />
          </>
        )}
      </LoadGate>
      <SecondaryButton
        testID="client-books-open"
        label={copyOf('firm.books.client.open')}
        onPress={() => {
          router.push(toHref(booksHref(entityId, month)));
        }}
      />
    </Section>
  );
}

/** The bookkeeping part of the client's Accounting tab; nothing at all where the firm or the member does not have it. */
export function ClientBooks({ entityId }: Readonly<{ entityId: string }>) {
  const { me } = useFirm();
  const pages = usePageFlags();
  return seesBooks(me, pages) ? <BooksCard entityId={entityId} /> : null;
}
