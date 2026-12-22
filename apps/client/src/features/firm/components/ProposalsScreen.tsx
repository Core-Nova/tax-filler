import type { RecordEnvelope } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { PrimaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import { can } from '../model/more';
import {
  NEW_PROPOSAL_HREF,
  PROPOSAL_FILTERS,
  type ProposalFilter,
  filterCounts,
  inFilter,
  proposalFacts,
  proposalHref,
} from '../model/proposals';
import type { RecordRow } from '../model/rows';
import { ChipButton, FirmFrame, LoadGate, RowCard } from './FirmParts';

/** The card row of a proposal: title, client and total, the server's status. */
function rowOf(
  record: RecordEnvelope,
  clientName: (id: string) => string,
  copyOf: ReturnType<typeof useCopy>,
): RecordRow {
  const facts = proposalFacts(record);
  const count = ((record.data as { lines?: unknown[] }).lines ?? []).length;
  const lines = copyOf('firm.eng.lines', { n: String(count) });
  const parts = [facts.clientId ? clientName(facts.clientId) : '', facts.total, lines];
  return {
    id: record.id,
    title: facts.title,
    subtitle: parts.filter(Boolean).join(' · '),
    statusLabel: record.status.label ?? record.status.key,
    tone: record.status.tone,
  };
}

function Filters({
  items,
  filter,
  onFilter,
}: Readonly<{
  items: RecordEnvelope[];
  filter: ProposalFilter;
  onFilter: (f: ProposalFilter) => void;
}>) {
  const copyOf = useCopy();
  const counts = filterCounts(items);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} role="tablist">
      {PROPOSAL_FILTERS.map((f) => (
        <ChipButton
          key={f}
          role="tab"
          testID={`proposal-filter-${f}`}
          label={copyOf(`firm.prop.filter.${f}`) + ` (${String(counts[f])})`}
          selected={filter === f}
          onPress={() => {
            onFilter(f);
          }}
        />
      ))}
    </View>
  );
}

function ProposalList({ items }: Readonly<{ items: RecordEnvelope[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const directory = useDirectory();
  const [filter, setFilter] = useState<ProposalFilter>('open');
  const shown = items.filter((r) => inFilter(r, filter));
  return (
    <View style={{ flex: 1, gap: space.md }}>
      <Filters items={items} filter={filter} onFilter={setFilter} />
      <FlatList
        data={shown}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ gap: space.sm, paddingBottom: space.xl }}
        ListEmptyComponent={
          <Text testID="proposals-empty" color={colors.textSecondary}>
            {copyOf('firm.prop.empty')}
          </Text>
        }
        renderItem={({ item }) => (
          <RowCard
            row={rowOf(item, directory.clientName, copyOf)}
            onOpen={() => {
              router.push(toHref(proposalHref(item.id)));
            }}
          />
        )}
      />
    </View>
  );
}

/** Proposals under Money (AF32): every proposal with its e-signature status; each opens its own page. */
export function ProposalsScreen() {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const { me } = useFirm();
  const list = useRecords('proposals', { limit: 100 });
  return (
    <FirmFrame
      title={copyOf('firm.prop.title')}
      header={
        <View style={{ gap: space.sm }}>
          <Text color={colors.textSecondary}>{copyOf('firm.prop.sub')}</Text>
          {can(me, 'proposal.write') ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <PrimaryButton
                testID="proposal-new"
                label={copyOf('firm.prop.new')}
                onPress={() => {
                  router.push(toHref(NEW_PROPOSAL_HREF));
                }}
              />
            </View>
          ) : null}
        </View>
      }
    >
      <LoadGate load={list.state} onRetry={list.reload}>
        {(data) => <ProposalList items={itemsOfLoad({ status: 'ready', data })} />}
      </LoadGate>
    </FirmFrame>
  );
}
