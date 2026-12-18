import { FlatList, View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { useCopy } from '../../firm/hooks/useCopy';
import { formatDate, formatTime } from '../../firm/model/dates';
import { type ChatLine, sendable } from '../model/chatLines';

export interface ChatViewProps {
  lines: ChatLine[];
  draft: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  /** Copy keys of the field label and the empty chat (portal or firm wording). */
  writeKey: string;
  emptyKey: string;
  sendKey: string;
  /** Inside a scrolling screen (the firm's client file): plain rows, no list of its own. */
  inline?: boolean;
}

/** What is said under a bubble: the time, or where a message of this device stands, and "Seen". */
function Status({ line }: { line: ChatLine }) {
  const colors = useColors();
  const copyOf = useCopy();
  const { lang } = useI18n();
  if (line.delivery) {
    const color = line.delivery === 'failed' ? colors.error : colors.textSecondary;
    return (
      <Text
        variant="caption"
        color={color}
        testID={`msg-${line.id}-${line.delivery}`}
        aria-live="polite"
      >
        {copyOf(`chat.${line.delivery}`)}
      </Text>
    );
  }
  const time = `${formatDate(line.sentAt, lang)} ${formatTime(line.sentAt)}`.trim();
  return (
    <Text variant="caption" color={colors.textSecondary}>
      {line.seen ? `${time} · ${copyOf('chat.seen')}` : time}
    </Text>
  );
}

function Bubble({
  line,
  onRetry,
  onRemove,
}: { line: ChatLine } & Pick<ChatViewProps, 'onRetry' | 'onRemove'>) {
  const colors = useColors();
  const copyOf = useCopy();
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
        borderColor: line.delivery === 'failed' ? colors.error : colors.border,
        opacity: line.delivery && line.delivery !== 'failed' ? 0.75 : 1,
      }}
    >
      <Text>{line.body}</Text>
      <Status line={line} />
      {line.delivery === 'failed' ? (
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <LinkButton
            testID={`msg-${line.id}-retry`}
            label={copyOf('chat.retry')}
            onPress={() => onRetry(line.id)}
          />
          <LinkButton
            testID={`msg-${line.id}-remove`}
            label={copyOf('chat.remove')}
            onPress={() => onRemove(line.id)}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * A chat, oldest first, with the draft and Send under it (AF15, both sides). A message written offline shows at once
 * as "waiting" and goes when the connection is back; a refused one offers "Try again" and "Remove". Send is never
 * blocked by a message in flight: messages queue in order.
 */
export function ChatView(props: ChatViewProps) {
  const copyOf = useCopy();
  const empty = <Text testID="messages-empty">{copyOf(props.emptyKey)}</Text>;
  return (
    <>
      {props.inline ? (
        <View testID="messages-list" style={{ gap: space.sm, paddingBottom: space.md }}>
          {props.lines.length === 0
            ? empty
            : props.lines.map((line) => (
                <Bubble
                  key={line.id}
                  line={line}
                  onRetry={props.onRetry}
                  onRemove={props.onRemove}
                />
              ))}
        </View>
      ) : (
        <FlatList
          testID="messages-list"
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }}
          data={props.lines}
          keyExtractor={(line) => line.id}
          ListEmptyComponent={empty}
          renderItem={({ item }) => (
            <Bubble line={item} onRetry={props.onRetry} onRemove={props.onRemove} />
          )}
        />
      )}
      <Field
        testID="draft"
        label={copyOf(props.writeKey)}
        value={props.draft}
        onChangeText={props.onDraft}
        multiline
        maxLength={5000}
      />
      <PrimaryButton
        testID="send"
        label={copyOf(props.sendKey)}
        onPress={props.onSend}
        disabled={!sendable(props.draft)}
      />
    </>
  );
}
