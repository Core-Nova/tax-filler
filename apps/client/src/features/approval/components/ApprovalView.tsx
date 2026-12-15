import { ScrollView, View } from 'react-native';
import {
  Field,
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ResultCard } from '../../finish/components/ReviewView';
import type { Review } from '../../finish/model/types';
import { type ApprovalMode, NOTE_MAX } from '../model/approval';

export type ApprovalDone = 'approved' | 'sentBack';

export interface ApprovalViewProps {
  review: Review;
  mode: ApprovalMode;
  /** The day the accountant sent it (N07), already formatted; null when unknown or the reader prepared it. */
  preparedOn: string | null;
  done: ApprovalDone | null;
  note: string;
  /** Text of what is wrong with the note or of a refusal (already translated). */
  error: string | undefined;
  busy: boolean;
  onNote: (note: string) => void;
  onApprove: () => void;
  onSendBack: () => void;
  onDetails: () => void;
  onHome: () => void;
}

function SendBackForm(props: ApprovalViewProps) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="approval-send-back">
      <Text variant="title" accessibilityRole="header">
        {t('approval.sendBack.title')}
      </Text>
      <Field
        testID="approval-note"
        label={t('approval.sendBack.note')}
        hint={t('approval.sendBack.hint')}
        value={props.note}
        onChangeText={props.onNote}
        multiline
        maxLength={NOTE_MAX + 100}
      />
      <Text variant="caption" color={colors.textSecondary} testID="approval-note-count">
        {fill(t('approval.sendBack.count'), { used: props.note.trim().length, max: NOTE_MAX })}
      </Text>
      <SecondaryButton
        testID="approval-send-back-submit"
        label={t('approval.sendBack.submit')}
        onPress={props.busy ? () => undefined : props.onSendBack}
      />
    </View>
  );
}

function Decisions(props: ApprovalViewProps) {
  const { t } = useI18n();
  const colors = useColors();
  if (props.mode === 'notWaiting') {
    return <Text testID="approval-not-waiting">{t('approval.notWaiting')}</Text>;
  }
  if (props.mode === 'actingNote') {
    return <Text testID="approval-acting-note">{t('approval.actingNote')}</Text>;
  }
  return (
    <>
      {props.error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="approval-error">
          {props.error}
        </Text>
      ) : null}
      <PrimaryButton
        testID="approval-approve"
        label={t('approval.approve')}
        loading={props.busy}
        onPress={props.onApprove}
      />
      <SendBackForm {...props} />
    </>
  );
}

function Finished({ done, onHome }: { done: ApprovalDone; onHome: () => void }) {
  const { t } = useI18n();
  return (
    <Screen
      footer={<LinkButton testID="approval-home" label={t('approval.home')} onPress={onHome} />}
    >
      <Text variant="question" accessibilityRole="header" testID="approval-title">
        {t('approval.title')}
      </Text>
      <Text testID="approval-done">
        {done === 'approved' ? t('approval.approved') : t('approval.sentBack')}
      </Text>
    </Screen>
  );
}

/** The client's approval of a return an accountant prepared (N13): approve it, or send it back with a reason. */
export function ApprovalView(props: ApprovalViewProps) {
  const { t } = useI18n();
  if (props.done) return <Finished done={props.done} onHome={props.onHome} />;
  const { review } = props;
  return (
    <Screen
      footer={
        <LinkButton testID="approval-home" label={t('approval.home')} onPress={props.onHome} />
      }
    >
      <ScrollView
        contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="question" accessibilityRole="header" testID="approval-title">
          {t('approval.title')}
        </Text>
        <Text>{t('approval.intro')}</Text>
        {props.preparedOn ? (
          <Text variant="caption" testID="approval-prepared">
            {fill(t('approval.preparedBy'), { date: props.preparedOn })}
          </Text>
        ) : null}
        <ResultCard result={review.result} currency={review.case.currency} />
        {review.case.statusNote ? (
          <Text variant="caption" testID="approval-status-note">
            {review.case.statusNote}
          </Text>
        ) : null}
        <LinkButton
          testID="approval-details"
          label={t('approval.details')}
          onPress={props.onDetails}
          align="flex-start"
        />
        <Decisions {...props} />
      </ScrollView>
    </Screen>
  );
}
