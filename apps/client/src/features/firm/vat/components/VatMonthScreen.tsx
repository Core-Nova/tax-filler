import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Text } from '../../../../components/ui';
import { formatDate, isoDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { useIsPhone } from '../../components/AreaTabs';
import { Section } from '../../components/FileParts';
import { FirmFrame, LoadGate } from '../../components/FirmParts';
import { SheetTabBar, SideSheet } from '../../components/SideSheet';
import { useFirm } from '../../hooks/FirmProvider';
import { useDirectory } from '../../hooks/useDirectory';
import { clientTabHref } from '../../model/clientTabs';
import { titleOf } from '../../model/rows';
import type { AccountingCalls } from '../api/accountingApi';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire, useVatCalls } from '../hooks/useVatCalls';
import { NO_FILTER } from '../model/ledgerView';
import { checksCount, isLate, monthLabel, yearOfMonth } from '../model/months';
import { type MoveInput, type OfferedMove, isEditable } from '../model/moves';
import type {
  EntryFilter,
  Ledger,
  VatDue,
  VatEntry,
  VatLayout,
  VatMonthView,
} from '../model/types';
import { AccountingGate } from './AccountingGate';
import { ChecksPanel, type VatPlace } from './ChecksPanel';
import { EntryForm } from './EntryForm';
import { FilesPanel } from './FilesPanel';
import { HistoryPanel } from './HistoryPanel';
import { ImportPanel } from './ImportPanel';
import { LedgerPanel } from './LedgerPanel';
import { MovesCard } from './MovesCard';
import { PostingPanel } from './PostingPanel';
import { OutcomeLine, ReturnPanel, ViesPanel } from './ReturnPanel';
import { DueText, Fact, Remark } from './VatParts';

const SECTIONS = [
  'overview',
  'sales',
  'purchases',
  'checks',
  'return',
  'vies',
  'files',
  'history',
] as const;
export type VatSection = (typeof SECTIONS)[number];

export const parseSection = (value: unknown): VatSection =>
  SECTIONS.find((s) => s === value) ?? 'overview';

const isLedger = (section: VatSection): section is Ledger =>
  section === 'sales' || section === 'purchases';

/** What is open beside or instead of the ledger. */
type Tool = 'none' | 'import' | 'document';

/** An open row: an entry, or null for a new one; undefined while none is open. */
type OpenRow = VatEntry | null | undefined;

interface Workspace {
  view: VatMonthView;
  layout: VatLayout;
  due: VatDue | null;
  section: VatSection;
  setSection: (section: VatSection) => void;
  reload: () => void;
  /** Goes up with every read, so the parts that load on their own follow. */
  stamp: number;
}

type MonthRules = Pick<Workspace, 'layout' | 'due'>;

/** What the rule pack says of a month: the names of its columns and cells, and the last day to file. */
async function rulesOf(api: AccountingCalls, month: string): Promise<MonthRules> {
  const [layout, last] = await Promise.all([
    api.layout(yearOfMonth(month)),
    api.due(month).catch(() => null),
  ]);
  return { layout, due: last?.due ?? null };
}

/** Everything the month needs: its view, the layout of its year and the last day to file. The rules are read once, the month after every change. */
function useMonth(id: string) {
  const api = useAccountingApi();
  const { lang } = useI18n();
  const [stamp, setStamp] = useState(0);
  const rules = useRef<MonthRules | null>(null);
  const load = useLoad(async () => {
    const view = await api.view(id);
    rules.current ??= await rulesOf(api, view.period.data.period);
    return { view, ...rules.current };
  }, `${lang}:${id}`);
  const { reload: again } = load;
  const reload = useCallback(() => {
    setStamp((n) => n + 1);
    again();
  }, [again]);
  return { state: load.state, reload, stamp };
}

