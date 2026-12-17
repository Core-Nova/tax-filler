import { View } from 'react-native';
import { useColors } from '../../../providers';
import { radius, size } from '../../../theme/tokens';

/** A bar read out as a progress bar with its value (0 to 100), named by `label`. */
export function UploadProgressBar({
  label,
  percent,
  testID,
}: {
  label: string;
  percent: number;
  testID?: string;
}) {
  const colors = useColors();
  const now = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now }}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={now}
      testID={testID}
      style={{
        height: size.progressBar,
        borderRadius: radius.pill,
        backgroundColor: colors.border,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          height: size.progressBar,
          width: `${now}%`,
          borderRadius: radius.pill,
          backgroundColor: colors.brand,
        }}
      />
    </View>
  );
}
