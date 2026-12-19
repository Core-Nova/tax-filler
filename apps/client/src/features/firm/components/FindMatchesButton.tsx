import { useState } from 'react';
import { View } from 'react-native';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useCalls } from '../hooks/useRecordCalls';
import { matchNotice } from '../model/statementMatching';
import { CallNoticeLine } from './FileParts';
import { ChipButton } from './FirmParts';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';

/**
 * "Find matches" of a bank statement file (AF41d, flag `billing.statement_matching`): asks billing-service to propose
 * invoices for the statement's credit lines; the result is a count here and the list is in Billing, Bank matches.
 * A statement filed outside the firm's own client group, or one billing cannot read, is the service's refusal.
 */
export function FindMatchesButton({ fileId }: { fileId: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const [found, setFound] = useState<number | null>(null);
  const calls = useCalls(() => undefined, matchNotice);
  return (
    <View style={{ gap: 4 }}>
      <ChipButton
        testID={`file-find-matches-${fileId}`}
        label={copyOf(calls.busy ? 'firm.match.finding' : 'firm.match.find')}
        disabled={calls.busy}
        onPress={() =>
          void calls.run(async () => {
            const list = await api.proposeStatementMatches(fileId);
            setFound(list.items.length);
          })
        }
      />
      {found !== null ? (
        <Text
          variant="caption"
          color={colors.textSecondary}
          testID={`file-find-matches-${fileId}-result`}
        >
          {copyOf('firm.match.found', { n: String(found) })}
        </Text>
      ) : null}
      <CallNoticeLine notice={calls.notice} testID={`file-find-matches-${fileId}-notice`} />
    </View>
  );
}
