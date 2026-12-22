import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { formatDate } from '../../../i18n/dates';
import { space } from '../../../theme/tokens';
import { useLoad } from '../../../api/query/useLoad';
import { useFlag } from '../../flags/useFlag';
import {
  AnswerList,
  SectionProgress,
  firmQuestionnaire,
  type QuestionnaireReview,
} from '../../clientQuestionnaire';
import { LoadGate } from './FirmParts';

/** Answered of total, sent or not, locked: one plain line each. */
function Summary({ review }: Readonly<{ review: QuestionnaireReview }>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const { progress } = review;
  const lines = [
    copyOf('firm.q.progress', {
      answered: String(progress.answered),
      total: String(progress.total),
    }),
    progress.submittedAt
      ? copyOf('firm.q.submitted', { date: formatDate(progress.submittedAt, lang) })
      : copyOf('firm.q.notSubmitted'),
    ...(progress.locked ? [copyOf('firm.q.locked')] : []),
  ];
  return (
    <View testID="firm-q-summary" style={{ gap: 2 }}>
      {lines.map((line) => (
        <Text key={line} variant="caption" color={colors.textSecondary}>
          {line}
        </Text>
      ))}
    </View>
  );
}

/**
 * The client's questionnaire on the client page (AF57, flag `portal.questionnaire`): progress by section and her
 * answers, read only, as the BFF reads them under her firm grant. Not started (or no grant): a plain empty line.
 */
export function ClientQuestionnaire({ clientId }: Readonly<{ clientId: string }>) {
  const on = useFlag('portal.questionnaire');
  if (!on) return null;
  return <QuestionnaireCard clientId={clientId} />;
}

function QuestionnaireCard({ clientId }: Readonly<{ clientId: string }>) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const colors = useColors();
  const { state, reload } = useLoad(() => firmQuestionnaire(api, clientId), `${lang}:${clientId}`);
  // 404: she has not started, gave no grant, or the flag is off for the BFF; all read as "not started"
  const empty = state.status === 'error' && /not_found$/.test(state.code);
  return (
    <Card>
      <View testID="client-questionnaire" style={{ gap: space.sm }}>
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.q.title')}
        </Text>
        {empty ? (
          <Text testID="firm-q-empty" color={colors.textSecondary}>
            {copyOf('firm.q.empty')}
          </Text>
        ) : (
          <LoadGate load={state} onRetry={reload}>
            {(review) => (
              <View style={{ gap: space.md }}>
                <Summary review={review} />
                <SectionProgress blocks={review.progress.blocks} />
                <AnswerList sections={review.sections} currency={review.currency} />
              </View>
            )}
          </LoadGate>
        )}
      </View>
    </Card>
  );
}
