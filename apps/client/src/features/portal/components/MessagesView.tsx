import { FlatList, View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { useCopy } from '../../firm/hooks/useCopy';
import { formatDate, formatTime } from '../../firm/model/dates';
import type { ChatLine } from '../model/messages';
import { sendable } from '../model/messages';

interface Props {
  lines: ChatLine[];
  draft: string;
  busy: boolean;
  failed: boolean;
  onDraft: (text: string) => void;
  onSend: () => void;
}

function Bubble({ line }: { line: ChatLine }) {
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <View
      testID={`msg-${line.id}`}
      style={{
        alignSelf: line.mine ? 'flex-end' : 'flex-start',
        maxWidth: '85%',
        gap: space.xs,
        padding: space.md,
        borderRadius: radius.card,
        backgroundColor: line.mine ? colors.brandTint : colors.surface,
        borderWidth: 1.5,
        borderColor: colors.border,
      }}
    >
      <Text>{line.body}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {`${formatDate(line.sentAt, lang)} ${formatTime(line.sentAt)}`.trim()}
      </Text>
    </View>
  );
}

/** The chat with the firm, oldest first, with the draft and Send under it. */
export function MessagesView({ lines, draft, busy, failed, onDraft, onSend }: Props) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <>
      <FlatList
        testID="messages-list"
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }}
        data={lines}
        keyExtractor={(line) => line.id}
        ListEmptyComponent={<Text testID="messages-empty">{copyOf('portal.messages.empty')}</Text>}
        renderItem={({ item }) => <Bubble line={item} />}
      />
      {failed ? (
        <Text testID="send-failed" color={colors.error} accessibilityRole="alert">
          {copyOf('portal.messages.failed')}
        </Text>
      ) : null}
      <Field
        testID="draft"
        label={copyOf('portal.messages.write')}
        value={draft}
        onChangeText={onDraft}
        multiline
        maxLength={5000}
      />
      <PrimaryButton
        testID="send"
        label={copyOf('portal.messages.send')}
        onPress={onSend}
        disabled={busy || !sendable(draft)}
      />
    </>
  );
}
