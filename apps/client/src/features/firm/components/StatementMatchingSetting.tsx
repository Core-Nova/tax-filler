import { useCallback, useState } from 'react';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useLoad } from '../../../api/query/useLoad';
import { useCalls } from '../hooks/useRecordCalls';
import { matchNotice } from '../model/statementMatching';
import { CallNoticeLine, ChoiceRow, Section } from './FileParts';

/**
 * Settings, Firm (AF41d, flag `billing.statement_matching`): which client group holds the firm's own bank statements;
 * only statements filed there are matched with invoices. Reading needs `invoice.read`, saving `firm.manage` (billing
 * decides; a refusal is a line of text). A read that fails hides the card.
 */
export function StatementMatchingSetting() {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const on = useFlag('billing.statement_matching');
  const directory = useDirectory();
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const read = useLoad(() => api.statementMatchingSettings(), String(on));
  const calls = useCalls(() => undefined, matchNotice);
  const choose = useCallback(
    (value: string) =>
      void calls.run(async () => {
        const answer = await api.setStatementMatchingSettings(value === '' ? null : value);
        setSaved(answer.ownClientId);
      }),
    [api, calls],
  );
  if (!on || read.state.status === 'error') return null;
  const current =
    saved !== undefined
      ? saved
      : read.state.status === 'ready'
        ? read.state.data.ownClientId
        : null;
  return (
    <Section
      id="statement-matching-setting"
      title={copyOf('firm.match.settings.title')}
      note={copyOf('firm.match.settings.note')}
    >
      {read.state.status === 'ready' ? (
        <ChoiceRow
          id="match-own-client"
          choices={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
          value={current ?? ''}
          onChange={choose}
          none={copyOf('firm.match.settings.none')}
        />
      ) : (
        <Text color={colors.textSecondary}>…</Text>
      )}
      <CallNoticeLine notice={calls.notice} testID="match-setting-notice" />
    </Section>
  );
}
