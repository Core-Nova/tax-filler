import type { FirmClientRail, RecordType } from '@taxfiller/api-types';
import { type ReactNode, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { breakpoints, space } from '../../../theme/tokens';
import { useDirectory } from '../hooks/useDirectory';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import type { Load } from '../../../api/query/useLoad';
import { isPartialPart, moneyText, railActions } from '../model/rail';
import { ChipButton, PartialNote } from './FirmParts';

interface RailProps {
  clientId: string;
  rail: FirmClientRail;
  onRetry: () => void;
  onOpen: (type: RecordType, id: string) => void;
  /** An action that opens a screen. */
  onGo: (href: string) => void;
  /** The "Add a person" action: it works on the client page itself. */
  onPerson: () => void;
  /** The company the page is showing (empty: all); set from the switcher. */
  companyId?: string | undefined;
  /** Shows the page for the chosen company (empty: all); the current view stays. */
  onCompany?: ((id: string) => void) | undefined;
}

function Fact({ label, children, testID }: { label: string; children: ReactNode; testID: string }) {
  const colors = useColors();
  return (
    <View
      testID={testID}
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}
    >
      <Text color={colors.textSecondary}>{label}</Text>
      <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>{children}</View>
    </View>
  );
}

const DASH = '—';

const nameOf = (directory: ReturnType<typeof useDirectory>, id: string | null | undefined) =>
  id ? directory.memberName(id) : DASH;

/** Lead, backup, AML, risk, fee, money owed and the year since, as the rail shows them. */
function Facts({ rail }: { rail: FirmClientRail }) {
  const copyOf = useCopy();
  const colors = useColors();
  const directory = useDirectory();
  const aml = rail.aml;
  const risky = rail.risk === 'high' || rail.owed?.overdue;
  return (
    <View style={{ gap: space.sm }}>
      <Fact label={copyOf('firm.rail.lead')} testID="rail-lead">
        <Text>{nameOf(directory, rail.leadId)}</Text>
      </Fact>
      <Fact label={copyOf('firm.rail.backup')} testID="rail-backup">
        <Text>{nameOf(directory, rail.backupId)}</Text>
      </Fact>
      <Fact label={copyOf('firm.rail.aml')} testID="rail-aml">
        <Text>{aml ? (aml.statusLabel ?? copyOf(`firm.rail.amlStatus.${aml.status}`)) : DASH}</Text>
      </Fact>
      <Fact label={copyOf('firm.rail.risk')} testID="rail-risk">
        <Text color={rail.risk === 'high' ? colors.warning : colors.text}>
          {rail.risk ? copyOf(`firm.rail.riskLevel.${rail.risk}`) : DASH}
        </Text>
      </Fact>
      <Fact label={copyOf('firm.rail.fee')} testID="rail-fee">
        <Text>
          {rail.fee ? copyOf('firm.rail.perPeriod', { amount: moneyText(rail.fee) }) : DASH}
        </Text>
      </Fact>
      <Fact label={copyOf('firm.rail.owed')} testID="rail-owed">
        <Text color={risky && rail.owed?.overdue ? colors.warning : colors.text}>
          {rail.owed && rail.owed.invoices > 0 ? moneyText(rail.owed) : DASH}
          {rail.owed?.overdue ? ` · ${copyOf('firm.rail.overdue')}` : ''}
        </Text>
      </Fact>
      {rail.since ? (
        <Fact label={copyOf('firm.rail.since')} testID="rail-since">
          <Text>{String(rail.since)}</Text>
        </Fact>
      ) : null}
    </View>
  );
}

