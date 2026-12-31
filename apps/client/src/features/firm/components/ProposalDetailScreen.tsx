import type { HistoryLine, RecordEnvelope } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { lockText } from '../../records';
import { HistoryList } from '../../records/components/PanelParts';
import { ConsumerContractSection } from './ConsumerContractSection';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import { useRecord } from '../hooks/useRecord';
import { itemsOfLoad, useCalls, useRecordWrites, useRecords } from '../hooks/useRecordCalls';
import { proposalSummary } from '../model/engagements';
import { PROPOSALS_HREF, proposalFacts, serviceNameOf } from '../model/proposals';
import { fieldsFor } from '../model/recordFields';
import { nameIn } from '../model/rows';
import { writeProblem } from './EngagementsScreen';
import { FeeLetterSection } from './FeeLetterSection';
import { CallNoticeLine, MoveButtons, Section } from './FileParts';
import { ChipButton, FirmFrame, LoadGate } from './FirmParts';
import { LinesView, SignPathView } from './ProposalParts';

/** Who it is for and until when it stands. */
function Facts({ record }: Readonly<{ record: RecordEnvelope }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { clientName } = useDirectory();
  const facts = proposalFacts(record);
  const parts = [
    facts.clientId ? clientName(facts.clientId) : '',
    facts.validUntil
      ? copyOf('firm.prop.validUntil', { date: formatDate(facts.validUntil, lang) })
      : '',
    facts.renewal ? copyOf('firm.prop.renewal') : '',
  ];
  return (
    <Text testID="proposal-facts" color={colors.textSecondary}>
      {parts.filter(Boolean).join(' · ')}
    </Text>
  );
}

/** Send for e-signature (a draft), and the firm's own moves: withdraw, the client declined, reopen as a draft. */
function Actions({
  record,
  onChanged,
}: Readonly<{ record: RecordEnvelope; onChanged: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const calls = useCalls(onChanged, writeProblem);
  const writes = useRecordWrites('proposals', calls);
  const summary = proposalSummary(record);
  return (
    <Section id="proposal-actions" title={copyOf('firm.prop.actions')}>
      {summary.lock ? (
        <Text testID="proposal-lock" color={colors.warning}>
          {copyOf(lockText(summary.lock))}
        </Text>
      ) : null}
      {summary.canSend ? (
        <View style={{ gap: space.xs }}>
          <ChipButton
            testID="proposal-send"
            label={copyOf('firm.eng.send')}
            disabled={calls.busy}
            onPress={() => void calls.run(() => api.sendProposal(record.id, record.version, {}))}
          />
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.prop.sendNote')}
          </Text>
        </View>
      ) : null}
      <MoveButtons
        record={record}
        busy={calls.busy}
        label={(a) => a.label ?? copyOf(`firm.eng.move.${a.key}`)}
        onMove={(r, a, input) => void writes.move(r, a, input)}
      />
      <CallNoticeLine notice={calls.notice} onReload={onChanged} />
    </Section>
  );
}

function ProposalBody({
  record,
  history,
  reload,
}: Readonly<{
  record: RecordEnvelope;
  history: HistoryLine[];
  reload: () => void;
}>) {
  const { lang } = useI18n();
  const services = itemsOfLoad(useRecords('services', { limit: 100 }).state);
  const entities = itemsOfLoad(useRecords('entities', { limit: 100 }).state);
  const serviceName = useCallback((key: string) => serviceNameOf(services, key), [services]);
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
    >
      <Facts record={record} />
      <SignPathView record={record} />
      <LinesView
        record={record}
        serviceName={serviceName}
        entityName={(id) => nameIn(entities, id)}
      />
      <Actions record={record} onChanged={reload} />
      <ConsumerContractSection id={record.id} />
      <FeeLetterSection proposal={record} serviceName={serviceName} onChanged={reload} />
      <Card>
        <HistoryList history={history} fields={fieldsFor('proposals', record)} language={lang} />
      </Card>
    </ScrollView>
  );
}

/** One proposal on its own page (AF32): client, lines, the e-signature path, the moves and the history. */
export function ProposalDetailScreen({ id }: Readonly<{ id: string }>) {
  const copyOf = useCopy();
  const router = useRouter();
  const toList = useCallback(() => {
    router.replace(toHref(PROPOSALS_HREF));
  }, [router]);
  const { state, reload } = useRecord('proposals', id, toList);
  const title =
    state.status === 'ready' ? proposalFacts(state.data.record).title : copyOf('firm.prop.title');
  return (
    <FirmFrame
      title={title}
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
      <LoadGate load={state} onRetry={reload}>
        {(data) => <ProposalBody record={data.record} history={data.history} reload={reload} />}
      </LoadGate>
    </FirmFrame>
  );
}
