import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { View } from 'react-native';
import { space } from '../../../theme/tokens';
import type { Outcome } from '../../records';
import { useFirm } from '../hooks/FirmProvider';
import { useChecklist, useComments, useReviewMoves } from '../hooks/useJobReview';
import { useDirectory } from '../hooks/useDirectory';
import { reviewActions } from '../model/jobReview';
import { ChecklistCard, CommentsCard, ReviewMovesCard } from './JobReview';
import { JobDocumentListCard } from './JobDocumentListCard';
import { JobRequestsCard } from './JobRequestsCard';
import { TemplateUseCard } from './TemplateUseCard';
import { useLiveRefresh } from '../hooks/FirmLive';

const clientIdOf = (record: RecordEnvelope): string | undefined =>
  typeof record.data.clientId === 'string' ? record.data.clientId : undefined;

const entityIdOf = (record: RecordEnvelope): string | undefined =>
  typeof record.data.entityId === 'string' ? record.data.entityId : undefined;

/** Under a job's record panel: its review moves, checklist and comment thread (AF10). */
export function JobReviewSection({
  record,
  onAction,
  onReload,
  withComments = true,
}: {
  /** The side sheet (AF45) shows the thread in its own Comments tab. */
  withComments?: boolean;
  record: RecordEnvelope;
  onAction: (
    action: RecordAction,
    input: Record<string, string>,
    version: number,
  ) => Promise<Outcome>;
  onReload: () => void;
}) {
  const { me } = useFirm();
  const directory = useDirectory();
  const checklist = useChecklist(record.id);
  const comments = useComments(record.id, directory.people);
  const moves = useReviewMoves(record, onAction);
  useLiveRefresh(checklist.reload, ['job'], (event) => event.id === record.id);
  useLiveRefresh(comments.reload, ['job'], (event) => event.id === record.id);

  return (
    <View style={{ gap: space.lg }} testID="job-review">
      <ReviewMovesCard
        moves={reviewActions(record)}
        form={moves.form}
        busy={moves.busy}
        notice={moves.notice}
        onStart={moves.start}
        onChange={moves.change}
        onConfirm={moves.confirm}
        onCancel={moves.cancel}
        onReload={onReload}
      />
      <ChecklistCard
        load={checklist.state}
        checklist={checklist.checklist}
        progress={checklist.progress}
        busy={checklist.busy}
        notice={checklist.notice}
        onTick={(index) => void checklist.tick(index)}
        onRetry={checklist.reload}
      />
      <JobDocumentListCard job={record} />
      {clientIdOf(record) ? (
        <JobRequestsCard
          job={{
            id: record.id,
            clientId: clientIdOf(record) as string,
            ...(entityIdOf(record) ? { entityId: entityIdOf(record) as string } : {}),
            period: record.data.period,
          }}
        />
      ) : null}
      <TemplateUseCard jobId={record.id} clientId={clientIdOf(record)} />
      {withComments ? (
        <CommentsCard
          load={comments.state}
          items={comments.items}
          people={directory.people}
          authorName={(id) =>
            id === me.memberId
              ? (me.displayName ?? directory.memberName(id))
              : directory.memberName(id)
          }
          busy={comments.busy}
          notice={comments.notice}
          onSend={comments.send}
          onRetry={comments.reload}
        />
      ) : null}
    </View>
  );
}
