import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { useCopy } from '../../firm/hooks/useCopy';
import { formatDate } from '../../firm/model/dates';
import { useAway } from '../hooks/useAway';

/** "Your accountant is away until 10.12, a colleague replies" above the chat; nothing while nobody is away. */
export function AwayBanner() {
  const line = useAway();
  const copyOf = useCopy();
  const { lang } = useI18n();
  if (!line) return null;
  const text = copyOf(line.key, {
    date: formatDate(line.until, lang),
    member: line.member ?? '',
    cover: line.cover ?? '',
  });
  return (
    <Card>
      <View testID="away-banner" accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Text>{text}</Text>
      </View>
    </Card>
  );
}
