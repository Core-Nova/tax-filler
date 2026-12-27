import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { useLoad } from '../../../api/query/useLoad';
import { formatDate } from '../../../i18n/dates';
import { type HandBackRow, handBackTargets } from '../model/handBack';
import { titleOf } from '../model/rows';
import { Section } from './FileParts';
import { FirmFrame, LoadGate } from './FirmParts';
import { useOpenRecord } from '../hooks/useOpenRecord';

/** Reads each listed record's title; one that cannot be read keeps a short id (no title is invented). */
function useRows(targets: Pick<HandBackRow, 'type' | 'id'>[]): HandBackRow[] {
  const { api } = useFirm();
  const { lang } = useI18n();
  const [rows, setRows] = useState<HandBackRow[]>([]);
  const key = targets.map((t) => t.id).join(',');
  useEffect(() => {
    let alive = true;
    void Promise.all(
      targets.map((t) =>
        api
          .get(t.type, t.id)
          .then((record) => ({ ...t, title: titleOf(record, lang) }))
          .catch(() => ({ ...t, title: t.id.slice(0, 8) })),
      ),
    ).then((done) => alive && setRows(done));
    return () => {
      alive = false;
    };
    // `key` stands for the list of targets
  }, [api, key, lang]);
  return rows;
}

function Rows({ rows, type, testID }: { rows: HandBackRow[]; type: string; testID: string }) {
  const openRecord = useOpenRecord();
  const copyOf = useCopy();
  const mine = rows.filter((r) => r.type === type);
  if (mine.length === 0) return null;
  return (
    <View testID={testID} style={{ gap: space.xs }} accessibilityRole="list">
      {mine.map((row) => (
        <View key={row.id} accessibilityRole="listitem" style={{ gap: space.xs }}>
          <Text>{row.title}</Text>
          <SecondaryButton
            testID={`hand-back-row-${row.id}`}
            label={copyOf('firm.handBack.open')}
            onPress={() => openRecord(row.type, row.id)}
          />
        </View>
      ))}
    </View>
  );
}

/**
 * "While you were away" in full (AF05): every task and inbox item the cover took, with its title and a way into it, the
 * count of conversations routed to the cover, and the open/done counts. The Today card is the short form.
 */
export function HandBackScreen() {
  const { api } = useFirm();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const router = useRouter();
  const { state, reload } = useLoad(() => api.handBack(), lang);
  return (
    <FirmFrame title={copyOf('firm.handBack.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(answer) => {
          const summary = answer.summary;
          if (!summary) {
            return <Text testID="hand-back-none">{copyOf('firm.handBack.none')}</Text>;
          }
          return (
            <Body
              summary={summary}
              partial={answer.partial.length > 0}
              from={formatDate(summary.from, lang)}
              to={formatDate(summary.to, lang)}
              onInbox={() => router.push('/firm/inbox')}
            />
          );
        }}
      </LoadGate>
    </FirmFrame>
  );
}

function Body({
  summary,
  partial,
  from,
  to,
  onInbox,
}: {
  summary: NonNullable<Parameters<typeof handBackTargets>[0]>;
  partial: boolean;
  from: string;
  to: string;
  onInbox: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const rows = useRows(handBackTargets(summary));
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
    >
      <Text testID="hand-back-period">{copyOf('firm.handBack.period', { from, to })}</Text>
      {partial ? <Text variant="caption">{copyOf('firm.handBack.partial')}</Text> : null}
      <Section
        id="hand-back-tasks-section"
        title={copyOf('firm.handBack.tasksTitle')}
        note={copyOf('firm.handBack.tasks', {
          n: String(summary.taskIds.length),
          open: String(summary.tasksOpen),
        })}
      >
        <Rows rows={rows} type="tasks" testID="hand-back-task-list" />
      </Section>
      <Section
        id="hand-back-items-section"
        title={copyOf('firm.handBack.itemsTitle')}
        note={copyOf('firm.handBack.items', {
          n: String(summary.triageItemIds.length),
          open: String(summary.itemsOpen),
        })}
      >
        <Rows rows={rows} type="triage-items" testID="hand-back-item-list" />
        {summary.threadIds.length > 0 ? (
          <>
            <Text testID="hand-back-threads" color={colors.textSecondary}>
              {copyOf('firm.handBack.threads', { n: String(summary.threadIds.length) })}
            </Text>
            <SecondaryButton
              testID="hand-back-inbox"
              label={copyOf('firm.handBack.openInbox')}
              onPress={onInbox}
            />
          </>
        ) : null}
      </Section>
    </ScrollView>
  );
}
