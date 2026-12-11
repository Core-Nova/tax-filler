import { type Href, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import type { RecordEnvelope } from '@taxfiller/api-types';
import { ScrollView, View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../hooks/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { usePipeline } from '../hooks/usePipeline';
import { boardColumns, serviceKeys } from '../model/pipeline';
import { titleOf } from '../model/rows';
import { FirmFrame, LoadGate } from './FirmParts';
import { AutomationList, Board, Filters } from './PipelineView';

/** The Pipelines screen: jobs by status with filters, press and hold or "Move to" to move a card, rules read only. */
export function PipelineScreen() {
  const router = useRouter();
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const pipeline = usePipeline();
  const directory = useDirectory();
  const [picked, setPicked] = useState<RecordEnvelope | null>(null);
  const open = useCallback(
    (id: string) => router.push(`/firm/record/jobs/${id}` as Href),
    [router],
  );
  const drop = useCallback(
    (id: string, to: string, jobs: RecordEnvelope[]) => {
      const job = jobs.find((j) => j.id === id);
      setPicked(null);
      if (job) void pipeline.move(job, to);
    },
    [pipeline],
  );

  return (
    <FirmFrame title={copyOf('firm.pipeline.title')}>
      <LoadGate load={pipeline.jobs.state} onRetry={pipeline.jobs.reload}>
        {(page) => (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }}>
            <Text variant="caption" color={colors.textSecondary}>
              {copyOf('firm.pipeline.hint')}
            </Text>
            <Filters
              filters={pipeline.filters}
              services={serviceKeys(page.items)}
              people={directory.people}
              clients={directory.clients}
              me={me.memberId}
              onChange={pipeline.setFilters}
            />
            {pipeline.notice ? (
              <View style={{ gap: space.xs }} testID="board-notice" accessibilityRole="alert">
                <Text color={colors.error}>{copyOf(pipeline.notice.key)}</Text>
                {pipeline.notice.reload ? (
                  <LinkButton
                    testID="board-reload"
                    align="flex-start"
                    label={copyOf('firm.reload')}
                    onPress={pipeline.reloadJobs}
                  />
                ) : null}
              </View>
            ) : null}
            {pipeline.needsJob ? (
              <View style={{ gap: space.xs }} testID="board-needs-job">
                <Text color={colors.warning}>{copyOf('firm.pipeline.needsJob')}</Text>
                <LinkButton
                  testID="board-open-job"
                  align="flex-start"
                  label={copyOf('firm.pipeline.open')}
                  onPress={() => open(pipeline.needsJob ?? '')}
                />
              </View>
            ) : null}
            {picked ? (
              <View style={{ gap: space.xs }} testID="board-picked">
                <Text>{copyOf('firm.pipeline.pickUp', { title: titleOf(picked) })}</Text>
                <LinkButton
                  testID="board-cancel-pick"
                  align="flex-start"
                  label={copyOf('firm.pipeline.cancelPick')}
                  onPress={() => setPicked(null)}
                />
              </View>
            ) : null}
            <Board
              columns={boardColumns(page.items, pipeline.filters)}
              picked={picked}
              busy={pipeline.busy}
              onPick={setPicked}
              onDrop={(id, to) => drop(id, to, page.items)}
              onMove={(job, to) => void pipeline.move(job, to)}
              onOpen={(job) => open(job.id)}
            />
            {page.nextCursor ? (
              <Text variant="caption" color={colors.textSecondary}>
                {copyOf('firm.pipeline.more')}
              </Text>
            ) : null}
            <AutomationList rules={pipeline.rules.state} onRetry={pipeline.reloadRules} />
          </ScrollView>
        )}
      </LoadGate>
    </FirmFrame>
  );
}
