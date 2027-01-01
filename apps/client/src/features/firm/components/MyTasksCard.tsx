import type { RecordEnvelope, RecordType } from '@taxfiller/api-types';
import { useCallback } from 'react';
import { View } from 'react-native';
import { SecondaryButton } from '../../../components/ui';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import { can } from '../model/more';
import { canCreate, openTasks, taskFacts } from '../model/quickCreate';
import { RecordList, type RowInfo } from './RecordSections';

/** The warning line of a task: late first, else urgent, else none. */
function warnOf(
  late: boolean,
  urgent: boolean,
  copyOf: (key: string) => string,
): string | undefined {
  if (late) return copyOf('firm.qc.task.late');
  return urgent ? copyOf('firm.qc.task.urgent') : undefined;
}

/**
 * Today → My tasks (demo "Tasks" panel of Today): the member's open and started tasks, due first, with the server's
 * moves (start, done, cancel) on each row and "New task" for those whose roles may create one.
 */
export function MyTasksCard({
  onOpen,
  onNewTask,
  refreshKey = 0,
}: Readonly<{
  onOpen: (type: RecordType, id: string) => void;
  onNewTask?: () => void;
  /** Bumped after a task was created elsewhere on the page, so the list reads again. */
  refreshKey?: number;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { me } = useFirm();
  const directory = useDirectory();
  const today = sofiaDay(new Date());
  const describe = useCallback(
    (task: RecordEnvelope): RowInfo => {
      const facts = taskFacts(task);
      const late = facts.due !== null && facts.due < today;
      return {
        title: (task.data as { title?: string }).title ?? '',
        lines: [
          [
            facts.clientId ? directory.clientName(facts.clientId) : copyOf('firm.qc.task.firmWork'),
            task.status.label ?? task.status.key,
          ].join(' · '),
          facts.due ? copyOf('firm.qc.task.dueOn', { date: formatDate(facts.due, lang) }) : '',
        ],
        warn: warnOf(late, facts.urgent, copyOf),
        severe: late,
      };
    },
    [copyOf, directory, lang, today],
  );
  if (!can(me, 'job.read')) return null;
  return (
    <RecordList
      id="my-tasks"
      title={copyOf('firm.qc.myTasks')}
      type="tasks"
      params={{ assignee: me.memberId, limit: 100 }}
      paramsKey={`${me.memberId}:${String(refreshKey)}`}
      describe={describe}
      onOpen={(type, id) => {
        onOpen(type as RecordType, id);
      }}
      empty={copyOf('firm.qc.myTasksEmpty')}
      arrange={openTasks}
      head={
        onNewTask && canCreate(me, 'task') ? (
          <View style={{ alignItems: 'flex-start', gap: space.xs }}>
            <SecondaryButton
              testID="my-tasks-new"
              label={copyOf('firm.qc.task.new')}
              onPress={onNewTask}
            />
          </View>
        ) : null
      }
    />
  );
}
