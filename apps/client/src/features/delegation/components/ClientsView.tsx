import { ActivityIndicator, ScrollView, View, useWindowDimensions } from 'react-native';
import { Card, LinkButton, Screen, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, space } from '../../../theme/tokens';
import type { ClientsState } from '../hooks/useClients';
import { type QueueRow, clientRef, daysLeft, workQueue } from '../model/delegation';
import { formatLastDay, joinYears } from '../model/format';

export interface ClientsViewProps {
  state: ClientsState;
  opening: string | null;
  /** Text of a refusal (already translated). */
  error: string | undefined;
  now: Date;
  onOpen: (grantId: string) => void;
  onRetry: () => void;
  onBack: () => void;
}

function EndNote({ row, now }: { row: QueueRow; now: Date }) {
  const { t } = useI18n();
  const colors = useColors();
  if (!row.endsSoon) return null;
  const days = daysLeft(row.client.expiresAt, now) ?? 0;
  return (
    <Text variant="label" color={colors.warning} testID={`client-ends-${row.client.grantId}`}>
      {days === 0
        ? t('accountant.clients.endsToday')
        : fill(t('accountant.clients.endsSoon'), { days })}
    </Text>
  );
}

function ClientCard({
  row,
  now,
  wide,
  props,
}: {
  row: QueueRow;
  now: Date;
  wide: boolean;
  props: ClientsViewProps;
}) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const { client } = row;
  const ref = clientRef(client.clientUserId);
  const mayPrepare = client.scopes.includes('filing:prepare');
  return (
    <Card>
      <View
        testID={`client-${client.grantId}`}
        style={{
          flexDirection: wide ? 'row' : 'column',
          alignItems: wide ? 'center' : 'stretch',
          gap: space.md,
        }}
      >
        <View style={{ flex: 1, gap: space.xs }}>
          <Text variant="answer">{fill(t('accountant.clients.client'), { ref })}</Text>
          <Text>
            {fill(t('accountant.clients.until'), { when: formatLastDay(client.expiresAt, lang) })}
          </Text>
          <Text variant="caption" color={colors.textSecondary}>
            {`${fill(t('accountant.clients.years'), { years: joinYears(client.taxYears) })} · ${
              mayPrepare ? t('accountant.clients.canPrepare') : t('accountant.clients.readOnly')
            }`}
          </Text>
          <EndNote row={row} now={now} />
        </View>
        <SecondaryButton
          testID={`client-open-${client.grantId}`}
          label={
            props.opening === client.grantId ? t('common.loading') : t('accountant.clients.open')
          }
          onPress={() => (props.opening ? undefined : props.onOpen(client.grantId))}
        />
      </View>
    </Card>
  );
}

function Section({
  title,
  rows,
  wide,
  props,
}: {
  title: string;
  rows: QueueRow[];
  wide: boolean;
  props: ClientsViewProps;
}) {
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: space.md }}>
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      {rows.map((row) => (
        <ClientCard key={row.client.grantId} row={row} now={props.now} wide={wide} props={props} />
      ))}
    </View>
  );
}

function Body({ props, wide }: { props: ClientsViewProps; wide: boolean }) {
  const { t } = useI18n();
  const colors = useColors();
  const { state } = props;
  if (state.status === 'loading') {
    return <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />;
  }
  if (state.status === 'error') {
    return (
      <>
        <Text color={colors.error} accessibilityRole="alert" testID="clients-error">
          {t('accountant.clients.loadFailed')}
        </Text>
        <LinkButton testID="clients-retry" label={t('common.tryAgain')} onPress={props.onRetry} />
      </>
    );
  }
  if (state.clients.length === 0) {
    return (
      <Text color={colors.textSecondary} testID="clients-empty">
        {t('accountant.clients.none')}
      </Text>
    );
  }
  const rows = workQueue(state.clients, props.now);
  const queue = rows.filter((r) => r.endsSoon);
  const rest = rows.filter((r) => !r.endsSoon);
  return (
    <>
      <Section title={t('accountant.clients.queue')} rows={queue} wide={wide} props={props} />
      <Section title={t('accountant.clients.all')} rows={rest} wide={wide} props={props} />
    </>
  );
}

/** The accountant's clients and simple work queue (N10): wide rows from the desktop breakpoint, cards on a phone. */
export function ClientsView(props: ClientsViewProps) {
  const { t } = useI18n();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const wide = width >= breakpoints.desktop;
  return (
    <Screen
      wide={wide}
      footer={
        <LinkButton
          testID="clients-back"
          label={t('accountant.clients.home')}
          onPress={props.onBack}
        />
      }
    >
      <ScrollView contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="clients-title">
          {t('accountant.clients.title')}
        </Text>
        <Text>{t('accountant.clients.intro')}</Text>
        {props.error ? (
          <Text color={colors.error} accessibilityRole="alert" testID="clients-failure">
            {props.error}
          </Text>
        ) : null}
        <Body props={props} wide={wide} />
      </ScrollView>
    </Screen>
  );
}
