import { useCallback, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { LinkButton, PrimaryButton, Tap, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { StatusChip } from '../../../records/components/PanelParts';
import { useIsPhone } from '../../components/AreaTabs';
import { ChoiceRow } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { SideSheet } from '../../components/SideSheet';
import { fire } from '../../accounting/hooks/useCalls';
import { useBooksApi } from '../hooks/useBooks';
import { usePages } from '../hooks/usePages';
import type { BankMovement, MovementStatus } from '../model/types';
import type { Books } from '../model/workspace';
import { MoreRows } from './BookParts';
import { MovementPanel } from './MovementPanel';
import { StatementForm } from './StatementForm';

const STATES: MovementStatus[] = ['open', 'partly', 'matched', 'ignored'];

function MovementRow({
  movement,
  onOpen,
}: Readonly<{ movement: BankMovement; onOpen: (id: string) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { data } = movement;
  const out = data.amount.startsWith('-');
  const about = [formatDate(data.bookingDate, lang), data.reference].filter(Boolean).join(' · ');
  return (
    <Tap
      testID={`books-movement-row-${movement.id}`}
      accessibilityRole="button"
      onPress={() => {
        onOpen(movement.id);
      }}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.sm,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 200 }}>
        <Text variant="label" color={colors.brand}>
          {`${data.counterpartyName ?? copyOf('firm.books.bank.noPartner')} `}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>{`${about} `}</Text>
      </View>
      <Text variant="label">
        {`${copyOf(out ? 'firm.books.bank.out' : 'firm.books.bank.in')}: ${formatMoney(data.amount.replace('-', ''), data.currency, lang)} `}
      </Text>
      <StatusChip status={movement.status} />
    </Tap>
  );
}

const idOf = (movement: BankMovement) => movement.id;

function BankHeader({
  books,
  status,
  onStatus,
  onTake,
}: Readonly<{
  books: Books;
  status: '' | MovementStatus;
  onStatus: (status: '' | MovementStatus) => void;
  onTake: () => void;
}>) {
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <Text>{copyOf('firm.books.bank.what')}</Text>
      {books.writable ? (
        <PrimaryButton
          testID="books-bank-take"
          label={copyOf('firm.books.statement.title')}
          onPress={onTake}
        />
      ) : null}
      <ChoiceRow
        id="books-bank-status"
        none={copyOf('firm.books.bank.status.all')}
        choices={STATES.map((value) => ({
          value,
          label: copyOf(`firm.books.bank.status.${value}`),
        }))}
        value={status}
        onChange={(value) => {
          onStatus(value as '' | MovementStatus);
        }}
      />
    </View>
  );
}

/** The bank movements of a company, one beside them with its suggestions, and taking a statement from the files. */
export function BankPanel({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const phone = useIsPhone();
  const [status, setStatus] = useState<'' | MovementStatus>('open');
  const [openId, setOpenId] = useState('');
  const [taking, setTaking] = useState(false);
  const pages = usePages(
    (cursor) => api.movements(books.entityId, status, cursor),
    `${lang}:${books.entityId}:${status}`,
    books.stamp,
  );
  const close = useCallback(() => {
    setOpenId('');
  }, []);
  const { loadMore } = pages;
  const next = useCallback(() => {
    fire(loadMore());
  }, [loadMore]);
  if (taking) {
    return (
      <ScrollView tabIndex={0}>
        <StatementForm
          books={books}
          onClose={() => {
            setTaking(false);
          }}
        />
      </ScrollView>
    );
  }
  if (phone && openId) {
    return (
      <ScrollView tabIndex={0} contentContainerStyle={{ gap: space.md }}>
        <LinkButton
          align="flex-start"
          testID="books-movement-back"
          label={copyOf('firm.books.bank.back')}
          onPress={close}
        />
        <MovementPanel key={openId} books={books} id={openId} />
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        testID="books-bank-list"
        // the list has to scroll with the keyboard also while nothing in it can be pressed (WCAG 2.1.1)
        tabIndex={0}
        style={{ flex: 1 }}
        ListHeaderComponent={
          <BankHeader
            books={books}
            status={status}
            onStatus={setStatus}
            onTake={() => {
              setTaking(true);
            }}
          />
        }
        data={pages.items}
        keyExtractor={idOf}
        renderItem={({ item }) => <MovementRow movement={item} onOpen={setOpenId} />}
        ListEmptyComponent={
          <LoadGate load={pages.load} onRetry={pages.reload}>
            {() => (
              <Text testID="books-bank-empty">
                {copyOf(status === '' ? 'firm.books.bank.empty' : 'firm.books.empty.filtered')}
              </Text>
            )}
          </LoadGate>
        }
        onEndReached={next}
        onEndReachedThreshold={1}
        ListFooterComponent={
          <MoreRows
            cursor={pages.cursor}
            more={pages.more}
            testID="books-bank-more"
            onMore={next}
          />
        }
      />
      {openId ? (
        <SideSheet
          testID="books-movement-sheet"
          title={copyOf('firm.books.bank.movement')}
          tabs={null}
          onClose={close}
          focusKey={openId}
        >
          <MovementPanel key={openId} books={books} id={openId} />
        </SideSheet>
      ) : null}
    </View>
  );
}