/** The first section: the result, what stops the month, the days, and what can be done with it now. */
function Overview({ work, onGo }: Readonly<{ work: Workspace; onGo: (place: VatPlace) => void }>) {
  const { view, reload } = work;
  const api = useAccountingApi();
  const copyOf = useCopy();
  const calls = useVatCalls();
  const { memberName } = useDirectory();
  const { lang } = useI18n();
  const { run } = calls;
  const { period } = view;
  const move = useCallback(
    async (offered: OfferedMove, input: MoveInput) => {
      const done = await run(() => api.movePeriod(period.id, offered.to, input, period.version));
      if (done) reload();
    },
    [run, api, period.id, period.version, reload],
  );
  const blockers = checksCount(view);
  const { checked, approved, closed, filed, reopenReason } = period.data;
  const steps = { checked, approved, closed };
  return (
    <View style={{ gap: space.md }}>
      <Section id="vat-summary" title={copyOf('firm.vat.summary')}>
        {view.return ? (
          <OutcomeLine outcome={view.return.outcome} currency={view.return.currency} />
        ) : (
          <Text>
            {copyOf(view.engineProblem ? 'firm.vat.engine.failed' : 'firm.vat.return.none')}
          </Text>
        )}
        {blockers > 0 ? (
          <Remark tone="error" testID="vat-blockers">
            <Text>{copyOf('firm.vat.blockers', { n: String(blockers) })}</Text>
            <LinkButton
              align="flex-start"
              testID="vat-to-checks"
              label={copyOf('firm.vat.blockers.go')}
              onPress={() => {
                onGo({});
              }}
            />
          </Remark>
        ) : (
          <Text testID="vat-no-blockers">{copyOf('firm.vat.blockers.none')}</Text>
        )}
        {Object.entries(steps).map(([name, step]) =>
          step ? (
            <Fact
              key={name}
              label={copyOf(`firm.vat.step.${name}`)}
              value={`${memberName(step.by)}, ${formatDate(step.at, lang)}`}
            />
          ) : null,
        )}
        {filed ? (
          <Fact
            label={copyOf('firm.vat.step.filed')}
            value={`${filed.incomingNumber}, ${formatDate(filed.date, lang)}`}
          />
        ) : null}
        {reopenReason ? (
          <Fact label={copyOf('firm.vat.step.reopened')} value={reopenReason} />
        ) : null}
      </Section>
      <MovesCard
        key={period.version}
        period={period}
        busy={calls.busy}
        notice={calls.notice}
        onMove={(offered, input) => {
          fire(move(offered, input));
        }}
        onReload={reload}
      />
    </View>
  );
}

