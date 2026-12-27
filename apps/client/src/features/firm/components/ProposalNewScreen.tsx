import type { RecordEnvelope } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import { itemsOfLoad, useCalls, useRecords } from '../hooks/useRecordCalls';
import { PROPOSALS_HREF, proposalHref } from '../model/proposals';
import { titleOf } from '../model/rows';
import { ProposalFormView } from './EngagementForms';
import { writeProblem } from './EngagementsScreen';
import { CallNoticeLine } from './FileParts';
import { FirmFrame } from './FirmParts';

const noop = () => undefined;

/**
 * A new proposal: client, title, lines from the catalogue; once saved its own page opens, where it is sent. `client` and
 * `service` (a service key) are filled in when a client's suggestion led here.
 */
export function ProposalNewScreen({
  client = '',
  service = '',
}: Readonly<{ client?: string; service?: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const { api } = useFirm();
  const directory = useDirectory();
  const services = itemsOfLoad(useRecords('services', { limit: 100 }).state);
  const calls = useCalls(noop, writeProblem);
  const submit = useCallback(
    (_: string, body: Record<string, unknown>) =>
      calls.run(async () => {
        const created: RecordEnvelope = await api.create('proposals', body);
        router.replace(toHref(proposalHref(created.id)));
      }),
    [api, calls, router],
  );
  return (
    <FirmFrame
      title={copyOf('firm.prop.new')}
      header={
        <LinkButton
          testID="proposal-back"
          align="flex-start"
          label={copyOf('firm.prop.back')}
          onPress={() => {
            router.push(toHref(PROPOSALS_HREF));
          }}
        />
      }
    >
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }}>
        <Card>
          <ProposalFormView
            busy={calls.busy}
            initialClient={client}
            initialService={service}
            clients={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
            services={services.map((s) => ({
              value: (s.data as { key?: string }).key ?? '',
              label: titleOf(s),
            }))}
            onSubmit={submit}
          />
        </Card>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.eng.signedNote')}
        </Text>
        <CallNoticeLine notice={calls.notice} onReload={noop} />
      </ScrollView>
    </FirmFrame>
  );
}
