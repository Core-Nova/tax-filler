import type { Checklist, FirmComment } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import {
  Card,
  Field,
  LinkButton,
  PrimaryButton,
  SecondaryButton,
  Tap,
  Text,
} from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../hooks/useCopy';
import type { Load } from '../hooks/useLoad';
import type { Notice } from '../hooks/useJobReview';
import { formatDate } from '../model/dates';
import {
  type MemberName,
  type ReviewAction,
  type ReviewMove,
  asksForFiling,
  asksForNote,
  withMention,
} from '../model/jobReview';
import { ChipButton, PartialNote } from './FirmParts';

function NoticeLine({ notice, onReload }: { notice: Notice; onReload?: () => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!notice) return null;
  return (
    <View style={{ gap: space.xs }} accessibilityRole="alert" testID="review-notice">
      <Text color={colors.error}>{copyOf(notice.key)}</Text>
      {notice.reload && onReload ? (
        <LinkButton
          align="flex-start"
          testID="review-reload"
          label={copyOf('firm.reload')}
          onPress={onReload}
        />
      ) : null}
    </View>
  );
}

/** The checklist of a job: each step is a tick box that saves as it is changed. */
export function ChecklistCard({
  load,
  checklist,
  progress,
  busy,
  notice,
  onTick,
  onRetry,
}: {
  load: Load<Checklist>;
  checklist: Checklist | null;
  progress: { done: number; total: number } | null;
  busy: boolean;
  notice: Notice;
  onTick: (index: number) => void;
  onRetry: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const locked = checklist?.lock !== null && checklist?.lock !== undefined;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="checklist">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.review.checklist')}
        </Text>
        {load.status === 'error' ? <PartialNote name="checklist" onRetry={onRetry} /> : null}
        {progress ? (
          <Text variant="caption" color={colors.textSecondary} testID="checklist-progress">
            {copyOf('firm.review.checklistProgress', {
              done: String(progress.done),
              total: String(progress.total),
            })}
          </Text>
        ) : null}
        {checklist && checklist.items.length === 0 ? (
          <Text>{copyOf('firm.review.checklistEmpty')}</Text>
        ) : null}
        {locked ? (
          <Text color={colors.warning}>{copyOf('firm.review.checklistLocked')}</Text>
        ) : null}
        {checklist?.items.map((item, index) => (
          <Tap
            key={`${index}-${item.text}`}
            testID={`check-${index}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.done, disabled: locked || busy }}
            disabled={locked || busy}
            onPress={() => onTick(index)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
          >
            <Text color={colors.brand}>{item.done ? '☑' : '☐'}</Text>
            <Text>{item.text}</Text>
          </Tap>
        ))}
        <NoticeLine notice={notice} onReload={onRetry} />
      </View>
    </Card>
  );
}

function CommentLine({ comment, author }: { comment: FirmComment; author: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const deleted = Boolean(comment.deletedAt);
  return (
    <View style={{ gap: 2 }} testID={`comment-${comment.id}`}>
      <Text variant="caption" color={colors.textSecondary}>
        {`${author} · ${formatDate(comment.createdAt, lang)}${comment.editedAt ? ` · ${copyOf('firm.review.edited')}` : ''}`}
      </Text>
      <Text color={deleted ? colors.textSecondary : colors.text}>
        {deleted ? copyOf('firm.review.deleted') : comment.body}
      </Text>
    </View>
  );
}

/** The comment thread of a job with the form to add to it; the "Mention" chips add `@Name` to the text. */
export function CommentsCard({
  load,
  items,
  people,
  authorName,
  busy,
  notice,
  onSend,
  onRetry,
  internal = false,
}: {
  internal?: boolean;
  load: Load<unknown>;
  items: FirmComment[];
  people: MemberName[];
  authorName: (id: string) => string;
  busy: boolean;
  notice: Notice;
  onSend: (body: string) => Promise<boolean>;
  onRetry: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={internal ? 'internal-notes' : 'comments'}>
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf(internal ? 'firm.inbox.notes.title' : 'firm.review.comments')}
        </Text>
        {internal ? (
          <View
            style={{ borderLeftWidth: 4, borderLeftColor: colors.warning, paddingLeft: space.sm }}
            testID="internal-notes-banner"
          >
            <Text variant="label">{copyOf('firm.inbox.notes.internal')}</Text>
          </View>
        ) : null}
        {load.status === 'error' ? <PartialNote name="comments" onRetry={onRetry} /> : null}
        {load.status === 'ready' && items.length === 0 ? (
          <Text color={colors.textSecondary}>{copyOf('firm.review.commentsEmpty')}</Text>
        ) : null}
        {items.map((comment) => (
          <CommentLine key={comment.id} comment={comment} author={authorName(comment.authorId)} />
        ))}
        <Field
          testID="comment-input"
          label={copyOf(internal ? 'firm.inbox.notes.label' : 'firm.review.commentLabel')}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={5000}
        />
        {picking ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {people.map((p) => (
              <ChipButton
                key={p.id}
                testID={`mention-${p.id}`}
                label={`@${p.name}`}
                onPress={() => {
                  setText((t) => withMention(t, p.name));
                  setPicking(false);
                }}
              />
            ))}
          </View>
        ) : null}
        <NoticeLine notice={notice} />
        <SecondaryButton
          testID="comment-mention"
          label={copyOf('firm.review.mention')}
          onPress={() => setPicking((v) => !v)}
        />
        <PrimaryButton
          testID="comment-send"
          label={copyOf(internal ? 'firm.inbox.notes.send' : 'firm.review.commentSend')}
          loading={busy}
          disabled={text.trim() === ''}
          onPress={() =>
            void onSend(text).then((sent) => {
              if (!sent) return;
              setText('');
              setPicking(false);
            })
          }
        />
      </View>
    </Card>
  );
}

export interface MoveForm {
  open: ReviewMove | null;
  note: string;
  nra: string;
  day: string;
  error: 'nraNumber' | 'filedAt' | null;
}

/** The review moves the job offers; "Send back" asks for a note and "File" for the NRA number and the date. */
export function ReviewMovesCard({
  moves,
  form,
  busy,
  notice,
  onStart,
  onChange,
  onConfirm,
  onCancel,
  onReload,
}: {
  moves: ReviewAction[];
  form: MoveForm;
  busy: boolean;
  notice: Notice;
  onStart: (move: ReviewAction) => void;
  onChange: (patch: Partial<MoveForm>) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onReload: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="review-moves">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.review.moves')}
        </Text>
        {moves.length === 0 ? (
          <Text color={colors.textSecondary}>{copyOf('firm.review.noMoves')}</Text>
        ) : null}
        {form.open === null
          ? moves.map((move) => (
              <ChipButton
                key={move.key}
                testID={`move-${move.key}`}
                label={move.action.label ?? copyOf(`firm.review.move.${move.key}`)}
                disabled={busy}
                onPress={() => onStart(move)}
              />
            ))
          : null}
        {form.open && asksForNote(form.open) ? (
          <Field
            testID="move-note"
            label={copyOf('firm.review.note')}
            hint={copyOf('firm.review.noteHint')}
            value={form.note}
            onChangeText={(note) => onChange({ note })}
            multiline
          />
        ) : null}
        {form.open && asksForFiling(form.open) ? (
          <>
            <Field
              testID="move-nra"
              label={copyOf('firm.review.nra')}
              value={form.nra}
              onChangeText={(nra) => onChange({ nra })}
              {...(form.error === 'nraNumber' ? { error: copyOf('firm.review.nraMissing') } : {})}
            />
            <Field
              testID="move-day"
              label={copyOf('firm.review.filedOn')}
              value={form.day}
              onChangeText={(day) => onChange({ day })}
              {...(form.error === 'filedAt' ? { error: copyOf('firm.review.dateInvalid') } : {})}
            />
          </>
        ) : null}
        {form.open ? (
          <View style={{ gap: space.sm }}>
            <PrimaryButton
              testID="move-confirm"
              label={copyOf('firm.review.confirm')}
              loading={busy}
              onPress={onConfirm}
            />
            <LinkButton
              testID="move-cancel"
              label={copyOf('firm.review.cancel')}
              onPress={onCancel}
            />
          </View>
        ) : null}
        <NoticeLine notice={notice} onReload={onReload} />
      </View>
    </Card>
  );
}
