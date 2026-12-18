import { ActivityIndicator, View } from 'react-native';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { EmailPreferencesState } from '../hooks/useEmailPreferences';
import { type EmailCategory, categoryText } from '../model/emailPreferences';

export interface EmailPreferencesSectionProps {
  state: EmailPreferencesState;
  /** The category being saved. */
  busy: string | null;
  error: string | undefined;
  onToggle: (category: string, enabled: boolean) => void;
  onRetry: () => void;
}

function CategoryRow({
  item,
  busy,
  onToggle,
}: { item: EmailCategory } & Pick<EmailPreferencesSectionProps, 'busy' | 'onToggle'>) {
  const { t } = useI18n();
  const colors = useColors();
  const text = categoryText(item.category);
  const name = text ? t(text.name) : item.category;
  const stateText = t(item.enabled ? 'emailPrefs.on' : 'emailPrefs.off');
  return (
    <View
      style={{ gap: space.xs }}
      testID={`email-pref-${item.category}`}
      accessibilityRole="group"
      accessibilityLabel={name}
    >
      <Text variant="answer">{name}</Text>
      {text ? (
        <Text variant="caption" color={colors.textSecondary}>
          {t(text.hint)}
        </Text>
      ) : null}
      {item.optional ? (
        <SecondaryButton
          testID={`email-pref-${item.category}-toggle`}
          label={`${name}: ${stateText}. ${t(item.enabled ? 'emailPrefs.turnOff' : 'emailPrefs.turnOn')}`}
          onPress={() => {
            if (!busy) onToggle(item.category, !item.enabled);
          }}
        />
      ) : (
        <Text variant="caption" testID={`email-pref-${item.category}-fixed`}>
          {t('emailPrefs.fixed')}
        </Text>
      )}
    </View>
  );
}

/** "E-mail": one switch per category that can be turned off; security and service mail is shown as fixed with the reason (U11). */
export function EmailPreferencesSection({
  state,
  busy,
  error,
  onToggle,
  onRetry,
}: EmailPreferencesSectionProps) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  if (state.status === 'hidden') return null;
  return (
    <View style={{ gap: space.md }} testID="email-prefs-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('emailPrefs.title')}
      </Text>
      <Text>{t('emailPrefs.intro')}</Text>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'error' ? (
        <View style={{ gap: space.sm }}>
          <Text color={colors.error} accessibilityRole="alert" testID="email-prefs-load-error">
            {t('emailPrefs.loadFailed')}
          </Text>
          <LinkButton testID="email-prefs-retry" label={t('common.tryAgain')} onPress={onRetry} />
        </View>
      ) : null}
      {state.status === 'ready'
        ? state.categories.map((c) => (
            <CategoryRow key={c.category} item={c} busy={busy} onToggle={onToggle} />
          ))
        : null}
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="email-prefs-error">
          {errorText(error)}
        </Text>
      ) : null}
    </View>
  );
}
