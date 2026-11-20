import { View } from 'react-native';
import { PrimaryButton, Screen, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import type { Block } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { MaraAvatar } from '../../guide/components/MaraAvatar';
import type { Peek } from '../hooks/useReviewPeek';
import { provisionalAmount, reliefsCard } from '../model/reliefs';
import { EstimateBanner } from './EstimateBanner';
import { ReliefsFound } from './ReliefsFound';

/**
 * Between two blocks: the finished block, what comes next, the reliefs the engine found so far and
 * the provisional amount. The last two come from one read of the review and are left out when it
 * is loading or failed; Continue is always available.
 */
export function SectionBreakScreen({
  finished,
  next,
  peek,
  currency,
  onContinue,
}: {
  finished: Block;
  next: Block | undefined;
  peek: Peek;
  currency: string;
  onContinue: () => void;
}) {
  const colors = useColors();
  const { t, lang } = useI18n();
  const guideOn = useFlag('questionnaire.guide');
  const review = peek.status === 'ready' ? peek.review : undefined;
  const card = review ? reliefsCard(review) : undefined;
  const estimate = review ? provisionalAmount(review) : null;
  const title = t('section.doneTitle').replace('{section}', localText(finished.title, lang));
  const body = next
    ? t('section.doneBody').replace('{next}', localText(next.title, lang))
    : t('section.doneBodyLast');
  return (
    <Screen
      footer={
        <PrimaryButton testID="break-continue" label={t('common.continue')} onPress={onContinue} />
      }
    >
      <View style={{ gap: space.lg, alignItems: 'center' }}>
        {guideOn ? <MaraAvatar size={96} testID="break-avatar" /> : null}
        <Text
          variant="question"
          accessibilityRole="header"
          style={{ textAlign: 'center' }}
          testID="break-title"
        >
          {title}
        </Text>
        <Text color={colors.textSecondary} style={{ textAlign: 'center' }} testID="break-body">
          {body}
        </Text>
      </View>
      {estimate ? <EstimateBanner estimate={estimate} currency={currency} /> : null}
      {card ? <ReliefsFound card={card} currency={currency} /> : null}
      {peek.status === 'failed' ? (
        <Text color={colors.textSecondary} variant="caption" testID="break-failed">
          {t('reliefs.loadFailed')}
        </Text>
      ) : null}
    </Screen>
  );
}