/** A ledger with the panel of the open row: beside it on a wide screen, instead of it on a phone. */
function LedgerSection({
  work,
  ledger,
  filter,
  onFilter,
  row,
  onRow,
}: Readonly<{
  work: Workspace;
  ledger: Ledger;
  filter: EntryFilter;
  onFilter: (filter: EntryFilter) => void;
  row: OpenRow;
  onRow: (row: OpenRow) => void;
}>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const phone = useIsPhone();
  const [tool, setTool] = useState<Tool>('none');
  const { view, layout, reload, stamp } = work;
  const editable = isEditable(view.period, me);
  const close = useCallback(() => {
    onRow(undefined);
  }, [onRow]);
  const done = useCallback(() => {
    onRow(undefined);
    reload();
  }, [onRow, reload]);
  const closeTool = useCallback(() => {
    setTool('none');
  }, []);
  if (tool === 'import') {
    return (
      <ScrollView>
        <ImportPanel
          periodId={view.period.id}
          layout={layout}
          onImported={reload}
          onClose={closeTool}
        />
      </ScrollView>
    );
  }
  if (tool === 'document') {
    return (
      <ScrollView>
        <PostingPanel
          period={view.period}
          ledger={ledger}
          layout={layout}
          onStored={reload}
          onClose={closeTool}
        />
      </ScrollView>
    );
  }
  const form =
    row === undefined ? null : (
      <EntryForm
        key={row ? `${row.id}:${String(row.version)}` : 'new'}
        periodId={view.period.id}
        ledger={ledger}
        layout={layout}
        entry={row}
        editable={editable}
        onDone={done}
        onReload={done}
      />
    );
  if (phone && form) {
    return (
      <ScrollView contentContainerStyle={{ gap: space.md }}>
        <LinkButton
          align="flex-start"
          testID="vat-row-back"
          label={copyOf('firm.vat.row.back')}
          onPress={close}
        />
        {form}
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <LedgerPanel
        view={view}
        layout={layout}
        ledger={ledger}
        editable={editable}
        filter={filter}
        onFilter={onFilter}
        currentId={row?.id}
        onOpen={onRow}
        onChanged={reload}
        onImport={() => {
          setTool('import');
        }}
        onDocument={() => {
          setTool('document');
        }}
        stamp={stamp}
      />
      {form ? (
        <SideSheet
          testID="vat-row-sheet"
          title={row?.data.documentNumber || copyOf('firm.vat.entry.new')}
          tabs={null}
          onClose={close}
          focusKey={row?.id ?? 'new'}
        >
          {form}
        </SideSheet>
      ) : null}
    </View>
  );
}

const PLACE_FILTER: Record<string, EntryFilter> = {
  draft: { ...NO_FILTER, status: 'draft' },
  duplicates: { ...NO_FILTER, duplicates: true },
};

/** Where the person is in the month, and going to the row a finding points to. */
function usePlace(work: Workspace) {
  const api = useAccountingApi();
  const [filter, setFilter] = useState<EntryFilter>(NO_FILTER);
  const [row, setRow] = useState<OpenRow>(undefined);
  const calls = useVatCalls();
  const { run } = calls;
  const { setSection } = work;
  const show = useCallback(
    (section: VatSection) => {
      setRow(undefined);
      setFilter(NO_FILTER);
      setSection(section);
    },
    [setSection],
  );
  const go = useCallback(
    async (place: VatPlace) => {
      if (place.entryId) {
        const { entryId } = place;
        const found = await run(() => api.entry(entryId));
        if (!found) return;
        show(found.value.data.ledger);
        setRow(found.value);
        return;
      }
      show(place.section ?? place.ledger ?? 'checks');
      if (place.only) setFilter(PLACE_FILTER[place.only] ?? NO_FILTER);
    },
    [api, run, show],
  );
  return { filter, setFilter, row, setRow, show, go, calls };
}

function SectionBody({
  work,
  place,
}: Readonly<{ work: Workspace; place: ReturnType<typeof usePlace> }>): ReactNode {
  const { me } = useFirm();
  const { memberName } = useDirectory();
  const { view, layout, section, reload, stamp } = work;
  const go = useCallback(
    (to: VatPlace) => {
      fire(place.go(to));
    },
    [place],
  );
  const { period } = view;
  switch (section) {
    case 'overview':
      return <Overview work={work} onGo={go} />;
    case 'checks':
      return <ChecksPanel view={view} onGo={go} onRetry={reload} />;
    case 'return':
      return (
        <ReturnPanel
          view={view}
          layout={layout}
          editable={isEditable(period, me)}
          onChanged={reload}
        />
      );
    case 'vies':
      return <ViesPanel view={view} />;
    case 'files':
      return <FilesPanel periodId={period.id} stamp={stamp} memberName={memberName} />;
    case 'history':
      return <HistoryPanel periodId={period.id} stamp={stamp} memberName={memberName} />;
    default:
      return null;
  }
}

/** Whose month it is, its state and its last day; the same above every section. */
function MonthHead({ work }: Readonly<{ work: Workspace }>) {
  const { api } = useFirm();
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const { period } = work.view;
  const { entityId, clientId } = period.data;
  const entity = useLoad(() => api.get('entities', entityId), entityId);
  const back = clientTabHref(clientId, 'accounting', entityId);
  return (
    <View style={{ gap: space.sm }} testID="vat-month-head">
      <LinkButton
        align="flex-start"
        testID="vat-month-back"
        label={copyOf('firm.vat.back')}
        onPress={() => {
          router.push(toHref(back));
        }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}>
        {entity.state.status === 'ready' ? (
          <Text variant="answer" testID="vat-month-entity">
            {titleOf(entity.state.data)}
          </Text>
        ) : null}
        <StatusChip status={period.status} />
        <DueText due={work.due} late={isLate(work.due, period.status.key, isoDay(new Date()))} />
      </View>
      {period.data.filedBefore && period.status.key !== 'filed' ? (
        <Text variant="caption" color={colors.warning}>
          {copyOf('firm.vat.filedBefore')}
        </Text>
      ) : null}
    </View>
  );
}

function MonthWorkspace({ work }: Readonly<{ work: Workspace }>) {
  const copyOf = useCopy();
  const { view, section } = work;
  const place = usePlace(work);
  const blockers = checksCount(view);
  const { notice } = place.calls;
  return (
    <View style={{ flex: 1, gap: space.md }}>
      <MonthHead work={work} />
      <SheetTabBar
        label={copyOf('firm.vat.sections')}
        selected={section}
        onSelect={(key) => {
          place.show(parseSection(key));
        }}
        tabs={SECTIONS.map((key) => ({
          key,
          label: copyOf(`firm.vat.section.${key}`),
          ...(key === 'checks' && blockers > 0
            ? {
                badge: {
                  text: String(blockers),
                  spoken: copyOf('firm.vat.blockers', { n: String(blockers) }),
                },
              }
            : {}),
        }))}
      />
      {notice ? <Text accessibilityRole="alert">{copyOf(notice.key)}</Text> : null}
      {isLedger(section) ? (
        <LedgerSection
          key={section}
          work={work}
          ledger={section}
          filter={place.filter}
          onFilter={place.setFilter}
          row={place.row}
          onRow={place.setRow}
        />
      ) : (
        <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
          <SectionBody work={work} place={place} />
        </ScrollView>
      )}
    </View>
  );
}

function MonthBody({
  id,
  section,
  onSection,
}: Readonly<{ id: string; section: VatSection; onSection: (section: VatSection) => void }>) {
  const copyOf = useCopy();
  const { state, reload, stamp } = useMonth(id);
  const title =
    state.status === 'ready'
      ? copyOf('firm.vat.month.title', {
          month: monthLabel(state.data.view.period.data.period),
        })
      : copyOf('firm.vat.title');
  return (
    <FirmFrame title={title}>
      <LoadGate load={state} onRetry={reload}>
        {(data) => (
          <MonthWorkspace work={{ ...data, section, setSection: onSection, reload, stamp }} />
        )}
      </LoadGate>
    </FirmFrame>
  );
}

/** One VAT month of a company (`/firm/vat/<id>`, `?section=`): its ledgers, checks, return, VIES, files and history. */
export function VatMonthScreen(
  props: Readonly<{ id: string; section: VatSection; onSection: (section: VatSection) => void }>,
) {
  return (
    <AccountingGate>
      <MonthBody key={props.id} {...props} />
    </AccountingGate>
  );
}
