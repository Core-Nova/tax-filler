import type { BffFirmApi } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { type ReactElement, type ReactNode, useCallback, useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { LinkButton, Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { ChipButton } from '../../components/FirmParts';
import { useDirectory } from '../../hooks/useDirectory';
import { shiftMonth } from '../model/months';
import type { Scope } from '../model/scope';
import { Remark } from './Parts';

const GROUPS = ['none', 'open', 'checked', 'approved', 'closed', 'filed'] as const;
type Group = (typeof GROUPS)[number];

/** One company in the month of the firm, the same for VAT and payroll. */
export interface CompanyMonth {
  entityId: string;
  clientId: string;
  name: string;
  /** A second thing to know it by, such as its number; may be empty. */
  detail: string;
  status: BffFirmApi.components['schemas']['Status'] | null;
  /** Its month, or the page where the month is opened. */
  href: string;
}

/** The step a month is at; a company nobody has opened the month for comes first. */
const groupOf = (row: CompanyMonth): Group => GROUPS.find((g) => g === row.status?.key) ?? 'none';

const rowKey = (row: CompanyMonth) => row.entityId;

/** One company of the month: its name, client and state; pressed, it opens the month or the page where it is opened. */
function CompanyRow({
  scope,
  row,
  clientName,
  onOpen,
}: Readonly<{
  scope: Scope;
  row: CompanyMonth;
  clientName: string;
  onOpen: (href: string) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Tap
      testID={`${scope}-firm-row-${row.entityId}`}
      accessibilityRole="link"
      onPress={() => {
        onOpen(row.href);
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
        <Text variant="label" color={colors.brand}>{`${row.name} `}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {`${[clientName, row.detail].filter(Boolean).join(' · ')} `}
        </Text>
      </View>
      {row.status ? (
        <StatusChip status={row.status} />
      ) : (
        <Text variant="label" color={colors.warning}>
          {copyOf(`firm.${scope}.firm.notOpened`)}
        </Text>
      )}
    </Tap>
  );
}

/** How many companies are at each step, as filters. */
function Steps({
  scope,
  rows,
  chosen,
  onChoose,
}: Readonly<{
  scope: Scope;
  rows: CompanyMonth[];
  chosen: Group | '';
  onChoose: (g: Group | '') => void;
}>) {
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
          testID={`${scope}-firm-step-${group}`}
          label={copyOf(`firm.${scope}.firm.step.${group}`, {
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

/** The companies of one month with a filter per step. State only: no amounts and no errors of a client. */
export function CompanyMonths({
  scope,
  rows,
  truncated,
  footer,
}: Readonly<{
  scope: Scope;
  rows: CompanyMonth[];
  truncated: boolean;
  footer?: ReactElement;
}>) {
  const copyOf = useCopy();
  const router = useRouter();
  const { clients } = useDirectory();
  const [chosen, setChosen] = useState<Group | ''>('');
  const names = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients]);
  const shown = chosen === '' ? rows : rows.filter((r) => groupOf(r) === chosen);
  const open = useCallback(
    (href: string) => {
      router.push(toHref(href));
    },
    [router],
  );
  return (
    <View style={{ flex: 1, gap: space.md }}>
      <Steps scope={scope} rows={rows} chosen={chosen} onChoose={setChosen} />
      <Text variant="caption" testID={`${scope}-firm-no-amounts`}>
        {copyOf(`firm.${scope}.firm.noAmounts`)}
      </Text>
      {truncated ? (
        <Remark tone="warning" testID={`${scope}-firm-truncated`}>
          <Text variant="label">{copyOf('firm.vat.firm.truncated')}</Text>
        </Remark>
      ) : null}
      <FlatList
        style={{ flex: 1 }}
        testID={`${scope}-firm-list`}
        data={shown}
        keyExtractor={rowKey}
        renderItem={({ item }) => (
          <CompanyRow
            scope={scope}
            row={item}
            clientName={names.get(item.clientId) ?? ''}
            onOpen={open}
          />
        )}
        ListEmptyComponent={
          <Text testID={`${scope}-firm-empty`}>
            {copyOf(chosen === '' ? `firm.${scope}.firm.empty` : 'firm.vat.empty.filtered')}
          </Text>
        }
        {...(footer ? { ListFooterComponent: footer } : {})}
      />
    </View>
  );
}

/** The months before and after, and what there is to say about this one (its last days). */
export function MonthSwitch({
  scope,
  month,
  onMonth,
  children,
}: Readonly<{
  scope: Scope;
  month: string;
  onMonth: (month: string) => void;
  children?: ReactNode;
}>) {
  const copyOf = useCopy();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}>
      <LinkButton
        testID={`${scope}-firm-before`}
        label={copyOf('firm.vat.firm.before')}
        onPress={() => {
          onMonth(shiftMonth(month, -1));
        }}
      />
      <LinkButton
        testID={`${scope}-firm-after`}
        label={copyOf('firm.vat.firm.after')}
        onPress={() => {
          onMonth(shiftMonth(month, 1));
        }}
      />
      {children}
    </View>
  );
}
