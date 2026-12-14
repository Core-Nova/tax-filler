import { useState } from 'react';
import { Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';

/** First stop of the page: hidden until it has focus, then jumps over everything to the question. */
export function SkipLink({ onPress }: { onPress: () => void }) {
  const colors = useColors();
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  return (
    <Tap
      testID="skip-link"
      accessibilityRole="button"
      onFocus={() => setShown(true)}
      onBlur={() => setShown(false)}
      onPress={onPress}
      style={{
        position: 'absolute',
        top: space.sm,
        left: space.sm,
        zIndex: 10,
        paddingHorizontal: space.lg,
        justifyContent: 'center',
        borderRadius: radius.pill,
        backgroundColor: colors.brand,
        // out of sight until focused, but still in the tab order (not display:none)
        opacity: shown ? 1 : 0,
        pointerEvents: shown ? 'auto' : 'none',
      }}
    >
      <Text variant="label" color={colors.onBrand}>
        {t('frame.skip')}
      </Text>
    </Tap>
  );
}
