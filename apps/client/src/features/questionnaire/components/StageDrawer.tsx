import { Modal, ScrollView, View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { fixed, size, space } from '../../../theme/tokens';
import type { StageEntry } from '../model/frameLayout';
import { StageList } from './StageList';

/**
 * Tablet: the stage list as a drawer from the left, opened from the stage name in the progress
 * header. The modal keeps focus inside; Escape, a press on the backdrop (not a stop for the keyboard) and Close all call `onClose`, and
 * the screen returns focus to the opener.
 */
export function StageDrawer({
  visible,
  entries,
  onOpen,
  onClose,
}: {
  visible: boolean;
  entries: StageEntry[];
  onOpen: (e: StageEntry) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      accessibilityViewIsModal
    >
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View
          testID="stage-drawer"
          role="dialog"
          aria-modal
          accessibilityViewIsModal
          aria-label={t('frame.stagesOpen')}
          style={{
            width: size.stageList + 2 * space.lg,
            maxWidth: '100%',
            height: '100%',
            backgroundColor: colors.surface,
            padding: space.lg,
            gap: space.md,
          }}
        >
          <Text variant="title" accessibilityRole="header" aria-level={2}>
            {t('frame.stagesOpen')}
          </Text>
          <ScrollView style={{ flexShrink: 1 }}>
            <StageList entries={entries} onOpen={onOpen} />
          </ScrollView>
          <LinkButton testID="stage-drawer-close" label={t('help.close')} onPress={onClose} />
        </View>
        <View
          testID="stage-drawer-backdrop"
          onStartShouldSetResponder={() => true}
          onResponderRelease={onClose}
          style={{ flex: 1, backgroundColor: fixed.helpScrim }}
        />
      </View>
    </Modal>
  );
}
