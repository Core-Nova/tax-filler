import { useState } from 'react';
import { View } from 'react-native';
import { Announcement } from '../../../components/announcer';
import { Card, Field, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import { useCopy } from '../../firm/hooks/useCopy';
import { formatDate } from '../../firm/model/dates';
import { useFeedback } from '../hooks/useFeedback';
import { SCORES, titleKey } from '../model/feedback';

/**
 * The one-tap rating (AF43): shown in the portal after a job was filed or the firm replied, at most one a day, nothing
 * when there is nothing to ask. A tap on 1 to 5 saves at once; the answer stays open to change for 7 days, with an optional
 * short comment saved by its own button.
 */
export function FeedbackCard() {
  const { item, busy, problem, send } = useFeedback();
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const [draft, setDraft] = useState('');
  if (!item) return null;
  const rated = item.score !== undefined;
  const until = item.changeableUntil ? formatDate(item.changeableUntil, lang) : '';
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="feedback-card">
        <Text variant="answer">{copyOf(titleKey(item))}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.feedback.scale')}
        </Text>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {SCORES.map((score) => (
            <ChipButton
              key={score}
              testID={`feedback-score-${score}`}
              label={String(score)}
              selected={item.score === score}
              disabled={busy}
              onPress={() => send(item, score, draft.trim() || undefined)}
            />
          ))}
        </View>
        {rated ? (
          <View style={{ gap: space.sm }}>
            <Text variant="caption" color={colors.textSecondary} testID="feedback-thanks">
              {copyOf('portal.feedback.thanks', { date: until })}
            </Text>
            <Announcement message={copyOf('portal.feedback.thanks', { date: until })} />
            <Field
              testID="feedback-comment"
              label={copyOf('portal.feedback.comment')}
              value={draft || (item.comment ?? '')}
              onChangeText={setDraft}
            />
            <ChipButton
              testID="feedback-save-comment"
              label={copyOf('portal.feedback.saveComment')}
              disabled={busy || draft.trim() === ''}
              onPress={() => send(item, item.score ?? 0, draft.trim())}
            />
          </View>
        ) : null}
        {problem ? (
          <Text
            variant="caption"
            color={colors.error}
            accessibilityRole="alert"
            testID="feedback-problem"
          >
            {copyOf(
              problem === 'feedback_closed' ? 'portal.feedback.closed' : 'portal.feedback.failed',
            )}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
