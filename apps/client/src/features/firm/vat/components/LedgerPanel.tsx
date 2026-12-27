import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Field, LinkButton, SecondaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { useIsPhone } from '../../components/AreaTabs';
import { ChipButton, PartialNote } from '../../components/FirmParts';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { type EntryList, useEntries } from '../hooks/useEntries';
import { fire } from '../../accounting/hooks/useCalls';
import { useVatCalls } from '../hooks/useVatCalls';
import { amountColumns } from '../model/entryDraft';
import { BULK_MAX, entryCount, isFiltered, shownColumns, toggled } from '../model/ledgerView';
import type {
  EntryFilter,
  Ledger,
  VatBulkAction,
  VatEntry,
  VatLayout,
  VatMonthView,
} from '../model/types';
import { EntryRow } from './EntryRow';
import { LedgerCards, LedgerTable } from './LedgerTable';
import { VatNoticeLine } from './VatParts';

const STATUSES = ['draft', 'ready', 'excluded'] as const;
const BULK: VatBulkAction[] = ['mark_ready', 'exclude', 'mark_draft'];
const NONE: ReadonlySet<string> = new Set();

type FilterProps = Readonly<{
  filter: EntryFilter;
  counts: Record<string, number>;
  onChange: (filter: EntryFilter) => void;
}>;

/** What is shown of the ledger: a state, the rows from documents, the twins, or a search. */
function Filters({ filter, counts, onChange }: FilterProps) {
  const copyOf = useCopy();
  const [typed, setTyped] = useState(filter.q);
  return (
    <View style={{ gap: space.sm }}>
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={copyOf('firm.vat.filter.title')}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
      >
        {STATUSES.map((status) => (
          <ChipButton
            key={status}
            testID={`vat-filter-${status}`}
            label={copyOf(`firm.vat.filter.${status}`, { n: String(counts[status] ?? 0) })}
            selected={filter.status === status}
            onPress={() => {
              onChange({ ...filter, status: filter.status === status ? '' : status });
            }}
          />
        ))}
        <ChipButton
          testID="vat-filter-document"
          label={copyOf('firm.vat.filter.document')}
          selected={filter.source === 'document'}
          onPress={() => {
            onChange({ ...filter, source: filter.source === 'document' ? '' : 'document' });
          }}
        />
        <ChipButton
          testID="vat-filter-duplicates"
          label={copyOf('firm.vat.filter.duplicates')}
          selected={filter.duplicates}
          onPress={() => {
            onChange({ ...filter, duplicates: !filter.duplicates });
          }}
        />
      </View>
      <Field
        testID="vat-filter-q"
        label={copyOf('firm.vat.filter.q')}
        value={typed}
        maxLength={100}
        onChangeText={setTyped}
        onSubmitEditing={() => {
          onChange({ ...filter, q: typed });
        }}
        onBlur={() => {
          if (typed !== filter.q) onChange({ ...filter, q: typed });
        }}
      />
    </View>
  );
}

/** What can be done with the chosen rows at once, and how it went. */
function BulkBar({
  periodId,
  ids,
  onDone,
}: Readonly<{ periodId: string; ids: ReadonlySet<string>; onDone: () => void }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const calls = useVatCalls();
  const [result, setResult] = useState<{ done: number; failed: number } | null>(null);
  const { run } = calls;
  const start = useCallback(
    async (action: VatBulkAction) => {
      const answer = await run(() => api.bulk(periodId, action, [...ids].slice(0, BULK_MAX)));
      if (!answer) return;
      setResult(answer.value);
      onDone();
    },
    [run, api, periodId, ids, onDone],
  );
  if (ids.size === 0 && !result && !calls.notice) return null;
  return (
    <View style={{ gap: space.sm }} testID="vat-bulk">
      {ids.size > 0 ? (
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}
        >
          <Text variant="label">{copyOf('firm.vat.bulk.count', { n: String(ids.size) })}</Text>
          {BULK.map((action) => (
            <ChipButton
              key={action}
              testID={`vat-bulk-${action}`}
              label={copyOf(`firm.vat.bulk.${action}`)}
              disabled={calls.busy}
              onPress={() => {
                fire(start(action));
              }}
            />
          ))}
        </View>
      ) : null}
      {result ? (
        <View accessibilityLiveRegion="polite">
          <Text variant="label" testID="vat-bulk-result">
            {copyOf(result.failed > 0 ? 'firm.vat.bulk.some' : 'firm.vat.bulk.done', {
              done: String(result.done),
              failed: String(result.failed),
            })}
          </Text>
        </View>
      ) : null}
      <VatNoticeLine notice={calls.notice} testID="vat-bulk-notice" />
    </View>
  );
}

