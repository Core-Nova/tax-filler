import type { CaseTimeline, TimelineEntry } from '@taxfiller/api-types';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import {
  Card,
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Tap,
  Text,
} from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import { formatWhen } from '../../account/model/format';
import type { Load } from '../../finish/hooks/useCaseData';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import type { CompareState, RestoreState } from '../hooks/useHistory';
import { type VersionPoint, kindKey, roleKey } from '../model/history';
import { VersionDiffView } from './VersionDiffView';

export interface HistoryViewProps {
  load: Load<CaseTimeline>;
  points: VersionPoint[];
  picked: number[];
  comparison: CompareState;
  /** The version "Restore" brings back; none when restoring is not possible. */
  target: number | undefined;
  restore: RestoreState;
  onRetry: () => void;
  onRetryCompare: () => void;
  onToggle: (version: number) => void;
  onAskRestore: () => void;
  onCancelRestore: () => void;
  onConfirmRestore: () => void;
  onBack: () => void;
}

function EntryLine({ entry }: { entry: TimelineEntry }) {
  const { t } = useI18n();
  const colors = useColors();
  const status =
    entry.kind === 'status_changed' && entry.statusTo
      ? `: ${t(`history.status.${entry.statusTo}` as MessageKey) ?? entry.statusTo}`
      : '';
  return (
    <Text variant="caption" color={colors.textSecondary} testID={`entry-${entry.seq}`}>
      {`${t(kindKey(entry.kind) as MessageKey)}${status} · ${t(roleKey(entry.actorRole) as MessageKey)}`}
    </Text>
  );
}

function PointRow(props: {
  point: VersionPoint;
  current: number;
  picked: boolean;
  onToggle: () => void;
}) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const { point } = props;
  const title =
    point.version === 0 ? t('history.start') : fill(t('history.version'), { n: point.version });
  const now = point.version === props.current ? ` (${t('history.current')})` : '';
  return (
    <Tap
      testID={`point-${point.version}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: props.picked }}
      aria-checked={props.picked}
      accessibilityLabel={`${title}${now}`}
      onPress={props.onToggle}
      style={{
        borderWidth: 2,
        borderColor: props.picked ? colors.brand : colors.border,
        borderRadius: radius.tile,
        padding: space.md,
        gap: space.xs,
      }}
    >
      <Text variant="answer">{`${props.picked ? '☑' : '☐'} ${title}${now}`}</Text>
      {point.at ? (
        <Text variant="caption" color={colors.textSecondary}>
          {formatWhen(point.at, lang)}
        </Text>
      ) : null}
      {point.entries.map((e) => (
        <EntryLine key={e.seq} entry={e} />
      ))}
    </Tap>
  );
}

function RestorePanel({ props }: { props: HistoryViewProps }) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const { restore, target } = props;
  if (restore.status === 'confirm' || restore.status === 'busy') {
    const n = restore.version;
    return (
      <Card>
        <View testID="restore-confirm" style={{ gap: space.sm }}>
          <Text variant="question" accessibilityRole="header">
            {fill(t('history.restoreConfirmTitle'), { n })}
          </Text>
          <Text>{fill(t('history.restoreConfirmText'), { n })}</Text>
          <PrimaryButton
            testID="restore-yes"
            label={t('history.restoreYes')}
            disabled={restore.status === 'busy'}
            onPress={props.onConfirmRestore}
          />
          <SecondaryButton
            testID="restore-no"
            label={t('history.restoreNo')}
            onPress={props.onCancelRestore}
          />
        </View>
      </Card>
    );
  }
  return (
    <>
      {restore.status === 'done' ? (
        <Text accessibilityRole="alert" testID="restore-done">
          {fill(t('history.restored'), { n: restore.version, count: restore.changed })}
        </Text>
      ) : null}
      {restore.status === 'error' ? (
        <Text color={colors.error} accessibilityRole="alert" testID="restore-error">
          {errorText(restore.code)}
        </Text>
      ) : null}
      {target !== undefined ? (
        <SecondaryButton
          testID="restore"
          label={fill(t('history.restore'), { n: target })}
          onPress={props.onAskRestore}
        />
      ) : null}
    </>
  );
}

function Timeline({ props, timeline }: { props: HistoryViewProps; timeline: CaseTimeline }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <>
      {!timeline.complete ? (
        <Text color={colors.textSecondary} testID="history-incomplete">
          {t('history.incomplete')}
        </Text>
      ) : null}
      <VersionDiffView state={props.comparison} onRetry={props.onRetryCompare} />
      <RestorePanel props={props} />
      {timeline.entries.length === 0 ? (
        <Text color={colors.textSecondary} testID="history-empty">
          {t('history.empty')}
        </Text>
      ) : null}
      {props.points.map((p) => (
        <PointRow
          key={p.version}
          point={p}
          current={timeline.caseVersion}
          picked={props.picked.includes(p.version)}
          onToggle={() => props.onToggle(p.version)}
        />
      ))}
    </>
  );
}

/** History of changes (PV19): pick two versions, see what differs, restore the earlier one. Separate from the route for tests. */
export function HistoryView(props: HistoryViewProps) {
  const { t } = useI18n();
  const colors = useColors();
  const { load } = props;
  return (
    <Screen
      footer={<LinkButton testID="history-back" label={t('history.back')} onPress={props.onBack} />}
    >
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="history-title">
          {t('history.title')}
        </Text>
        <Text>{t('history.intro')}</Text>
        {load.status === 'loading' ? (
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        ) : null}
        {load.status === 'error' ? (
          <>
            <Text color={colors.error} accessibilityRole="alert" testID="history-error">
              {t('history.loadFailed')}
            </Text>
            <LinkButton
              testID="history-retry"
              label={t('common.tryAgain')}
              onPress={props.onRetry}
            />
          </>
        ) : null}
        {load.status === 'ready' ? <Timeline props={props} timeline={load.data} /> : null}
      </ScrollView>
    </Screen>
  );
}
