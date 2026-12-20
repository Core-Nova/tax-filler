import { Platform } from 'react-native';
import { useColors, useI18n } from '../providers';
import { Text } from './ui';

/** The browser is where the choice is kept in local storage; on a phone the same keys live in the keystore. */
export const keepsChoiceInBrowser = (): boolean => Platform.OS === 'web';

/** `nativeID` of the note that belongs to the control named [control]; the control points at it (described-by). */
export const rememberedNoteId = (control: string): string => `${control}-remembered`;

/**
 * V18 (WP194 §3.6): a quiet line at a control whose choice the web app keeps in the browser's local storage. Nothing is
 * written before the person acts; the line says what then happens. Shown on the web only.
 */
export function RememberedNote({ control }: Readonly<{ control: string }>) {
  const { t } = useI18n();
  const colors = useColors();
  if (!keepsChoiceInBrowser()) return null;
  return (
    <Text
      variant="caption"
      color={colors.textSecondary}
      nativeID={rememberedNoteId(control)}
      testID={rememberedNoteId(control)}
    >
      {t('storage.rememberedNote')}
    </Text>
  );
}
