import { type ReactElement, type ReactNode, memo, useCallback, useMemo } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { Tap, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { size, space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { plainAmount } from '../model/amounts';
import type { Amounts, VatColumn, VatEntry } from '../model/types';

/** The text columns after the check box; the amounts and the state follow. */
export const TEXT_COLUMNS = [
  'documentType',
  'documentNumber',
  'documentDate',
  'partnerId',
  'partnerName',
  'subject',
] as const;

/** Widths of the columns in the order of the ledger; the inline row for typing uses the same. */
export const WIDTH: Record<'check' | (typeof TEXT_COLUMNS)[number] | 'amount' | 'status', number> =
  {
    check: size.touchTarget,
    documentType: 72,
    documentNumber: 148,
    documentDate: 112,
    partnerId: 140,
    partnerName: 200,
    subject: 180,
    amount: 124,
    status: 148,
  };

const ROW_HEIGHT = size.touchTarget;

const tableWidth = (amounts: number): number =>
  WIDTH.check +
  TEXT_COLUMNS.reduce((sum, key) => sum + WIDTH[key], 0) +
  amounts * WIDTH.amount +
  WIDTH.status;

/** A row has one height, so a long name is cut; the whole of it is in the panel of the row. */
const cut = (text: string, most: number): string =>
  text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text;

export function Cell({
  width,
  role = 'cell',
  right,
  label,
  children,
}: Readonly<{
  width: number;
  role?: 'cell' | 'columnheader';
  right?: boolean;
  /** The whole text for a screen reader when the cell shows only its start. */
  label?: string;
  children?: ReactNode;
}>) {
  return (
    <View
      role={role}
      {...(label ? { 'aria-label': label } : {})}
      style={{
        width,
        overflow: 'hidden',
        paddingHorizontal: space.sm,
        justifyContent: 'center',
        alignItems: right ? 'flex-end' : 'flex-start',
      }}
    >
      {children}
    </View>
  );
}

/** A check box of a table: a square that is filled, with its state for a screen reader. */
function CheckBox({
  checked,
  label,
  onPress,
  testID,
}: Readonly<{ checked: boolean; label: string; onPress: () => void; testID: string }>) {
  const colors = useColors();
  return (
    <Tap
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={onPress}
      style={{ width: size.touchTarget, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text color={colors.brand}>{checked ? '☑' : '☐'}</Text>
    </Tap>
  );
}

/** The heading of the table: outside the scrolling rows, so it stays in place. */
function HeadRow({
  columns,
  selectable,
  allSelected,
  onSelectAll,
}: Readonly<{
  columns: VatColumn[];
  selectable: boolean;
  allSelected: boolean;
  onSelectAll: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <View
      role="row"
      testID="vat-table-head"
      style={{
        flexDirection: 'row',
        paddingVertical: space.xs,
        backgroundColor: colors.surfaceMuted,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <Cell width={WIDTH.check} role="columnheader">
        {selectable ? (
          <CheckBox
            testID="vat-select-all"
            checked={allSelected}
            label={copyOf('firm.vat.select.all')}
            onPress={onSelectAll}
          />
        ) : null}
      </Cell>
      {TEXT_COLUMNS.map((key) => (
        <Cell key={key} width={WIDTH[key]} role="columnheader">
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf(`firm.vat.field.${key}`)}
          </Text>
        </Cell>
      ))}
      {columns.map((c) => (
        <Cell
          key={c.column}
          width={WIDTH.amount}
          role="columnheader"
          right
          label={`${copyOf('firm.vat.column', { n: c.column })}, ${c.name[lang]}`}
        >
          <Text variant="caption">{copyOf('firm.vat.column', { n: c.column })}</Text>
          <Text variant="caption" color={colors.textSecondary} style={{ textAlign: 'right' }}>
            {cut(c.name[lang], 44)}
          </Text>
        </Cell>
      ))}
      <Cell width={WIDTH.status} role="columnheader">
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.vat.field.status')}
        </Text>
      </Cell>
    </View>
  );
}

/** The sums of the ready rows of the whole ledger, under the heading so they are in view however long the ledger is. */
function TotalsRow({ columns, totals }: Readonly<{ columns: VatColumn[]; totals: Amounts }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const labelled = TEXT_COLUMNS.reduce((sum, key) => sum + WIDTH[key], WIDTH.check);
  return (
    <View
      role="row"
      testID="vat-table-totals"
      style={{
        flexDirection: 'row',
        minHeight: ROW_HEIGHT,
        borderBottomWidth: stroke.regular,
        borderColor: colors.border,
      }}
    >
      <Cell width={labelled}>
        <Text variant="label">{copyOf('firm.vat.totals')}</Text>
      </Cell>
      {columns.map((c) => (
        <Cell key={c.column} width={WIDTH.amount} right>
          <Text variant="label" testID={`vat-total-${c.column}`}>
            {plainAmount(totals[c.column], lang) || '–'}
          </Text>
        </Cell>
      ))}
      <Cell width={WIDTH.status} />
    </View>
  );
}

interface RowProps {
  entry: VatEntry;
  columns: VatColumn[];
  selectable: boolean;
  selected: boolean;
  current: boolean;
  onToggle: (id: string) => void;
  onOpen: (entry: VatEntry) => void;
}

/** What a row needs a person for: a mark in words next to its state, never a colour alone. */
function RowState({ entry }: Readonly<{ entry: VatEntry }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { duplicates, acceptDuplicate, needsPerson } = entry.data;
  const twin = duplicates > 0 && !acceptDuplicate;
  return (
    <View style={{ gap: 2 }}>
      <Text variant="caption">{entry.status.label ?? entry.status.key}</Text>
      {twin || needsPerson.length > 0 ? (
        <Text variant="caption" color={colors.warning}>
          {copyOf(twin ? 'firm.vat.mark.duplicate' : 'firm.vat.mark.person')}
        </Text>
      ) : null}
    </View>
  );
}

const Row = memo(function Row({
  entry,
  columns,
  selectable,
  selected,
  current,
  onToggle,
  onOpen,
}: RowProps) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const d = entry.data;
  const number = d.documentNumber || copyOf('firm.vat.noNumber');
  const faded = entry.status.key === 'excluded' ? colors.textSecondary : colors.text;
  return (
    <View
      role="row"
      testID={`vat-row-${entry.id}`}
      style={{
        flexDirection: 'row',
        height: ROW_HEIGHT,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
        backgroundColor: current ? colors.brandTint : colors.surface,
      }}
    >
      <Cell width={WIDTH.check}>
        {selectable ? (
          <CheckBox
            testID={`vat-select-${entry.id}`}
            checked={selected}
            label={copyOf('firm.vat.select.one', { number })}
            onPress={() => {
              onToggle(entry.id);
            }}
          />
        ) : null}
      </Cell>
      <Cell width={WIDTH.documentType}>
        <Text variant="caption" color={faded}>
          {d.documentType}
        </Text>
      </Cell>
      <Cell width={WIDTH.documentNumber}>
        <Tap
          testID={`vat-open-${entry.id}`}
          accessibilityRole="button"
          accessibilityLabel={copyOf('firm.vat.row.open', { number })}
          onPress={() => {
            onOpen(entry);
          }}
          style={{ justifyContent: 'center' }}
        >
          <Text variant="label" color={colors.brand}>
            {cut(number, 16)}
          </Text>
        </Tap>
      </Cell>
      <Cell width={WIDTH.documentDate}>
        <Text variant="caption" color={faded}>
          {d.documentDate ? formatDate(d.documentDate, lang) : '–'}
        </Text>
      </Cell>
      {(['partnerId', 'partnerName', 'subject'] as const).map((key) => (
        <Cell key={key} width={WIDTH[key]} label={d[key] ?? ''}>
          <Text variant="caption" color={faded}>
            {cut(d[key] ?? '', key === 'partnerId' ? 16 : 44)}
          </Text>
        </Cell>
      ))}
      {columns.map((c) => (
        <Cell key={c.column} width={WIDTH.amount} right>
          <Text variant="caption" color={faded}>
            {plainAmount(d.amounts[c.column], lang)}
          </Text>
        </Cell>
      ))}
      <Cell width={WIDTH.status}>
        <RowState entry={entry} />
      </Cell>
    </View>
  );
});

const rowLayout = (_: unknown, index: number) => ({
  length: ROW_HEIGHT,
  offset: ROW_HEIGHT * index,
  index,
});

const idOf = (entry: VatEntry) => entry.id;

interface LedgerTableProps {
  label: string;
  entries: VatEntry[];
  /** All rows of the ledger behind the filter, for a screen reader; -1 when the filter hides how many. */
  rowCount: number;
  columns: VatColumn[];
  totals: Amounts;
  selectable: boolean;
  selected: ReadonlySet<string>;
  currentId: string | undefined;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onOpen: (entry: VatEntry) => void;
  onEnd: () => void;
  /** The row for typing, between the sums and the rows. */
  entryRow: ReactElement | null;
  footer: ReactElement;
}

/**
 * The ledger as a table: the heading, the sums and the row for typing stay in place, and only the rows in view are drawn
 * (a month of thousands of rows scrolls like one of ten). It scrolls sideways when the columns do not fit.
 */
export function LedgerTable(props: Readonly<LedgerTableProps>) {
  const { entries, columns, selectable, selected, currentId, onToggle, onOpen } = props;
  const colors = useColors();
  const width = tableWidth(columns.length);
  const extra = useMemo(() => ({ selected, currentId, columns }), [selected, currentId, columns]);
  const renderItem = useCallback(
    ({ item }: { item: VatEntry }) => (
      <Row
        entry={item}
        columns={columns}
        selectable={selectable}
        selected={selected.has(item.id)}
        current={item.id === currentId}
        onToggle={onToggle}
        onOpen={onOpen}
      />
    ),
    [columns, selectable, selected, currentId, onToggle, onOpen],
  );
  return (
    <View
      role="table"
      aria-label={props.label}
      aria-rowcount={props.rowCount}
      testID="vat-table"
      style={{
        flex: 1,
        minHeight: 280,
        borderWidth: stroke.hairline,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <ScrollView horizontal contentContainerStyle={{ minWidth: '100%' }}>
        <View style={{ width }}>
          <HeadRow
            columns={columns}
            selectable={selectable}
            allSelected={entries.length > 0 && entries.every((e) => selected.has(e.id))}
            onSelectAll={props.onSelectAll}
          />
          <TotalsRow columns={columns} totals={props.totals} />
          {props.entryRow}
          <FlatList
            style={{ flex: 1 }}
            data={entries}
            extraData={extra}
            keyExtractor={idOf}
            renderItem={renderItem}
            getItemLayout={rowLayout}
            initialNumToRender={20}
            windowSize={7}
            onEndReached={props.onEnd}
            onEndReachedThreshold={1}
            ListFooterComponent={props.footer}
          />
        </View>
      </ScrollView>
    </View>
  );
}

/** One entry on a phone: the facts of the row as a card, with the amounts it has. */
function EntryCard({
  entry,
  columns,
  onOpen,
}: Readonly<{ entry: VatEntry; columns: VatColumn[]; onOpen: (entry: VatEntry) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const d = entry.data;
  const amounts = columns
    .filter((c) => d.amounts[c.column])
    .map(
      (c) =>
        `${copyOf('firm.vat.column', { n: c.column })}: ${plainAmount(d.amounts[c.column], lang)}`,
    );
  return (
    <Tap
      testID={`vat-open-${entry.id}`}
      accessibilityRole="button"
      onPress={() => {
        onOpen(entry);
      }}
      style={{
        gap: space.xs,
        paddingVertical: space.md,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <Text variant="label">
        {[d.documentType, d.documentNumber || copyOf('firm.vat.noNumber')].join(' · ')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {[
          d.documentDate ? formatDate(d.documentDate, lang) : '',
          d.partnerName ?? d.partnerId ?? '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <Text variant="caption">{amounts.join('  ')}</Text>
      <StatusChip status={entry.status} />
    </Tap>
  );
}

/** The ledger on a phone: a list of cards, drawn as it scrolls; what stands above them scrolls away with them. */
export function LedgerCards({
  entries,
  columns,
  onOpen,
  onEnd,
  header,
  footer,
}: Readonly<
  Pick<LedgerTableProps, 'entries' | 'columns' | 'onOpen' | 'onEnd' | 'footer'> & {
    header: ReactElement;
  }
>) {
  const renderItem = useCallback(
    ({ item }: { item: VatEntry }) => <EntryCard entry={item} columns={columns} onOpen={onOpen} />,
    [columns, onOpen],
  );
  return (
    <FlatList
      testID="vat-cards"
      // a ledger with no entry yet still has to scroll with the keyboard (WCAG 2.1.1)
      tabIndex={0}
      style={{ flex: 1 }}
      ListHeaderComponent={header}
      data={entries}
      keyExtractor={idOf}
      renderItem={renderItem}
      onEndReached={onEnd}
      onEndReachedThreshold={1}
      ListFooterComponent={footer}
    />
  );
}
