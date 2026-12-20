import { View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import {
  RememberedNote,
  keepsChoiceInBrowser,
  rememberedNoteId,
} from '../../../components/RememberedNote';
import { Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n, useTheme } from '../../../providers';
import { THEME_MODES } from '../../../theme/themeMode';
import { space } from '../../../theme/tokens';

/** "Appearance": System, Light or Dark as a group of choices; the change applies at once and is kept. */
export function ThemeSection() {
  const { t } = useI18n();
  const colors = useColors();
  const { mode, setMode } = useTheme();
  return (
    <View style={{ gap: space.md }} testID="theme-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('theme.title')}
      </Text>
      <Text>{t('theme.body')}</Text>
      <View
        style={{ gap: space.sm }}
        accessibilityRole="radiogroup"
        accessibilityLabel={t('theme.title')}
        aria-describedby={keepsChoiceInBrowser() ? rememberedNoteId('theme') : undefined}
      >
        {THEME_MODES.map((m) => (
          <AnswerTile
            key={m}
            testID={`theme-${m}`}
            label={t(`theme.${m}` as MessageKey)}
            selected={mode === m}
            onPress={() => setMode(m)}
          />
        ))}
      </View>
      <RememberedNote control="theme" />
    </View>
  );
}
