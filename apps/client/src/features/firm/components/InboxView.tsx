import type { FirmScreen, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { FlatList, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { InboxNotice } from '../hooks/useInbox';
import { useCopy } from '../../../i18n/useCopy';
import { rowOf } from '../model/rows';
import type { useInboxSettings } from '../hooks/useInboxTools';
import { clockOf } from '../model/inbox';
import { type TriageList, quickActions, triageLists } from '../model/triage';
import { FirstReplySetting } from './FirstReplySetting';
import { ChipButton, PartialNote, RowCard } from './FirmParts';

interface InboxProps {
  screen: FirmScreen;
  settings: ReturnType<typeof useInboxSettings>;
  list: TriageList;
  busy: string | null;
  notice: InboxNotice;
  onSelect: (list: TriageList) => void;
  onRetry: () => void;
  onOpen: (id: string) => void;
  onAction: (record: RecordEnvelope, action: RecordAction) => void;
}

function ItemActions({
  record,
  busy,
  onAction,
}: {
  record: RecordEnvelope;
  busy: boolean;
  onAction: InboxProps['onAction'];
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const actions = quickActions(record);
  const overdue = clockOf(record).overdue;
  if (actions.length === 0 && !overdue) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {overdue ? (
        // a11y-ok: the word "overdue" carries the meaning, colour is extra
        <Text color={colors.error} variant="label" testID={`overdue-${record.id}`}>
          {copyOf('firm.inbox.overdue')}
        </Text>
      ) : null}
      {actions.map((action) => (
        <ChipButton
          key={action.key}
          testID={`${action.key}-${record.id}`}
          label={copyOf(`firm.inbox.action.${action.key}`)}
          disabled={busy}
          onPress={() => onAction(record, action)}
        />
      ))}
    </View>
  );
}

/** The triage inbox on a phone: three lists as switches, a virtualised list of mail, and the actions as buttons. */
export function InboxView(props: InboxProps) {
  const { screen, settings, list, busy, notice, onSelect, onRetry, onOpen, onAction } = props;
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const lists = triageLists(screen, settings.tools);
  const current = lists.find((l) => l.list === list) ?? lists[0]!;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {lists.map((l) => (
          <ChipButton
            key={l.list}
            testID={`inbox-list-${l.list}`}
            selected={l.list === list}
            label={`${copyOf(`firm.inbox.list.${l.list}`)} (${l.count})`}
            onPress={() => onSelect(l.list)}
          />
        ))}
      </View>
      <FirstReplySetting settings={settings} />
      {notice ? (
        <Text color={colors.error} accessibilityRole="alert" testID="inbox-notice">
          {copyOf(notice === 'changed' ? 'firm.inbox.changed' : 'firm.inbox.failed')}
        </Text>
      ) : null}
      {current.partial ? (
        <PartialNote name={current.list} onRetry={onRetry} />
      ) : (
        <FlatList
          testID="inbox-items"
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
          data={current.items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={<Text testID="inbox-empty">{copyOf('firm.inbox.empty')}</Text>}
          renderItem={({ item }) => (
            <RowCard
              row={rowOf(item, lang)}
              onOpen={() => onOpen(item.id)}
              footer={<ItemActions record={item} busy={busy === item.id} onAction={onAction} />}
            />
          )}
        />
      )}
    </>
  );
}
