import type { RecordEnvelope } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { threadStatesOf } from '../model/threadStates';
import { ChipButton } from './FirmParts';
import { ThreadStatesView } from './ThreadStatesSection';

/**
 * The conversation an inbox address names (`?thread=`): its states and attachments (when the firm's thread states are
 * on), or a plain line when they are off, and a button that closes it (wide: back to the list; phone: back to the inbox).
 */
export function InboxThreadPane({
  thread,
  clientId,
  onClose,
}: Readonly<{
  thread: RecordEnvelope;
  clientId: string | undefined;
  onClose: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const owner = (thread.data as { clientId?: string }).clientId ?? clientId;
  return (
    <View
      testID="inbox-thread-pane"
      accessibilityLabel={copyOf('firm.thread.title')}
      style={{ gap: space.md }}
    >
      <ChipButton
        testID="inbox-thread-close"
        label={copyOf('firm.inbox.thread.close')}
        onPress={onClose}
      />
      {threadStatesOf(thread) ? (
        <ThreadStatesView threadId={thread.id} clientId={owner} />
      ) : (
        <Text color={colors.textSecondary} testID="inbox-thread-plain">
          {copyOf('firm.inbox.thread.plain')}
        </Text>
      )}
    </View>
  );
}
