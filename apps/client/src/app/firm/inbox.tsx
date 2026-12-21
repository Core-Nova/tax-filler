import { useLocalSearchParams, useRouter } from 'expo-router';
import { InboxScreen } from '../../features/firm/components/InboxScreen';
import { idParam, inboxHref } from '../../features/firm/model/inbox';
import { toHref } from '../../platform';

/** `/firm/inbox?client=<id>&thread=<id>`: the inbox of one client group, with a conversation opened (AX12 follow-up). */
export default function FirmInbox() {
  const params = useLocalSearchParams<{ client?: string; thread?: string }>();
  const router = useRouter();
  return (
    <InboxScreen
      clientId={idParam(params.client)}
      threadId={idParam(params.thread)}
      onFocus={(focus) => {
        router.replace(toHref(inboxHref(focus)));
      }}
    />
  );
}
