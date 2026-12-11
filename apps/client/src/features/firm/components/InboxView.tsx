import type { FirmScreen, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { FlatList, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { InboxNotice } from '../hooks/useInbox';
import { useCopy } from '../hooks/useCopy';
import { rowOf } from '../model/rows';
import { type TriageList, quickActions, triageLists } from '../model/triage';
import { ChipButton, PartialNote, RowCard } from './FirmParts';

interface InboxProps {
  screen: FirmScreen;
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
  const actions = quickActions(record);
  if (actions.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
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
  const { screen, list, busy, notice, onSelect, onRetry, onOpen, onAction } = props;
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const lists = triageLists(screen);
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
