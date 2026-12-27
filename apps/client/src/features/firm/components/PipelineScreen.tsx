import { useCallback, useState } from 'react';
import type { RecordEnvelope } from '@taxfiller/api-types';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { usePipeline } from '../hooks/usePipeline';
import { boardColumns, serviceKeys } from '../model/pipeline';
import { titleOf } from '../model/rows';
import { FirmFrame, LoadGate } from './FirmParts';
import { AutomationList, Board, Filters } from './PipelineView';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { can } from '../model/more';
import { canCreate } from '../model/quickCreate';
import { CreateDialog } from './CreateDialog';

/** "New job" for those whose roles may create one, and the way to the rule editor for those who manage rules. */
function PipelineHead({ onNewJob }: Readonly<{ onNewJob: () => void }>) {
  const copyOf = useCopy();
  const router = useRouter();
  const { me } = useFirm();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
      {canCreate(me, 'job') ? (
        <SecondaryButton
          testID="pipeline-new-job"
          label={copyOf('firm.qc.job.new')}
          onPress={onNewJob}
        />
      ) : null}
      {can(me, 'automation.manage') ? (
        <LinkButton
          testID="pipeline-rules"
          label={copyOf('firm.auto.allRules')}
          onPress={() => {
            router.push('/firm/settings/automations');
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * The Pipelines screen: jobs by status with filters, press and hold or "Move to" to move a card, rules read only (they
 * are edited in Settings → Automations), and "New job".
 */
export function PipelineScreen() {
  const openRecord = useOpenRecord();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const pipeline = usePipeline();
  const directory = useDirectory();
  const [picked, setPicked] = useState<RecordEnvelope | null>(null);
  const [creating, setCreating] = useState(false);
  const open = useCallback((id: string) => openRecord('jobs', id), [openRecord]);
  const drop = useCallback(
    (id: string, to: string, jobs: RecordEnvelope[]) => {
      const job = jobs.find((j) => j.id === id);
      setPicked(null);
      if (job) void pipeline.move(job, to);
    },
    [pipeline],
  );

  return (
    <View style={{ flex: 1 }}>
      <FirmFrame
        title={copyOf('firm.pipeline.title')}
        header={
          <PipelineHead
            onNewJob={() => {
              setCreating(true);
            }}
          />
        }
      >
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
                  <Text>{copyOf('firm.pipeline.pickUp', { title: titleOf(picked, lang) })}</Text>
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
      {creating ? (
        <CreateDialog
          flow="job"
          onClose={() => {
            setCreating(false);
          }}
          onCreated={pipeline.reloadJobs}
        />
      ) : null}
    </View>
  );
}
