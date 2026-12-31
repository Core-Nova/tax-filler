import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type BillingSettings, useBillingSettings } from '../hooks/useBillingSettings';
import { useCopy } from '../../../i18n/useCopy';
import { ChipButton } from './FirmParts';
import { IssuerSettings } from './IssuerSettings';

/** Days past the due date offered for the pause (the service takes 0 to 365; other values show as they are). */
export const OVERDUE_DAY_CHOICES = [0, 7, 14, 30] as const;

/**
 * The firm's billing settings that change how work goes on (AF40): pause new work of a client with an overdue invoice
 * (work-service holds it until the invoice is paid or credited) and after how many days past the due date.
 */
export function BillingSettingsView({
  settings,
  saving,
  problem,
  onChange,
}: {
  settings: BillingSettings;
  saving: boolean;
  problem: string | null;
  onChange: (change: BillingSettings) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const pause = settings.pauseOnOverdue ?? false;
  const days = settings.overdueDays ?? 0;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="billing-settings">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.billing.settings')}
        </Text>
        <Text nativeID="pause-on-overdue-label">{copyOf('firm.billing.pauseOnOverdue')}</Text>
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
          accessibilityRole="radiogroup"
          aria-labelledby="pause-on-overdue-label"
        >
          {[true, false].map((on) => (
            <ChipButton
              key={String(on)}
              testID={`pause-on-overdue-${on ? 'on' : 'off'}`}
              label={copyOf(on ? 'firm.billing.on' : 'firm.billing.off')}
              selected={pause === on}
              disabled={saving}
              onPress={() => onChange({ pauseOnOverdue: on })}
            />
          ))}
        </View>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.billing.pauseNote')}
        </Text>
        {pause ? (
          <View style={{ gap: space.xs }}>
            <Text variant="caption" color={colors.textSecondary}>
              {copyOf('firm.billing.overdueDays', { days: String(days) })}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {OVERDUE_DAY_CHOICES.map((choice) => (
                <ChipButton
                  key={choice}
                  testID={`overdue-days-${choice}`}
                  label={copyOf('firm.billing.days', { days: String(choice) })}
                  selected={choice === days}
                  disabled={saving}
                  onPress={() => onChange({ overdueDays: choice })}
                />
              ))}
            </View>
          </View>
        ) : null}
        {problem ? (
          <Text testID="billing-settings-problem" color={colors.error} accessibilityRole="alert">
            {copyOf('firm.billing.saveFailed')}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

/** More tab: shown to members who manage the firm when billing is on for it. */
export function BillingSettingsCard() {
  const { settings, saving, problem, change } = useBillingSettings();
  if (!settings) return null;
  return (
    <View style={{ gap: space.md }}>
      <BillingSettingsView
        settings={settings}
        saving={saving}
        problem={problem}
        onChange={change}
      />
      <IssuerSettings settings={settings} />
    </View>
  );
}
