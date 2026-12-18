import type { ComponentRef, RefObject } from 'react';
import { View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, space, stroke } from '../../../theme/tokens';

/**
 * The large drop area: files can be dropped on it, and the real "choose from your computer"
 * button inside it does the same, so dropping is never the only way.
 */
export function DropArea({
  areaRef,
  dragging,
  over,
  onChoose,
}: {
  areaRef: RefObject<ComponentRef<typeof View> | null>;
  /** Files are being dragged over the page. */
  dragging: boolean;
  /** ...and are over this area. */
  over: boolean;
  onChoose: () => void;
}) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View
      ref={areaRef}
      role="group"
      aria-label={t('drop.label')}
      testID="drop-area"
      style={{
        alignItems: 'center',
        gap: space.md,
        padding: space.xl,
        borderRadius: radius.card,
        borderWidth: stroke.strong,
        borderStyle: 'dashed',
        borderColor: dragging ? colors.brand : colors.outline,
        backgroundColor: over ? colors.brandTint : colors.surface,
      }}
    >
      <Text
        variant="title"
        accessibilityRole="header"
        aria-level={2}
        style={{ textAlign: 'center' }}
      >
        {over ? t('drop.active') : t('drop.title')}
      </Text>
      <Text color={colors.textSecondary} style={{ textAlign: 'center' }}>
        {t('drop.hint')}
      </Text>
      <SecondaryButton testID="drop-choose" label={t('drop.choose')} onPress={onChoose} />
    </View>
  );
}
