import { ChatView, type ChatViewProps } from '../../chat/components/ChatView';

type Props = Omit<ChatViewProps, 'writeKey' | 'emptyKey' | 'sendKey'>;

/** The chat with the firm, oldest first, with the draft and Send under it (the shared chat view, portal wording). */
export function MessagesView(props: Props) {
  return (
    <ChatView
      {...props}
      writeKey="portal.messages.write"
      emptyKey="portal.messages.empty"
      sendKey="portal.messages.send"
    />
  );
}
