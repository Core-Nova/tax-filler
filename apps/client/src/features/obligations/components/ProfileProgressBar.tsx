import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { progressPercent } from '../../../interview/logic';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { UploadProgressBar } from '../../documents/components/UploadProgressBar';
import type { ProfileProgress } from '../model/profile';

/** How many of the questions asked so far are answered; the total follows the answers. */
export function ProfileProgressBar({ progress }: Readonly<{ progress: ProfileProgress }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const label = copyOf('obligations.progress', {
    answered: String(progress.answered),
    total: String(progress.total),
  });
  return (
    <View style={{ gap: space.xs }}>
      <UploadProgressBar
        testID="obligation-progress"
        label={label}
        percent={progressPercent(progress)}
      />
      <Text variant="caption" color={colors.textSecondary} testID="obligation-progress-text">
        {label}
      </Text>
    </View>
  );
}
