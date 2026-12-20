import { Modal, ScrollView, View, useWindowDimensions } from 'react-native';
import { modalAnimation } from '../../../components/modalAnimation';
import { LinkButton, Text, Tap } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, fixed, radius, size, space } from '../../../theme/tokens';

/** Width of the side panel on a desktop screen. */
const PANEL_WIDTH = 420;

/**
 * "Why do we ask?": the question's help text from the server in a sheet. On a phone it rises from
 * the bottom (560 wide from the tablet width); from the desktop width it is a panel on the right. Escape, the backdrop and the
 * Close button all close it, and focus stays inside while it is open (the modal does that).
 */
export function HelpSheet({
  visible,
  text,
  onClose,
}: {
  visible: boolean;
  text: string;
  onClose: () => void;
}) {
  const colors = useColors();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const side = width >= breakpoints.desktop;
  const tablet = !side && width >= breakpoints.tablet;
  return (
    <Modal
      visible={visible}
      transparent
      animationType={modalAnimation(side ? 'fade' : 'slide')}
      onRequestClose={onClose}
      accessibilityViewIsModal
    >
      <View
        style={{
          flex: 1,
          justifyContent: side ? 'flex-start' : 'flex-end',
          alignItems: side ? 'flex-end' : tablet ? 'center' : 'stretch',
        }}
      >
        <Tap
          testID="help-backdrop"
          accessibilityRole="button"
          accessibilityLabel={t('help.close')}
          onPress={onClose}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: fixed.helpScrim,
          }}
        />
        <View
          testID="help-sheet"
          accessibilityRole="none"
          role="dialog"
          aria-modal
          aria-label={t('help.sheetTitle')}
          style={{
            backgroundColor: colors.surface,
            padding: size.screenPadding,
            gap: space.md,
            ...(side
              ? { width: PANEL_WIDTH, maxWidth: '100%', height: '100%' }
              : {
                  ...(tablet ? { width: size.phoneColumn, maxWidth: '100%' } : {}),
                  maxHeight: '80%',
                  borderTopLeftRadius: radius.card,
                  borderTopRightRadius: radius.card,
                }),
          }}
        >
          <Text variant="title" accessibilityRole="header" aria-level={2}>
            {t('help.sheetTitle')}
          </Text>
          <ScrollView style={{ flexShrink: 1 }}>
            <Text testID="help-text">{text}</Text>
          </ScrollView>
          <LinkButton testID="help-close" label={t('help.close')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
