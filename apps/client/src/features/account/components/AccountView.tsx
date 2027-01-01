import { ScrollView, View } from 'react-native';
import { SignOutAction } from '../../../components/SignOutAction';
import { LinkButton, Screen, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { ExportState } from '../hooks/useDataExport';
import type { SessionsState } from '../hooks/useSessions';
import { LegalSection } from '../../legal/components/LegalSection';
import { HelpSection } from '../../help/components/HelpSection';
import { ObligationsSection } from '../../obligations';
import { ConsentsSection, type ConsentsSectionProps } from './ConsentsSection';
import { DeleteSection, type DeleteSectionProps } from './DeleteSection';
import {
  EmailChangeSection,
  type EmailChangeSectionProps,
  EmailConfirmBanner,
} from './EmailChangeSection';
import type { EmailConfirmState } from '../hooks/useEmailChange';
import { CookieSettingsSection } from '../../cookieConsent';
import { BiometricLockSection } from '../../settings/components/BiometricLockSection';
import { ThemeSection } from '../../settings/components/ThemeSection';
import {
  EmailPreferencesSection,
  type EmailPreferencesSectionProps,
} from './EmailPreferencesSection';
import { ExportSection } from './ExportSection';
import type { GoogleNotice } from '../model/signIn';
import { GoogleNoticeBanner } from './GoogleNoticeBanner';
import { PasswordChangeSection, type PasswordChangeSectionProps } from './PasswordChangeSection';
import { SessionsSection } from './SessionsSection';
import { SignInMethodsSection, type SignInMethodsProps } from './SignInMethodsSection';
import { PlanConfirmationFromLink, PlansSection } from '../../plans';
import { TierSection, type TierSectionProps } from './TierSection';
import '../../../i18n/settingsCatalog';

export interface AccountViewProps {
  sessions: {
    state: SessionsState;
    busy: string | null;
    error: string | undefined;
    /** How many devices the last "sign out all others" ended (G17). */
    othersEnded?: number | undefined;
    onSignOut: (id: string) => void;
    onSignOutOthers: () => void;
    onSignOutAll: () => void;
    onRetry: () => void;
  };
  signIn: SignInMethodsProps;
  /** "Change password" (G17a); absent in tests that do not look at it. */
  password?: PasswordChangeSectionProps | undefined;
  /** "Change e-mail" (G17a) and the result of opening its link. */
  email?:
    | (EmailChangeSectionProps & {
        confirmation: EmailConfirmState;
        onDismissConfirmation: () => void;
      })
    | undefined;
  /** The one-time result of linking Google, from the return address. */
  notice: { value: GoogleNotice | undefined; onDismiss: () => void };
  data: { state: ExportState; onStart: () => void };
  /** E-mail per category (U11); the section hides itself while the flag is off. */
  emailPrefs?: EmailPreferencesSectionProps | undefined;
  /** What was accepted and when (D15). */
  consents: ConsentsSectionProps;
  deletion: DeleteSectionProps;
  onHome: () => void;
  /** Opens "Who saw my data". */
  onDataAccess: () => void;
  /** Opens "Phone and texts" (AF21); absent while the flag `identity.phone_number` is off. */
  onPhone?: (() => void) | undefined;
  /** Opens the notification settings (O06); absent while the flag `notifications.account_events` is off. */
  onNotifications?: (() => void) | undefined;
  /** Opens "Become an accountant" (N01); absent while the flag `accountant.network` is off. */
  onAccountant?: (() => void) | undefined;
  /** "Account type" (AC02); it then holds the way to "Become an accountant" (its `onUpgrade`) instead of the plain button. */
  tier?: TierSectionProps | undefined;
  /** Opens the accountant workspace area (AC11); given only to accountant-tier accounts. */
  onWorkspace?: (() => void) | undefined;
  /** Signs out of this device after the "Sign out?" dialog (DM07); absent in tests that do not look at it. */
  onSignOut?: () => void;
}

/** "Who saw my data": a short line and the way to the list. */
function DataAccessSection({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="access-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.access.title')}
      </Text>
      <Text>{t('account.access.intro')}</Text>
      <SecondaryButton
        testID="open-data-access"
        label={t('account.access.open')}
        onPress={onOpen}
      />
    </View>
  );
}

/** "Notifications": a short line and the way to the settings. */
function NotificationsSection({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="notifications-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.notifications.title')}
      </Text>
      <Text>{t('account.notifications.intro')}</Text>
      <SecondaryButton
        testID="open-notifications"
        label={t('account.notifications.open')}
        onPress={onOpen}
      />
    </View>
  );
}

/** "Phone and texts": a short line and the way to the phone number, Viber and "Stop texts" (AF21). */
function PhoneEntrySection({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="phone-entry-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('phone.entry.title')}
      </Text>
      <Text>{t('phone.entry.intro')}</Text>
      <SecondaryButton testID="open-phone" label={t('phone.entry.open')} onPress={onOpen} />
    </View>
  );
}

/** The account and privacy screen: password and e-mail, devices, "Download my data", "Who saw my data", "Delete my account". Separate from the route so a test can render it. */
export function AccountView({
  sessions,
  signIn,
  password,
  email,
  notice,
  data,
  consents,
  emailPrefs,
  deletion,
  onHome,
  onDataAccess,
  onPhone,
  onNotifications,
  onAccountant,
  tier,
  onWorkspace,
  onSignOut,
}: AccountViewProps) {
  const { t } = useI18n();
  return (
    <Screen
      footer={<LinkButton testID="account-home" label={t('account.home')} onPress={onHome} />}
    >
      <ScrollView contentContainerStyle={{ gap: space.xl, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="account-title">
          {t('account.title')}
        </Text>
        <GoogleNoticeBanner {...notice} />
        <PlanConfirmationFromLink />
        {email ? (
          <EmailConfirmBanner value={email.confirmation} onDismiss={email.onDismissConfirmation} />
        ) : null}
        <SignInMethodsSection {...signIn} />
        {password ? <PasswordChangeSection {...password} /> : null}
        {email ? <EmailChangeSection {...email} /> : null}
        <SessionsSection {...sessions} />
        <ConsentsSection {...consents} />
        <PlansSection />
        <ExportSection {...data} />
        <ThemeSection />
        {onPhone ? <PhoneEntrySection onOpen={onPhone} /> : null}
        <BiometricLockSection />
        {onNotifications ? <NotificationsSection onOpen={onNotifications} /> : null}
        {emailPrefs ? <EmailPreferencesSection {...emailPrefs} /> : null}
        <DataAccessSection onOpen={onDataAccess} />
        <LegalSection />
        <ObligationsSection />
        <HelpSection />
        <CookieSettingsSection />
        {tier ? <TierSection {...tier} /> : null}
        {onWorkspace ? (
          <SecondaryButton
            testID="open-accountant-workspace"
            label={t('aw.open')}
            onPress={onWorkspace}
          />
        ) : null}
        {!tier && onAccountant ? (
          <SecondaryButton
            testID="open-accountant-profile"
            label={t('account.accountant.open')}
            onPress={onAccountant}
          />
        ) : null}
        <DeleteSection {...deletion} />
        {onSignOut ? <SignOutAction onSignOut={onSignOut} /> : null}
      </ScrollView>
    </Screen>
  );
}
