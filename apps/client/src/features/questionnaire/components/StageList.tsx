import { View } from 'react-native';
import { Text, Tap } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space } from '../../../theme/tokens';
import type { StageEntry } from '../model/frameLayout';

const SYMBOL = { done: '✓', current: '●', todo: '○' } as const;

/** One stage: its name, then the state in words (never colour alone). A done stage may be a button. */
function StageRow({ entry, onOpen }: { entry: StageEntry; onOpen: (e: StageEntry) => void }) {
  const colors = useColors();
  const { t } = useI18n();
  const current = entry.state === 'current';
  const word = t(`interview.stage.${entry.state}`);
  const body = (
    <View style={{ gap: space.xs, flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View aria-hidden>
          <Text variant="label" color={colors.textSecondary}>
            {SYMBOL[entry.state]}
          </Text>
        </View>
        <Text variant="label" color={entry.state === 'todo' ? colors.textSecondary : colors.text}>
          {entry.title}
        </Text>
      </View>
      <Text variant="caption" color={colors.textSecondary} testID={`stage-state-${entry.key}`}>
        {word}
      </Text>
    </View>
  );
  const box = {
    minHeight: size.touchTarget,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.tile,
    backgroundColor: current ? colors.brandTint : undefined,
    flexDirection: 'row',
  } as const;
  if (!entry.openAt) {
    return (
      <View
        role="listitem"
        aria-current={current ? 'step' : undefined}
        testID={`stage-${entry.key}`}
        style={box}
      >
        {body}
      </View>
    );
  }
  return (
    <View role="listitem" testID={`stage-${entry.key}`}>
      <Tap
        accessibilityRole="button"
        testID={`stage-open-${entry.key}`}
        onPress={() => onOpen(entry)}
        style={box}
      >
        {body}
      </Tap>
    </View>
  );
}

/**
 * The stages of the return with their state in words. A stage that is done and whose first
 * question the app knows opens with a press; the others are text.
 */
export function StageList({
  entries,
  onOpen,
}: {
  entries: StageEntry[];
  onOpen: (e: StageEntry) => void;
}) {
  const { t } = useI18n();
  return (
    <View role="navigation" aria-label={t('interview.stages')} testID="stage-list">
      <View role="list" style={{ gap: space.xs }}>
        {entries.map((e) => (
          <StageRow key={e.key} entry={e} onOpen={onOpen} />
        ))}
      </View>
    </View>
  );
}
