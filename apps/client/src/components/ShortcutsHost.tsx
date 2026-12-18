import { useCallback, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { SHORTCUT_ROWS, useShortcuts } from '../interview/shortcuts';
import { useColors, useI18n } from '../providers';
import { fixed, radius, size, space } from '../theme/tokens';
import { printHide } from '../web/print';
import { LinkButton, Tap, Text } from './ui';

/** The "Keyboard shortcuts" dialog: a list of keys and what they do. Closed by Escape, the backdrop or the button. */
export function ShortcutsDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View
        {...printHide}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg }}
      >
        <Tap
          testID="shortcuts-backdrop"
          accessibilityRole="button"
          accessibilityLabel={t('shortcuts.close')}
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
          testID="shortcuts-dialog"
          role="dialog"
          aria-modal
          aria-label={t('shortcuts.title')}
          style={{
            width: '100%',
            maxWidth: size.phoneColumn,
            maxHeight: '100%',
            backgroundColor: colors.surface,
            borderRadius: radius.card,
            padding: size.screenPadding,
            gap: space.md,
          }}
        >
          <Text variant="title" accessibilityRole="header" aria-level={2}>
            {t('shortcuts.title')}
          </Text>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space.sm }}>
            {SHORTCUT_ROWS.map((row) => (
              <View
                key={row.label}
                style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}
              >
                <Text style={{ flex: 1 }}>{t(row.label)}</Text>
                <Text variant="answer" testID={`shortcut-keys-${row.label}`}>
                  {row.keys}
                </Text>
              </View>
            ))}
          </ScrollView>
          <LinkButton testID="shortcuts-close" label={t('shortcuts.close')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/** Mounted once at the root: "?" opens the dialog, Escape closes it. Does nothing on a phone. */
export function ShortcutsHost() {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  useShortcuts({ help: show, close: hide });
  return <ShortcutsDialog visible={open} onClose={hide} />;
}
