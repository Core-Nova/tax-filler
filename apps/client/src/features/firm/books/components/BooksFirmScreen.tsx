import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { ChipButton, FirmFrame, LoadGate } from '../../components/FirmParts';
import { useDirectory } from '../../hooks/useDirectory';
import { MonthSwitch } from '../../accounting/components/FirmMonth';
import { Remark } from '../../accounting/components/Parts';
import { monthLabel } from '../../accounting/model/months';
import { useBooksApi } from '../hooks/useBooks';
import { GROUPS, type Group, groupOf } from '../model/firmMonth';
import { booksHref } from '../model/places';
import type { FirmMonth, FirmMonthRow } from '../model/types';
import { BooksGate } from './BookParts';

/** One company: its state in the month and how much waits; a number nobody could read is left out, not shown as zero. */
function CompanyRow({
  row,
  clientName,
  onOpen,
}: Readonly<{ row: FirmMonthRow; clientName: string; onOpen: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const waiting = [
    row.drafts ? copyOf('firm.books.firm.drafts', { n: String(row.drafts) }) : '',
    row.bankOpen ? copyOf('firm.books.firm.bank', { n: String(row.bankOpen) }) : '',
  ].filter(Boolean);
  return (
    <Tap
      testID={`books-firm-row-${row.entityId}`}
      accessibilityRole="link"
      onPress={onOpen}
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
          {`${row.entityName ?? copyOf('firm.books.firm.noName')} `}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {`${[clientName, ...waiting].filter(Boolean).join(' · ')} `}
        </Text>
      </View>
      {row.status ? (
        <StatusChip status={row.status} />
      ) : (
        <Text variant="label" color={colors.warning}>
          {copyOf(row.started ? 'firm.books.firm.notOpened' : 'firm.books.firm.notStarted')}
        </Text>
      )}
    </Tap>
  );
}

const rowKey = (row: FirmMonthRow) => row.entityId;

function CompanyList({ month }: Readonly<{ month: FirmMonth }>) {
  const copyOf = useCopy();
  const router = useRouter();
  const { clients } = useDirectory();
  const [chosen, setChosen] = useState<Group | ''>('');
  const names = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients]);
  const rows = chosen === '' ? month.items : month.items.filter((r) => groupOf(r) === chosen);
  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={copyOf('firm.vat.filter.title')}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
      >
        {GROUPS.map((group) => (
          <ChipButton
            key={group}
            testID={`books-firm-step-${group}`}
            label={copyOf(`firm.books.firm.step.${group}`, {
              n: String(month.items.filter((r) => groupOf(r) === group).length),
            })}
            selected={chosen === group}
            onPress={() => {
              setChosen(chosen === group ? '' : group);
            }}
          />
        ))}
      </View>
      <Text variant="caption" testID="books-firm-no-amounts">
        {copyOf('firm.books.firm.noAmounts')}
      </Text>
      {month.truncated ? (
        <Remark tone="warning" testID="books-firm-truncated">
          <Text variant="label">{copyOf('firm.vat.firm.truncated')}</Text>
        </Remark>
      ) : null}
    </View>
  );
  return (
    <FlatList
      style={{ flex: 1 }}
      testID="books-firm-list"
      // the list has to scroll with the keyboard also while nothing in it can be pressed (WCAG 2.1.1)
      tabIndex={0}
      ListHeaderComponent={header}
      data={rows}
      keyExtractor={rowKey}
      renderItem={({ item }) => (
        <CompanyRow
          row={item}
          clientName={names.get(item.clientId) ?? ''}
          onOpen={() => {
            router.push(toHref(booksHref(item.entityId, month.period)));
          }}
        />
      )}
      ListEmptyComponent={
        <Text testID="books-firm-empty">
          {copyOf(chosen === '' ? 'firm.books.firm.empty' : 'firm.books.empty.filtered')}
        </Text>
      }
    />
  );
}

function FirmBooks({
  month,
  onMonth,
}: Readonly<{ month: string; onMonth: (month: string) => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.firmMonth(month), `${lang}:${month}`);
  return (
    <FirmFrame
      title={copyOf('firm.books.firm.title', { month: monthLabel(month) })}
      header={<MonthSwitch scope="books" month={month} onMonth={onMonth} />}
    >
      <LoadGate load={state} onRetry={reload}>
        {(data) => <CompanyList month={data} />}
      </LoadGate>
    </FirmFrame>
  );
}

/** `/firm/books`: one month of the books across the clients of the firm. */
export function BooksFirmScreen(
  props: Readonly<{ month: string; onMonth: (month: string) => void }>,
) {
  return (
    <BooksGate>
      <FirmBooks {...props} />
    </BooksGate>
  );
}
