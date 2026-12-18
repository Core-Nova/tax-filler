import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space, stroke } from '../../../theme/tokens';
import type { ConsentPurpose } from '../model/consent';

/**
 * One purpose as a switch the person turns on or off. The state is in words ("On" / "Off") and in the frame, never in
 * colour alone; the whole row is the tap target (at least 48 pt) and has role `switch` with its checked state.
 */
export function PurposeSwitch({
  purpose,
  checked,
  onChange,
}: {
  purpose: ConsentPurpose;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const descriptionId = `cookie-purpose-${purpose}-body`;
  const title = t(`cookies.purpose.${purpose}.title` as MessageKey);
  return (
    <Tap
      testID={`cookie-purpose-${purpose}`}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked }}
      aria-checked={checked}
      aria-describedby={descriptionId}
      onPress={() => onChange(!checked)}
      style={{
        minHeight: size.touchTarget,
        gap: space.xs,
        padding: space.md,
        borderRadius: radius.input,
        borderWidth: checked ? stroke.strong : stroke.regular,
        borderColor: checked ? colors.brand : colors.outline,
        backgroundColor: colors.surface,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Text variant="answer">{title}</Text>
        <Text variant="label" color={checked ? colors.brand : colors.textSecondary}>
          {t(checked ? 'cookies.on' : 'cookies.off')}
        </Text>
      </View>
      <Text variant="caption" color={colors.textSecondary} nativeID={descriptionId}>
        {t(`cookies.purpose.${purpose}.body` as MessageKey)}
      </Text>
    </Tap>
  );
}
