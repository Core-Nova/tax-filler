import type { RecordType } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Card, SecondaryButton, Text } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useHandBack } from '../hooks/useHandBack';
import { formatDate } from '../../../i18n/dates';

/**
 * "While you were away" (AF05): what the cover took of the returning member's tasks and inbox, as counts, with a way
 * into the first of each. Nothing when there is nothing to hand back; "Hide" removes it for the session.
 */
export function HandBackCard({
  onOpen,
  onSeeAll,
}: {
  onOpen: (type: RecordType, id: string) => void;
  onSeeAll?: () => void;
}) {
  const { lines, dismiss } = useHandBack();
  const copyOf = useCopy();
  const { lang } = useI18n();
  if (!lines) return null;
  const { firstTask, firstItem } = lines;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="hand-back">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.handBack.title')}
        </Text>
        <Text>
          {copyOf('firm.handBack.period', {
            from: formatDate(lines.from, lang),
            to: formatDate(lines.to, lang),
          })}
        </Text>
        {lines.tasks > 0 ? (
          <Text testID="hand-back-tasks">
            {copyOf('firm.handBack.tasks', {
              n: String(lines.tasks),
              open: String(lines.tasksOpen),
            })}
          </Text>
        ) : null}
        {lines.items > 0 ? (
          <Text testID="hand-back-items">
            {copyOf('firm.handBack.items', {
              n: String(lines.items),
              open: String(lines.itemsOpen),
            })}
          </Text>
        ) : null}
        {lines.partial ? <Text variant="caption">{copyOf('firm.handBack.partial')}</Text> : null}
        {firstTask ? (
          <SecondaryButton
            testID="hand-back-open-task"
            label={copyOf('firm.handBack.openTask')}
            onPress={() => onOpen('tasks', firstTask)}
          />
        ) : null}
        {firstItem ? (
          <SecondaryButton
            testID="hand-back-open-item"
            label={copyOf('firm.handBack.openItem')}
            onPress={() => onOpen('triage-items', firstItem)}
          />
        ) : null}
        {onSeeAll ? (
          <SecondaryButton
            testID="hand-back-all"
            label={copyOf('firm.handBack.seeAll')}
            onPress={onSeeAll}
          />
        ) : null}
        <SecondaryButton
          testID="hand-back-dismiss"
          label={copyOf('firm.handBack.dismiss')}
          onPress={dismiss}
        />
      </View>
    </Card>
  );
}
