import type { FirmScreen, RecordType } from '@taxfiller/api-types';
import { FlatList, View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { rowOf } from '../model/rows';
import { type TodayBlock, todayBlocks } from '../model/today';
import { PartialNote, RowCard } from './FirmParts';
import { HandBackCard } from './HandBackCard';
import { MeetingsToday } from './MeetingsToday';
import { MyTasksCard } from './MyTasksCard';

interface BlockProps {
  block: TodayBlock;
  onRetry: () => void;
  onOpen: (type: RecordType, id: string) => void;
}

function CountList({ block }: { block: TodayBlock }) {
  const copyOf = useCopy();
  return (
    <>
      {block.counts.map((c) => (
        <View
          key={c.key}
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}
        >
          <Text>{copyOf(`firm.today.count.${block.key}.${c.key}`)}</Text>
          <Text variant="answer" testID={`count-${block.key}-${c.key}`}>
            {String(c.count)}
          </Text>
        </View>
      ))}
    </>
  );
}

function TimeLine({ block }: { block: TodayBlock }) {
  const copyOf = useCopy();
  if (!block.time) return null;
  const { hours, target, submitted } = block.time;
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="amountLarge" testID="today-time">
        {copyOf('firm.today.time', { hours, target })}
      </Text>
      <Text variant="caption">
        {copyOf(submitted ? 'firm.today.timeSubmitted' : 'firm.today.timeOpen')}
      </Text>
    </View>
  );
}

function BlockCard({ block, onRetry, onOpen }: BlockProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={`today-${block.key}`}>
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf(`firm.today.block.${block.key}`)}
        </Text>
        {block.partial ? (
          <PartialNote name={block.key} onRetry={onRetry} />
        ) : (
          <>
            <CountList block={block} />
            {block.key === 'meetings' ? (
              <MeetingsToday
                meetings={block.meetings}
                onOpen={(id) => {
                  onOpen('meetings', id);
                }}
              />
            ) : null}
            <TimeLine block={block} />
            {block.jobs.length > 0 ? (
              <Text variant="label">{copyOf('firm.today.myJobs')}</Text>
            ) : null}
            {block.jobs.map((job) => (
              <RowCard key={job.id} row={rowOf(job, lang)} onOpen={() => onOpen('jobs', job.id)} />
            ))}
          </>
        )}
      </View>
    </Card>
  );
}

/**
 * Today as stacked blocks: my tasks, my work, today's meetings, waiting for my review, risk, my time this week (and unpaid invoices), under the
 * hand-back card when the member is back from an absence (AF05).
 */
export function TodayView({
  screen,
  onRetry,
  onOpen,
  onSeeAll,
  onNewTask,
  tasksKey = 0,
}: {
  screen: FirmScreen;
  onRetry: () => void;
  onOpen: (type: RecordType, id: string) => void;
  onSeeAll?: () => void;
  /** Opens the New task dialog; without it the My tasks card has no button. */
  onNewTask?: () => void;
  /** Bumped after a task was created, so My tasks reads again. */
  tasksKey?: number;
}) {
  return (
    <FlatList
      testID="today-list"
      // a list with nothing to focus (no work today) still has to scroll with the keyboard (WCAG 2.1.1)
      tabIndex={0}
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      ListHeaderComponent={
        <View style={{ gap: space.md }}>
          <HandBackCard onOpen={onOpen} {...(onSeeAll ? { onSeeAll } : {})} />
          <MyTasksCard
            onOpen={onOpen}
            refreshKey={tasksKey}
            {...(onNewTask ? { onNewTask } : {})}
          />
        </View>
      }
      data={todayBlocks(screen)}
      keyExtractor={(block) => block.key}
      renderItem={({ item }) => <BlockCard block={item} onRetry={onRetry} onOpen={onOpen} />}
    />
  );
}