/** Under the last row: the next page on its way, a page that failed, or that there is nothing. */
function ListFoot({
  list,
  filtered,
  ledger,
}: Readonly<{ list: EntryList; filtered: boolean; ledger: Ledger }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (list.status === 'loading' || list.more === 'loading') {
    return <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />;
  }
  if (list.more === 'error') {
    return (
      <PartialNote
        name="vat-more"
        onRetry={() => {
          fire(list.loadMore());
        }}
      />
    );
  }
  if (list.items.length === 0) {
    return (
      <View style={{ padding: space.lg }}>
        <Text color={colors.textSecondary} testID="vat-ledger-empty">
          {copyOf(filtered ? 'firm.vat.empty.filtered' : `firm.vat.empty.${ledger}`)}
        </Text>
      </View>
    );
  }
  if (!list.cursor) return null;
  return (
    <LinkButton
      testID="vat-more"
      label={copyOf('firm.vat.more')}
      onPress={() => {
        fire(list.loadMore());
      }}
    />
  );
}

interface LedgerPanelProps {
  view: VatMonthView;
  layout: VatLayout;
  ledger: Ledger;
  editable: boolean;
  filter: EntryFilter;
  onFilter: (filter: EntryFilter) => void;
  currentId: string | undefined;
  onOpen: (entry: VatEntry | null) => void;
  /** The rows changed: everything is read again, this list too (through `stamp`). */
  onChanged: () => void;
  onImport: () => void;
  onDocument: () => void;
  /** Goes up by one with every change of the month; the list then reads its rows again. */
  stamp: number;
}

/** The buttons of the ledger: a new row on a phone, the rows from a file or from a document, and which columns show. */
function Tools({
  panel,
  phone,
  all,
  onAll,
}: Readonly<{
  panel: LedgerPanelProps;
  phone: boolean;
  all: boolean;
  onAll: () => void;
}>) {
  const copyOf = useCopy();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {panel.editable ? (
        <>
          {phone ? (
            <SecondaryButton
              testID="vat-new"
              label={copyOf('firm.vat.entry.new')}
              onPress={() => {
                panel.onOpen(null);
              }}
            />
          ) : null}
          <ChipButton
            testID="vat-from-file"
            label={copyOf('firm.vat.tool.import')}
            onPress={panel.onImport}
          />
          <ChipButton
            testID="vat-from-document"
            label={copyOf('firm.vat.tool.document')}
            onPress={panel.onDocument}
          />
        </>
      ) : null}
      {phone ? null : (
        <ChipButton
          testID="vat-all-columns"
          label={copyOf('firm.vat.tool.allColumns')}
          selected={all}
          onPress={onAll}
        />
      )}
    </View>
  );
}

/** One ledger of the month: filters, the table with its row for typing (cards on a phone) and actions on many rows. */
export function LedgerPanel(props: Readonly<LedgerPanelProps>) {
  const { view, layout, ledger, editable, filter, onChanged, onOpen } = props;
  const copyOf = useCopy();
  const phone = useIsPhone();
  const list = useEntries(view.period.id, ledger, filter, props.stamp);
  const [selected, setSelected] = useState<ReadonlySet<string>>(NONE);
  const [all, setAll] = useState(false);
  const { totals, counts } = view[ledger];
  const { items, reload, loadMore } = list;
  const columns = useMemo(
    () => (all ? amountColumns(layout, ledger) : shownColumns(layout, ledger, totals, items)),
    [all, layout, ledger, totals, items],
  );
  const changed = useCallback(() => {
    setSelected(NONE);
    onChanged();
  }, [onChanged]);
  const toggle = useCallback((id: string) => {
    setSelected((now) => toggled(now, id));
  }, []);
  const end = useCallback(() => {
    fire(loadMore());
  }, [loadMore]);
  const filtered = isFiltered(filter);
  const foot = <ListFoot list={list} filtered={filtered} ledger={ledger} />;
  const head = (
    <View style={{ gap: space.md }}>
      <Filters filter={filter} counts={counts} onChange={props.onFilter} />
      <Tools
        panel={props}
        phone={phone}
        all={all}
        onAll={() => {
          setAll((now) => !now);
        }}
      />
    </View>
  );
  const cards = list.status !== 'error' && phone;
  return (
    <View style={{ flex: 1, gap: space.md }} testID={`vat-ledger-${ledger}`}>
      {cards ? null : head}
      {editable && !phone ? (
        <BulkBar periodId={view.period.id} ids={selected} onDone={changed} />
      ) : null}
      {list.status === 'error' ? <PartialNote name="vat-ledger" onRetry={reload} /> : null}
      {cards ? (
        <LedgerCards
          entries={items}
          columns={columns}
          onOpen={onOpen}
          onEnd={end}
          header={head}
          footer={foot}
        />
      ) : null}
      {list.status !== 'error' && !phone ? (
        <LedgerTable
          label={copyOf(`firm.vat.section.${ledger}`)}
          entries={items}
          rowCount={filtered ? -1 : entryCount(view, ledger)}
          columns={columns}
          totals={totals}
          selectable={editable}
          selected={selected}
          currentId={props.currentId}
          onToggle={toggle}
          onSelectAll={() => {
            setSelected((now) => (now.size > 0 ? NONE : new Set(items.map((e) => e.id))));
          }}
          onOpen={onOpen}
          onEnd={end}
          entryRow={
            editable ? (
              <EntryRow
                periodId={view.period.id}
                ledger={ledger}
                layout={layout}
                columns={columns}
                onSaved={changed}
              />
            ) : null
          }
          footer={foot}
        />
      ) : null}
    </View>
  );
}
