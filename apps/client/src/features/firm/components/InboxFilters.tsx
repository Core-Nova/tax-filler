import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { ChipButton } from './FirmParts';

/**
 * What narrows the inbox, as visible and removable: the client chip (removing it clears `?client=`) and the short note
 * for a conversation that could not be opened.
 */
export function InboxFilters({
  clientId,
  clientName,
  threadUnavailable,
  onClearClient,
}: Readonly<{
  clientId: string | undefined;
  clientName: string | undefined;
  threadUnavailable: boolean;
  onClearClient: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!clientId && !threadUnavailable) return null;
  const name = clientName ?? copyOf('firm.inbox.filter.unknown');
  return (
    <View style={{ gap: space.sm }}>
      {clientId ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <ChipButton
            testID="inbox-client-filter"
            label={copyOf('firm.inbox.filter.client', { name })}
            accessibilityLabel={copyOf('firm.inbox.filter.remove', { name })}
            onPress={onClearClient}
          />
        </View>
      ) : null}
      {threadUnavailable ? (
        <Text
          color={colors.textSecondary}
          accessibilityRole="alert"
          testID="inbox-thread-unavailable"
        >
          {copyOf('firm.inbox.thread.unavailable')}
        </Text>
      ) : null}
    </View>
  );
}
