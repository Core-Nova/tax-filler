import type { ReactNode } from 'react';
import { Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../providers';
import { fixed, radius, size, space } from '../theme/tokens';
import { modalAnimation } from './modalAnimation';
import { Tap } from './ui';

interface BottomSheetProps {
  visible: boolean;
  /** Read out when the sheet opens. */
  label: string;
  /** The name of the darkened page behind the sheet, which closes it. */
  closeLabel: string;
  onClose: () => void;
  testID: string;
  children: ReactNode;
}

/** The app's bottom sheet: modal, over a darkened page, a centred column on wide screens. Esc and the page behind close it. */
export function BottomSheet(props: Readonly<BottomSheetProps>) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={props.visible}
      transparent
      animationType={modalAnimation('slide')}
      onRequestClose={props.onClose}
      accessibilityViewIsModal
    >
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: fixed.captureScrim }}>
        <Tap
          accessibilityRole="button"
          accessibilityLabel={props.closeLabel}
          onPress={props.onClose}
          style={{ flex: 1 }}
        />
        <View
          testID={props.testID}
          role="dialog"
          aria-label={props.label}
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.card,
            borderTopRightRadius: radius.card,
            padding: space.xl,
            paddingBottom: space.xl + insets.bottom,
            gap: space.lg,
            maxHeight: '90%',
            width: '100%',
            maxWidth: size.phoneColumn,
            alignSelf: 'center',
          }}
        >
          {props.children}
        </View>
      </View>
    </Modal>
  );
}
