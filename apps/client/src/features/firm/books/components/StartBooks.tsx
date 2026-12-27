import { useCallback } from 'react';
import { PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { Section } from '../../components/FileParts';
import { Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { BookNoticeLine } from './BookParts';

/** The first step of a company's books: its chart of accounts, in one press, and what that means. */
export function StartBooks({
  entityId,
  writable,
  onStarted,
}: Readonly<{ entityId: string; writable: boolean; onStarted: () => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const calls = useBookCalls();
  const { run } = calls;
  const start = useCallback(async () => {
    if (await run(() => api.startChart(entityId))) onStarted();
  }, [run, api, entityId, onStarted]);
  return (
    <Section id="books-start" title={copyOf('firm.books.start.title')}>
      <Text>{copyOf('firm.books.start.what')}</Text>
      <Text>{copyOf('firm.books.start.own')}</Text>
      <Remark tone="warning" testID="books-start-unconfirmed">
        <Text variant="label">{copyOf('firm.books.start.unconfirmed')}</Text>
      </Remark>
      {writable ? (
        <PrimaryButton
          testID="books-start-go"
          label={copyOf('firm.books.start.go')}
          loading={calls.busy}
          onPress={() => {
            fire(start());
          }}
        />
      ) : (
        <Text testID="books-start-forbidden">{copyOf('firm.books.start.forbidden')}</Text>
      )}
      <BookNoticeLine notice={calls.notice} testID="books-start-notice" />
    </Section>
  );
}