/** Switches the page between the companies and people of the group; absent when the group has only one. */
function CompanySwitcher({
  rail,
  companyId,
  onCompany,
}: Pick<RailProps, 'rail' | 'companyId' | 'onCompany'>) {
  const copyOf = useCopy();
  const colors = useColors();
  const companies = rail.companies ?? [];
  if (companies.length < 2 || !onCompany) return null;
  return (
    <View
      testID="rail-companies"
      accessibilityRole="tablist"
      accessibilityLabel={copyOf('firm.rail.switchCompany')}
      style={{ gap: space.xs }}
    >
      <Text color={colors.textSecondary}>{copyOf('firm.rail.company')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID="rail-company-none"
          label={copyOf('firm.file.allEntities')}
          selected={!companyId}
          role="tab"
          onPress={() => onCompany('')}
        />
        {companies.map((c) => (
          <ChipButton
            key={c.id}
            testID={`rail-company-${c.id}`}
            label={c.name}
            accessibilityLabel={copyOf('firm.rail.companyOption', {
              name: c.name,
              kind: copyOf(`firm.rail.kind.${c.kind}`),
            })}
            selected={companyId === c.id}
            role="tab"
            onPress={() => onCompany(c.id)}
          />
        ))}
      </View>
    </View>
  );
}

/** The next open jobs of the client, each opening its record. */
function NextUp({ rail, onOpen }: Pick<RailProps, 'rail' | 'onOpen'>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (rail.next.length === 0) {
    return <Text color={colors.textSecondary}>{copyOf('firm.rail.noWork')}</Text>;
  }
  return (
    <View style={{ gap: space.xs }}>
      {rail.next.map((job) => (
        <View
          key={job.id}
          testID={`rail-next-${job.id}`}
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}
        >
          <ChipButton
            label={job.title}
            onPress={() => onOpen('jobs', job.id)}
            testID={`rail-open-${job.id}`}
          />
          <Text color={colors.textSecondary}>{job.due ?? job.stateLabel ?? ''}</Text>
        </View>
      ))}
    </View>
  );
}

function QuickActions({ clientId, rail, onGo, onPerson }: RailProps) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const actions = railActions(me, clientId, rail.status);
  if (actions.length === 0) {
    return <Text color={colors.textSecondary}>{copyOf('firm.rail.noActions')}</Text>;
  }
  return (
    <View style={{ gap: space.xs, alignItems: 'flex-start' }} testID="rail-actions">
      {actions.map((a) => (
        <ChipButton
          key={a.key}
          testID={`rail-action-${a.key}`}
          label={copyOf(a.label)}
          onPress={() => (a.href ? onGo(a.href) : onPerson())}
        />
      ))}
    </View>
  );
}

function Titled({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={id}>
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {title}
        </Text>
        {children}
      </View>
    </Card>
  );
}

/** The body of the rail: one "try again" when a part failed, the facts, the next work and, optionally, the actions. */
function RailBody(props: RailProps & { withActions: boolean }) {
  const copyOf = useCopy();
  const { rail, onRetry } = props;
  return (
    <>
      <Titled id="rail-glance" title={copyOf('firm.rail.glance')}>
        {(rail.partial?.length ?? 0) > 0 ? <PartialNote name="rail" onRetry={onRetry} /> : null}
        <CompanySwitcher rail={rail} companyId={props.companyId} onCompany={props.onCompany} />
        <Facts rail={rail} />
      </Titled>
      <Titled id="rail-next" title={copyOf('firm.rail.next')}>
        {isPartialPart(rail, 'next') ? (
          <Text>{DASH}</Text>
        ) : (
          <NextUp rail={rail} onOpen={props.onOpen} />
        )}
      </Titled>
      {props.withActions ? (
        <Titled id="rail-quick" title={copyOf('firm.rail.quick')}>
          <QuickActions {...props} />
        </Titled>
      ) : null}
    </>
  );
}

/** On a phone: one summary card above the tabs; the quick actions open from it. */
function SummaryCard(props: RailProps) {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.md }} testID="rail-card">
      <RailBody {...props} withActions={false} />
      <ChipButton
        testID="rail-actions-toggle"
        label={copyOf(open ? 'firm.rail.hideActions' : 'firm.rail.showActions')}
        selected={open}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <Titled id="rail-quick" title={copyOf('firm.rail.quick')}>
          <QuickActions {...props} />
        </Titled>
      ) : null}
    </View>
  );
}

/** Whether the page is wide enough for the rail beside the content (a phone or a narrow window gets the card above). */
export function useRailBeside(): boolean {
  const { width } = useWindowDimensions();
  return width >= breakpoints.desktop;
}

/** The rail of a loaded client page: beside the content on a wide screen, a summary card on a phone. */
export function ClientRail({
  load,
  ...props
}: Omit<RailProps, 'rail'> & { load: Load<FirmClientRail>; beside: boolean }) {
  const { beside, ...rest } = props;
  if (load.status === 'loading') return null;
  if (load.status === 'error') {
    return (
      <View testID="rail-failed">
        <PartialNote name="rail" onRetry={props.onRetry} />
      </View>
    );
  }
  const full = { ...rest, rail: load.data };
  return beside ? (
    <View style={{ gap: space.md }} testID="rail-side">
      <RailBody {...full} withActions />
    </View>
  ) : (
    <SummaryCard {...full} />
  );
}
