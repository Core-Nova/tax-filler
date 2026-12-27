import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Tap, Text } from '../../../../components/ui';
import { isoDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { Section } from '../../components/FileParts';
import { ChipButton, FirmFrame, LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { useDirectory } from '../../hooks/useDirectory';
import { clientTabHref } from '../../model/clientTabs';
import { can } from '../../model/more';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire, useVatCalls } from '../hooks/useVatCalls';
import { isLate, monthLabel, shiftMonth } from '../model/months';
import type { AccountingSettings, VatFirmMonth, VatFirmMonthRow } from '../model/types';
import { AccountingGate } from './AccountingGate';
import { monthHref } from './VatMonthsCard';
import { DueText, Remark, VatNoticeLine } from './VatParts';

const GROUPS = ['none', 'open', 'checked', 'approved', 'closed', 'filed'] as const;
type Group = (typeof GROUPS)[number];

/** The step a month is at; a company nobody has opened the month for comes first. */
const groupOf = (row: VatFirmMonthRow): Group =>
  GROUPS.find((g) => g === row.status?.key) ?? 'none';

/** One company of the month: its name, client and state; pressed, it opens the month or the page where it is opened. */
function CompanyRow({
  row,
  clientName,
  onOpen,
}: Readonly<{ row: VatFirmMonthRow; clientName: string; onOpen: (href: string) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const name = row.entityName ?? row.vatNumber ?? copyOf('firm.vat.firm.noName');
  return (
    <Tap
      testID={`vat-firm-row-${row.entityId}`}
      accessibilityRole="link"
      onPress={() => {
        onOpen(
          row.periodId
            ? monthHref(row.periodId)
            : clientTabHref(row.clientId, 'accounting', row.entityId),
        );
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
        <Text variant="label" color={colors.brand}>{`${name} `}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {`${[clientName, row.vatNumber].filter(Boolean).join(' · ')} `}
        </Text>
      </View>
      {row.status ? (
        <StatusChip status={row.status} />
      ) : (
        <Text variant="label" color={colors.warning}>
          {copyOf('firm.vat.firm.notOpened')}
        </Text>
      )}
    </Tap>
  );
}

const rowKey = (row: VatFirmMonthRow) => row.entityId;

/** How many companies are at each step, as filters. */
function Steps({
  rows,
  chosen,
  onChoose,
}: Readonly<{ rows: VatFirmMonthRow[]; chosen: Group | ''; onChoose: (g: Group | '') => void }>) {
  const copyOf = useCopy();
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel={copyOf('firm.vat.filter.title')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
    >
      {GROUPS.map((group) => (
        <ChipButton
          key={group}
          testID={`vat-firm-step-${group}`}
          label={copyOf(`firm.vat.firm.step.${group}`, {
            n: String(rows.filter((r) => groupOf(r) === group).length),
          })}
          selected={chosen === group}
          onPress={() => {
            onChoose(chosen === group ? '' : group);
          }}
        />
      ))}
    </View>
  );
}

function CompanyList({ month }: Readonly<{ month: VatFirmMonth }>) {
  const copyOf = useCopy();
  const router = useRouter();
  const { clients } = useDirectory();
  const [chosen, setChosen] = useState<Group | ''>('');
  const names = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients]);
  const rows = chosen === '' ? month.items : month.items.filter((r) => groupOf(r) === chosen);
  const open = useCallback(
    (href: string) => {
      router.push(toHref(href));
    },
    [router],
  );
  return (
    <View style={{ flex: 1, gap: space.md }}>
      <Steps rows={month.items} chosen={chosen} onChoose={setChosen} />
      <Text variant="caption" testID="vat-firm-no-amounts">
        {copyOf('firm.vat.firm.noAmounts')}
      </Text>
      {month.truncated ? (
        <Remark tone="warning" testID="vat-firm-truncated">
          <Text variant="label">{copyOf('firm.vat.firm.truncated')}</Text>
        </Remark>
      ) : null}
      <FlatList
        style={{ flex: 1 }}
        testID="vat-firm-list"
        data={rows}
        keyExtractor={rowKey}
        renderItem={({ item }) => (
          <CompanyRow row={item} clientName={names.get(item.clientId) ?? ''} onOpen={open} />
        )}
        ListEmptyComponent={
          <Text testID="vat-firm-empty">
            {copyOf(chosen === '' ? 'firm.vat.firm.empty' : 'firm.vat.empty.filtered')}
          </Text>
        }
        ListFooterComponent={<ApprovalSetting />}
      />
    </View>
  );
}

/** Whether a close needs an approval by a second person: the firm's own choice, made by who manages the firm. */
function SettingRow({
  settings,
  onSaved,
}: Readonly<{ settings: AccountingSettings; onSaved: () => void }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const calls = useVatCalls();
  const { run } = calls;
  const { version, requireApproval } = settings;
  const save = useCallback(async () => {
    const done = await run(() => api.saveSettings(version, !requireApproval));
    if (done) onSaved();
  }, [run, api, version, requireApproval, onSaved]);
  return (
    <>
      <ChipButton
        testID="vat-require-approval"
        label={copyOf(requireApproval ? 'firm.vat.settings.on' : 'firm.vat.settings.off')}
        selected={requireApproval}
        disabled={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <VatNoticeLine notice={calls.notice} onReload={onSaved} testID="vat-settings-notice" />
    </>
  );
}

function ApprovalSetting() {
  const { me } = useFirm();
  return can(me, 'firm.manage') ? <ApprovalCard /> : null;
}

function ApprovalCard() {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.settings());
  return (
    <View style={{ paddingTop: space.lg }}>
      <Section
        id="vat-settings"
        title={copyOf('firm.vat.settings.title')}
        note={copyOf('firm.vat.settings.note')}
      >
        <LoadGate load={state} onRetry={reload}>
          {(settings) => <SettingRow settings={settings} onSaved={reload} />}
        </LoadGate>
      </Section>
    </View>
  );
}

function FirmMonth({
  month,
  onMonth,
}: Readonly<{ month: string; onMonth: (month: string) => void }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.firmMonth(month), `${lang}:${month}`);
  const allFiled =
    state.status === 'ready' && state.data.items.every((r) => r.status?.key === 'filed');
  const due = state.status === 'ready' ? state.data.due : null;
  return (
    <FirmFrame
      title={copyOf('firm.vat.month.title', { month: monthLabel(month) })}
      header={
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}
        >
          <LinkButton
            testID="vat-firm-before"
            label={copyOf('firm.vat.firm.before')}
            onPress={() => {
              onMonth(shiftMonth(month, -1));
            }}
          />
          <LinkButton
            testID="vat-firm-after"
            label={copyOf('firm.vat.firm.after')}
            onPress={() => {
              onMonth(shiftMonth(month, 1));
            }}
          />
          {state.status === 'ready' ? (
            <DueText due={due} late={isLate(due, allFiled ? 'filed' : null, isoDay(new Date()))} />
          ) : null}
        </View>
      }
    >
      <LoadGate load={state} onRetry={reload}>
        {(data) => <CompanyList month={data} />}
      </LoadGate>
    </FirmFrame>
  );
}

/** `/firm/vat`: one VAT month across the clients of the firm, with the state of every company registered in it. */
export function VatFirmScreen(
  props: Readonly<{ month: string; onMonth: (month: string) => void }>,
) {
  return (
    <AccountingGate>
      <FirmMonth {...props} />
    </AccountingGate>
  );
}
