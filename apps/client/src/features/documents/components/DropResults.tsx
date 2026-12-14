import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type DropItem, summarize } from '../model/dropQueue';

const MARK = { waiting: '…', uploading: '↑', done: '✓', failed: '⚠' } as const;

/** One file: its name and what happened to it, in words; a failed file also says why. */
function Row({ item }: { item: DropItem }) {
  const colors = useColors();
  const { t, errorText } = useI18n();
  const words = fill(t(`drop.${item.state}`), { percent: item.percent });
  const failed = item.state === 'failed';
  return (
    <View role="listitem" testID={`drop-row-${item.id}`} style={{ gap: space.xs }}>
      <Text variant="label" color={failed ? colors.error : colors.text}>
        {`${MARK[item.state]} ${item.name}`}
      </Text>
      <Text variant="caption" color={failed ? colors.error : colors.textSecondary}>
        {failed && item.code ? `${words}: ${errorText(item.code)}` : words}
      </Text>
    </View>
  );
}

/** The files given to the drop area, one row each, with a summary read out politely. */
export function DropResults({ items, onClear }: { items: DropItem[]; onClear: () => void }) {
  const colors = useColors();
  const { t } = useI18n();
  if (items.length === 0) return null;
  const sum = summarize(items);
  return (
    <View testID="drop-results" style={{ gap: space.sm }}>
      <Text
        aria-live="polite"
        color={colors.textSecondary}
        accessibilityRole="header"
        aria-level={2}
        testID="drop-summary"
      >
        {fill(t('drop.summary'), { done: sum.done, total: sum.total, failed: sum.failed })}
      </Text>
      <View role="list" aria-label={t('drop.results')} style={{ gap: space.md }}>
        {items.map((item) => (
          <Row key={item.id} item={item} />
        ))}
      </View>
      {sum.working === 0 ? (
        <LinkButton
          testID="drop-clear"
          label={t('drop.clear')}
          align="flex-start"
          onPress={onClear}
        />
      ) : null}
    </View>
  );
}
