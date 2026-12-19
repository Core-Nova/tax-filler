import { ScrollView, View } from 'react-native';
import { FixItCard } from '../../../components/FixItCard';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { EditTarget, MissingItem } from '../../../api/finishTypes';

const TITLE: Record<MissingItem['kind'], MessageKey> = {
  QUESTION: 'finish.missingAnswer',
  DOCUMENT: 'finish.missingDocument',
  DETAIL: 'finish.missingDetail',
};

/** "To finish": one card per missing thing; each opens the exact place. */
export function FinishView({
  items,
  onOpen,
  onReview,
  onHome,
}: {
  items: MissingItem[];
  onOpen: (target: EditTarget) => void;
  onReview: () => void;
  onHome: () => void;
}) {
  const colors = useColors();
  const { t, lang } = useI18n();
  const done = items.length === 0;
  return (
    <Screen
      footer={
        <>
          {done ? (
            <PrimaryButton testID="finish-review" label={t('finish.toReview')} onPress={onReview} />
          ) : null}
          <LinkButton testID="home" label={t('interview.home')} onPress={onHome} />
        </>
      }
    >
      <ScrollView contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="finish-title">
          {t('finish.title')}
        </Text>
        <Text color={colors.textSecondary}>{done ? t('finish.allDone') : t('finish.intro')}</Text>
        <View style={{ gap: space.md }} testID="finish-list">
          {items.map((item) => (
            <FixItCard
              key={`${item.kind}:${item.key}`}
              testID={`fixit-${item.kind}-${item.key}`}
              title={t(TITLE[item.kind])}
              reason={localText(item.reason, lang)}
              openLabel={t('finish.open')}
              onPress={() => onOpen(item.target)}
            />
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
