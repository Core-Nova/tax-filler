import type { RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useFirm } from '../hooks/FirmProvider';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useComments } from '../hooks/useJobReview';
import { useCannedReplies, useInboxSettings, useItemTools } from '../hooks/useInboxTools';
import { formatDate, formatTime } from '../../../i18n/dates';
import {
  SNOOZE_CHOICES,
  clockOf,
  fillCanned,
  isFiled,
  itemRef,
  offers,
  snoozeDay,
  snoozeFromDate,
  sofiaMorning,
  threadOf,
} from '../model/inbox';
import { Section } from './FileParts';
import { ChipButton } from './FirmParts';
import { CommentsCard } from './JobReview';
import { ThreadStatesSection } from './ThreadStatesSection';

function ClockLine({ item }: { item: RecordEnvelope }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const clock = clockOf(item);
  if (clock.replied) return <Text testID="inbox-clock">{copyOf('firm.inbox.clock.replied')}</Text>;
  if (!clock.due) return null;
  const when = `${formatDate(clock.due, lang)} ${formatTime(clock.due)}`;
  return (
    <Text
      testID="inbox-clock"
      color={clock.overdue ? colors.error : colors.textSecondary}
      accessibilityRole={clock.overdue ? 'alert' : undefined}
    >
      {copyOf(clock.overdue ? 'firm.inbox.clock.overdue' : 'firm.inbox.clock.due', { when })}
    </Text>
  );
}

function SnoozePicker({ onPick, busy }: { onPick: (until: string) => void; busy: boolean }) {
  const copyOf = useCopy();
  const [custom, setCustom] = useState('');
  const [wrong, setWrong] = useState(false);
  return (
    <View style={{ gap: space.sm }} testID="snooze-picker">
      <Text variant="label">{copyOf('firm.inbox.snooze.title')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {SNOOZE_CHOICES.map((choice) => (
          <ChipButton
            key={choice}
            testID={`snooze-${choice}`}
            label={copyOf(`firm.inbox.snooze.${choice}`)}
            disabled={busy}
            onPress={() => onPick(sofiaMorning(snoozeDay(choice, new Date())))}
          />
        ))}
      </View>
      <Field
        testID="snooze-date"
        label={copyOf('firm.inbox.snooze.date')}
        hint={copyOf('firm.inbox.snooze.dateHint')}
        value={custom}
        onChangeText={(v) => {
          setCustom(v);
          setWrong(false);
        }}
        error={wrong ? copyOf('firm.inbox.snooze.dateWrong') : undefined}
        autoCapitalize="none"
        maxLength={10}
      />
      <ChipButton
        testID="snooze-custom"
        label={copyOf('firm.inbox.snooze.customGo')}
        disabled={busy || custom === ''}
        onPress={() => {
          const until = snoozeFromDate(custom, new Date());
          if (until) onPick(until);
          else setWrong(true);
        }}
      />
    </View>
  );
}

function ReplyComposer({
  item,
  busy,
  onSend,
}: {
  item: RecordEnvelope;
  busy: boolean;
  onSend: (threadId: string, body: string) => Promise<boolean>;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const directory = useDirectory();
  const canned = useCannedReplies(true);
  const [text, setText] = useState('');
  const threadId = threadOf(item);
  const clientId = (item.data as { clientId?: string }).clientId;
  if (!threadId) return null;
  if (!isFiled(item)) {
    return (
      <Text color={colors.textSecondary} testID="reply-needs-client">
        {copyOf('firm.inbox.reply.needsClient')}
      </Text>
    );
  }
  const clientName = clientId ? directory.clients.find((c) => c.id === clientId)?.name : undefined;
  return (
    <View style={{ gap: space.sm }} testID="reply-composer">
      <Text variant="label">{copyOf('firm.inbox.reply.title')}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.inbox.reply.visible')}
      </Text>
      {(canned.data ?? []).length > 0 ? (
        <View style={{ gap: space.xs }} testID="canned-picker">
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.inbox.canned.title')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {(canned.data ?? []).map((reply) => (
              <ChipButton
                key={reply.id}
                testID={`canned-${reply.id}`}
                label={reply.name}
                onPress={() => setText(fillCanned(reply.body, clientName))}
              />
            ))}
          </View>
        </View>
      ) : null}
      <Field
        testID="reply-input"
        label={copyOf('firm.inbox.reply.label')}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={5000}
      />
      <PrimaryButton
        testID="reply-send"
        label={copyOf('firm.inbox.reply.send')}
        loading={busy}
        disabled={text.trim() === ''}
        onPress={() => void onSend(threadId, text.trim()).then((sent) => sent && setText(''))}
      />
    </View>
  );
}

/**
 * The tools of one triage item (AF37): its first-reply time, who has it, waiting on the client, a snooze date, a reply
 * with the firm's canned replies and the internal notes. Notes are the team's comment thread of the item: marked
 * internal on screen and never delivered to the client. Everything but the notes shows only while the firm's inbox tools
 * are on.
 */
export function InboxToolsSection({
  item,
  onReload,
}: {
  item: RecordEnvelope;
  onReload: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const directory = useDirectory();
  const { tools } = useInboxSettings();
  const itemTools = useItemTools(item, onReload);
  const notes = useComments(item.id, directory.people, itemRef(item.id));
  useLiveRefresh(notes.reload, ['triage-item'], (event) => event.id === item.id);
  const open = item.status.key !== 'done';
  return (
    <View style={{ gap: space.lg }} testID="inbox-tools">
      {tools ? (
        <Section id="inbox-item-tools" title={copyOf('firm.inbox.tools.title')}>
          <ClockLine item={item} />
          {itemTools.notice ? (
            <Text color={colors.error} accessibilityRole="alert" testID="inbox-tools-notice">
              {copyOf(`firm.inbox.tools.${itemTools.notice}`)}
            </Text>
          ) : null}
          {open ? (
            <>
              <Text variant="label">{copyOf('firm.inbox.assign.title')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {directory.people
                  .filter((p) => !directory.inactive.has(p.id))
                  .map((p) => (
                    <ChipButton
                      key={p.id}
                      testID={`assign-to-${p.id}`}
                      label={p.id === me.memberId ? copyOf('firm.inbox.assign.me') : p.name}
                      disabled={itemTools.busy}
                      onPress={() => void itemTools.run('assign', { assigneeId: p.id })}
                    />
                  ))}
              </View>
              {offers(item, 'wait') ? (
                <ChipButton
                  testID="item-wait"
                  label={copyOf('firm.inbox.action.wait')}
                  disabled={itemTools.busy}
                  onPress={() => void itemTools.run('wait')}
                />
              ) : null}
              {offers(item, 'snooze') ? (
                <SnoozePicker
                  busy={itemTools.busy}
                  onPick={(until) => void itemTools.run('snooze', { until })}
                />
              ) : null}
              <ReplyComposer item={item} busy={itemTools.busy} onSend={itemTools.reply} />
            </>
          ) : null}
        </Section>
      ) : null}
      <ThreadStatesSection item={item} />
      <CommentsCard
        internal
        load={notes.state}
        items={notes.items}
        people={directory.people}
        authorName={(id) =>
          id === me.memberId
            ? (me.displayName ?? directory.memberName(id))
            : directory.memberName(id)
        }
        busy={notes.busy}
        notice={notes.notice}
        onSend={notes.send}
        onRetry={notes.reload}
      />
    </View>
  );
}
