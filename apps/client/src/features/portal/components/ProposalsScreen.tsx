import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { FlatList, View } from 'react-native';
import { Card, Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../../i18n/useCopy';
import { usePortal } from '../hooks/PortalProvider';
import {
  useFeeLetterList,
  useProposal,
  useProposalFeeLetter,
  useProposalList,
} from '../hooks/useProposals';
import { FeeLetterView } from '../../feeLetter';
import { formatDate } from '../../../i18n/dates';
import { proposalProblemKey, proposalRow, type ProposalRow } from '../model/proposals';
import { ConsumerContractPanel } from './ConsumerContractPanel';
import { Respond } from './ProposalRespond';

function Lines({ row }: { row: ProposalRow }) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.xs }} testID="proposal-lines">
      {row.lines.map((line) => (
        <View key={line.key} style={{ gap: 2 }}>
          <Text variant="answer">
            {line.service} - {line.fee}
          </Text>
          {line.previousFee ? (
            <Text variant="caption" color={colors.textSecondary}>
              {copyOf('portal.proposals.previous', { fee: line.previousFee })}
            </Text>
          ) : null}
          {line.from ? (
            <Text variant="caption" color={colors.textSecondary}>
              {copyOf('portal.proposals.from', { date: line.from })}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** The fee-change letters sent to the client group: a tap opens the proposal they belong to, which shows the letter. */
function FeeLetterLinks({ client }: Readonly<{ client: string | undefined }>) {
  const router = useRouter();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const letters = useFeeLetterList(client).data?.items ?? [];
  if (letters.length === 0) return null;
  return (
    <View style={{ gap: space.sm }} testID="fee-letter-links">
      <Text variant="title" accessibilityRole="header" aria-level={2}>
        {copyOf('feeLetter.portalTitle')}
      </Text>
      {letters.map((letter) => {
        const label = copyOf('feeLetter.portalOpen', {
          date: formatDate(letter.sentAt ?? letter.createdAt, lang),
        });
        return (
          <Card key={letter.id}>
            <Tap
              testID={`fee-letter-link-${letter.proposalId}`}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => {
                router.push(toHref(`/portal/proposals/${letter.proposalId}`));
              }}
            >
              <Text variant="answer">{label}</Text>
            </Tap>
          </Card>
        );
      })}
    </View>
  );
}

/** The letter of a proposal, read-only; nothing when the proposal has none. */
function ProposalFeeLetter({ id }: Readonly<{ id: string }>) {
  const copyOf = useCopy();
  const letter = useProposalFeeLetter(id).data;
  if (!letter) return null;
  return (
    <View style={{ gap: space.sm }} testID="proposal-fee-letter">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('feeLetter.title')}
      </Text>
      <FeeLetterView letter={letter} />
    </View>
  );
}

/** The proposals sent to the contact, newest first; a tap opens one. */
export function ProposalsScreen() {
  const router = useRouter();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const colors = useColors();
  // AF27: the proposals of the client group of the entity chosen in the header
  const { client } = usePortal();
  const list = useProposalList(client);
  const items = list.data?.items ?? [];
  return (
    <FirmFrame title={copyOf('portal.tab.proposals')}>
      {list.isError ? (
        <Text testID="proposals-unavailable">{copyOf('portal.proposals.unavailable')}</Text>
      ) : (
        <FlatList
          testID="proposals-list"
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
          data={items}
          keyExtractor={(p) => p.id}
          ListEmptyComponent={
            <Text testID="proposals-empty">{copyOf('portal.proposals.empty')}</Text>
          }
          ListFooterComponent={<FeeLetterLinks client={client} />}
          renderItem={({ item }) => {
            const row = proposalRow(item, lang);
            return (
              <Card>
                <Tap
                  testID={`proposal-${row.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={row.title}
                  onPress={() => router.push(toHref(`/portal/proposals/${row.id}`))}
                >
                  <View style={{ gap: space.xs }}>
                    <Text variant="answer">{row.title}</Text>
                    {row.total ? <Text variant="amountLarge">{row.total}</Text> : null}
                    {row.validUntil ? (
                      <Text variant="caption" color={colors.textSecondary}>
                        {copyOf('portal.proposals.valid', { date: row.validUntil })}
                      </Text>
                    ) : null}
                    <Text variant="label">{copyOf(`portal.proposals.status.${row.status}`)}</Text>
                  </View>
                </Tap>
              </Card>
            );
          }}
        />
      )}
    </FirmFrame>
  );
}

/** One proposal: the letter, the lines and total, and (while it is open) accepting online or declining with a reason. */
export function ProposalScreen({ id }: { id: string }) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  const colors = useColors();
  const { read, busy, problem, accept, decline, withdraw } = useProposal(id);
  const proposal = read.data;
  const row = proposal ? proposalRow(proposal, lang) : undefined;
  const failure = proposalProblemKey(problem);
  return (
    <FirmFrame scroll title={copyOf('portal.tab.proposals')}>
      {read.isError ? (
        <Text testID="proposal-unavailable">{copyOf('portal.proposals.unavailable')}</Text>
      ) : null}
      {proposal && row ? (
        <View style={{ gap: space.lg }}>
          <Text variant="title" accessibilityRole="header" aria-level={2}>
            {row.title}
          </Text>
          <Text variant="label" testID="proposal-status">
            {copyOf(`portal.proposals.status.${row.status}`)}
          </Text>
          {proposal.letter ? <Text testID="proposal-letter">{proposal.letter}</Text> : null}
          {/* a private person reads the prices with all taxes in the information below (V44) */}
          {proposal.consumer ? null : <Lines row={row} />}
          <ProposalFeeLetter id={id} />
          {row.total ? <Text variant="amountLarge">{row.total}</Text> : null}
          {row.validUntil ? (
            <Text variant="caption" color={colors.textSecondary}>
              {copyOf('portal.proposals.valid', { date: row.validUntil })}
            </Text>
          ) : null}
          {proposal.status === 'signed' ? (
            <Text testID="proposal-signed">
              {copyOf('portal.proposals.signedBy', { name: proposal.signerName ?? '' })}
            </Text>
          ) : null}
          {proposal.status === 'declined' ? (
            <Text testID="proposal-declined">{copyOf('portal.proposals.declined')}</Text>
          ) : null}
          {proposal.status === 'expired' ? (
            <Text testID="proposal-expired">{copyOf('portal.proposals.expired')}</Text>
          ) : null}
          {failure ? (
            <Text testID="proposal-problem" color={colors.error} accessibilityRole="alert">
              {copyOf(failure)}
            </Text>
          ) : null}
          {proposal.open ? (
            <Respond
              key={`${proposal.contentHash ?? ''}|${proposal.consumer?.informationHash ?? ''}`}
              proposal={proposal}
              busy={busy}
              onAccept={accept}
              onDecline={decline}
            />
          ) : null}
          {proposal.consumer?.contract ? (
            <ConsumerContractPanel
              id={id}
              consumer={proposal.consumer}
              contract={proposal.consumer.contract}
              busy={busy}
              onWithdraw={withdraw}
            />
          ) : null}
        </View>
      ) : null}
    </FirmFrame>
  );
}
