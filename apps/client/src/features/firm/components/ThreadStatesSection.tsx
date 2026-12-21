import type { RecordEnvelope } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useThreadStates } from '../hooks/useThreadStates';
import { formatDate, formatTime } from '../../../i18n/dates';
import { threadOf } from '../model/inbox';
import { sizeLabel } from '../model/threadStates';
import { Section } from './FileParts';
import { ChipButton } from './FirmParts';
import { useOpenRecord } from '../hooks/useOpenRecord';

/**
 * The state of the conversation thread of an inbox item (AF13, flag `firm.thread_states`): who owes the next answer
 * and by when, unread for me with a mark read or unread button, the entity tags as chips, and the attachments as links
 * to the filed documents. Shows nothing while the firm's thread states are off.
 */
export function ThreadStatesSection({ item }: Readonly<{ item: RecordEnvelope }>) {
  const clientId = (item.data as { clientId?: string }).clientId;
  return <ThreadStatesView threadId={threadOf(item)} clientId={clientId} />;
}

/** The same states for a thread named by id (the inbox pane of a deep link). */
export function ThreadStatesView({
  threadId,
  clientId,
}: Readonly<{
  threadId: string | undefined;
  clientId: string | undefined;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const openRecord = useOpenRecord();
  const view = useThreadStates(threadId, clientId);
  const { states } = view;
  if (!states) return null;
  const due = states.replyDueAt
    ? `${formatDate(states.replyDueAt, lang)} ${formatTime(states.replyDueAt)}`
    : null;
  return (
    <Section id="thread-states" title={copyOf('firm.thread.title')}>
      {states.waiting ? (
        <Text
          testID="thread-waiting"
          color={states.overdue ? colors.error : colors.textSecondary}
          accessibilityRole={states.overdue ? 'alert' : undefined}
        >
          {copyOf(`firm.thread.waiting.${states.waiting}`)}
          {due && states.waiting === 'us'
            ? ` ${copyOf(states.overdue ? 'firm.thread.overdue' : 'firm.thread.due', { when: due })}`
            : ''}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text testID="thread-unread">
          {states.unreadForMe > 0
            ? copyOf('firm.thread.unread', { n: String(states.unreadForMe) })
            : copyOf('firm.thread.read')}
        </Text>
        <ChipButton
          testID={states.unreadForMe > 0 ? 'thread-mark-read' : 'thread-mark-unread'}
          label={copyOf(states.unreadForMe > 0 ? 'firm.thread.markRead' : 'firm.thread.markUnread')}
          disabled={view.busy}
          onPress={() => view.markRead(states.unreadForMe > 0)}
        />
      </View>
      {view.entities.length > 0 ? (
        <View style={{ gap: space.xs }} testID="thread-entities">
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.thread.entities')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {view.entities.map((entity) => (
              <ChipButton
                key={entity.id}
                testID={`thread-entity-${entity.id}`}
                label={entity.name}
                selected={states.entityIds.includes(entity.id)}
                disabled={view.busy}
                onPress={() => view.toggleEntity(entity.id)}
              />
            ))}
          </View>
        </View>
      ) : null}
      {view.attachments.length > 0 ? (
        <View style={{ gap: space.xs }} testID="thread-attachments">
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.thread.attachments')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {view.attachments.map((a, i) => {
              const label =
                `${a.mimeType.split('/').pop()?.toUpperCase() ?? ''} ${sizeLabel(a.sizeBytes)}`.trim();
              return a.documentId ? (
                <ChipButton
                  key={a.documentId}
                  testID={`thread-attachment-${a.documentId}`}
                  label={label}
                  onPress={() => openRecord('files', String(a.documentId))}
                />
              ) : (
                <Text key={`n${i}`} color={colors.textSecondary} testID="thread-attachment-unfiled">
                  {`${label} (${copyOf('firm.thread.notFiled')})`}
                </Text>
              );
            })}
          </View>
        </View>
      ) : null}
      {states.attachmentsPending > 0 ? (
        <Text color={colors.textSecondary} testID="thread-attachments-pending">
          {copyOf('firm.thread.pending', { n: String(states.attachmentsPending) })}
        </Text>
      ) : null}
      {view.failed ? (
        <Text color={colors.error} accessibilityRole="alert" testID="thread-failed">
          {copyOf('firm.thread.failed')}
        </Text>
      ) : null}
    </Section>
  );
}
