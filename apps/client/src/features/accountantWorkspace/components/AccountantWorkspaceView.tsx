import { ActivityIndicator, ScrollView, View, useWindowDimensions } from 'react-native';
import { Card, LinkButton, Screen, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, radius, space } from '../../../theme/tokens';
import { ManagedClients, type ManagedClientsProps } from './ManagedClients';
import type { ListState, SlotsState } from '../hooks/useAccountantWorkspaces';
import {
  type AccountantWorkspace,
  type WorkspaceSlots,
  slotsFull,
  slotsPercent,
  workspaceName,
} from '../model/accountantWorkspace';

export interface AccountantWorkspaceViewProps {
  list: ListState;
  selected: string | null;
  slots: SlotsState;
  /** Null while the flag `accountant.workspace_clients` is off (or no workspace is chosen): no section at all. */
  clients: Omit<ManagedClientsProps, 'wide'> | null;
  season: number;
  onSelect: (id: string) => void;
  onRetryList: () => void;
  onBack: () => void;
}

function Spinner() {
  const { t } = useI18n();
  return <ActivityIndicator accessibilityLabel={t('common.loading')} />;
}

function WorkspaceRow({
  workspace,
  chosen,
  onSelect,
}: {
  workspace: AccountantWorkspace;
  chosen: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const name = workspaceName(workspace, t('workspace.unnamed'));
  const kind = t(workspace.kind === 'solo' ? 'aw.kind.solo' : 'aw.kind.firm');
  return (
    <View
      testID={`aw-workspace-${workspace.id}`}
      style={{ flex: 1, minWidth: 220, gap: space.xs }}
      accessibilityRole="summary"
    >
      <Text variant="answer">{name}</Text>
      <Text color={colors.textSecondary}>{kind}</Text>
      {chosen ? (
        <Text color={colors.textSecondary} testID={`aw-selected-${workspace.id}`}>
          {t('aw.selected')}
        </Text>
      ) : (
        <SecondaryButton
          testID={`aw-select-${workspace.id}`}
          label={t('aw.select')}
          onPress={() => onSelect(workspace.id)}
        />
      )}
    </View>
  );
}

function Workspaces({ props }: { props: AccountantWorkspaceViewProps }) {
  const { t } = useI18n();
  const colors = useColors();
  const { list } = props;
  if (list.status === 'loading') return <Spinner />;
  if (list.status === 'error') {
    return (
      <>
        <Text color={colors.error} accessibilityRole="alert" testID="aw-list-error">
          {t('aw.loadFailed')}
        </Text>
        <LinkButton
          testID="aw-list-retry"
          label={t('common.tryAgain')}
          onPress={props.onRetryList}
        />
      </>
    );
  }
  if (list.items.length === 0) {
    return (
      <Text color={colors.textSecondary} testID="aw-none">
        {t('aw.none')}
      </Text>
    );
  }
  return (
    <View style={{ gap: space.md, flexDirection: 'row', flexWrap: 'wrap' }} testID="aw-workspaces">
      {list.items.map((workspace) => (
        <Card key={workspace.id}>
          <WorkspaceRow
            workspace={workspace}
            chosen={workspace.id === props.selected}
            onSelect={props.onSelect}
          />
        </Card>
      ))}
    </View>
  );
}

function SlotsBar({ slots }: { slots: WorkspaceSlots }) {
  const colors = useColors();
  return (
    <View
      style={{
        height: space.sm,
        borderRadius: radius.pill,
        backgroundColor: colors.border,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${slotsPercent(slots)}%`,
          height: '100%',
          backgroundColor: slotsFull(slots) ? colors.warning : colors.brand,
        }}
      />
    </View>
  );
}

function Slots({ slots, season }: { slots: SlotsState; season: number }) {
  const { t } = useI18n();
  const colors = useColors();
  if (slots.status === 'hidden') return null;
  let body = <Spinner />;
  if (slots.status === 'error') {
    body = (
      <Text color={colors.error} accessibilityRole="alert" testID="aw-slots-error">
        {t('aw.slots.failed')}
      </Text>
    );
  } else if (slots.status === 'ready') {
    const line = fill(t('aw.slots.line'), { used: slots.slots.used, limit: slots.slots.limit });
    body = (
      <>
        <Text variant="answer" testID="aw-slots">
          {line}
        </Text>
        <SlotsBar slots={slots.slots} />
        {slotsFull(slots.slots) ? (
          <Text color={colors.warning} testID="aw-slots-full">
            {t('aw.slots.full')}
          </Text>
        ) : null}
      </>
    );
  }
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="aw-slots-card">
        <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
          {fill(t('aw.slots.title'), { season })}
        </Text>
        {body}
      </View>
    </Card>
  );
}

/** The accountant's workspace area (AC11): workspaces, slots for the season, managed clients. Wide rows from desktop. */
export function AccountantWorkspaceView(props: AccountantWorkspaceViewProps) {
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const wide = width >= breakpoints.desktop;
  return (
    <Screen
      wide={wide}
      footer={<LinkButton testID="aw-back" label={t('aw.back')} onPress={props.onBack} />}
    >
      <ScrollView contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="aw-title">
          {t('aw.title')}
        </Text>
        <Text>{t('aw.intro')}</Text>
        <Workspaces props={props} />
        {props.selected ? <Slots slots={props.slots} season={props.season} /> : null}
        {props.clients && props.selected ? <ManagedClients {...props.clients} wide={wide} /> : null}
      </ScrollView>
    </Screen>
  );
}
