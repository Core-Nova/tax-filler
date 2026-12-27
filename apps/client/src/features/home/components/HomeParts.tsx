import { View } from 'react-native';
import { SignOutAction } from '../../../components/SignOutAction';
import { Card, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import type { MainAction } from '../model/home';
import { signedInLabel } from '../model/home';

/** The words of the main button: Start or Continue, with the return's year when there is a return. */
function mainLabel(action: MainAction, t: (key: MessageKey) => string): string {
  if (action.year === null) return action.started ? t('home.continue') : t('home.start');
  const key = action.started ? 'home.continueYear' : 'home.startYear';
  return fill(t(key), { year: String(action.year) });
}

/**
 * Start or Continue. The wrapper's id tells the two states apart for the phone flows (`start-return`, `continue-return`);
 * the button keeps `start-interview` for the browser specs.
 */
export function MainButton({
  action,
  onPress,
}: Readonly<{ action: MainAction; onPress: () => void }>) {
  const { t } = useI18n();
  return (
    <View testID={action.started ? 'continue-return' : 'start-return'}>
      <PrimaryButton testID="start-interview" label={mainLabel(action, t)} onPress={onPress} />
    </View>
  );
}

export function DocumentsButton({ onPress }: Readonly<{ onPress: () => void }>) {
  const { t } = useI18n();
  return <SecondaryButton testID="open-documents" label={t('home.documents')} onPress={onPress} />;
}

/** The notice when the stages could not be read: says so, offers to try again; the rest of the screen stays. */
export function LoadFailed({ onRetry }: Readonly<{ onRetry: () => void }>) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View testID="home-load-failed" accessibilityRole="alert" style={{ gap: space.sm }}>
      <Text variant="caption" color={colors.error}>
        {t('home.loadFailed')}
      </Text>
      <SecondaryButton testID="home-retry" label={t('home.retry')} onPress={onRetry} />
    </View>
  );
}

export function ReturnsStartFailed() {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <Text
      variant="caption"
      color={colors.error}
      accessibilityRole="alert"
      testID="returns-start-failed"
    >
      {t('home.returns.startFailed')}
    </Text>
  );
}

/** Who is signed in: the e-mail when the session carries one (never the account id), and the roles. */
export function AccountCard({ me }: Readonly<{ me: { roles: string[]; email?: unknown } }>) {
  const { t } = useI18n();
  const colors = useColors();
  const email = signedInLabel(me);
  return (
    <Card testID="home-account">
      {email ? (
        <>
          <Text variant="label" color={colors.textSecondary}>
            {t('home.signedInAs')}
          </Text>
          <Text variant="body" testID="signed-in-as">
            {email}
          </Text>
        </>
      ) : null}
      <Text variant="label" color={colors.textSecondary}>
        {t('home.role')}
      </Text>
      {me.roles.map((role) => (
        <Text key={role} variant="answer" testID={`role-${role}`}>
          {(t(`home.role.${role}` as MessageKey) as string | undefined) ?? role}
        </Text>
      ))}
    </Card>
  );
}

export interface HomeLinkActions {
  onAccount: () => void;
  onSignOut: () => void;
  onToggleLang: () => void;
  onDelegations?: () => void;
  onClients?: () => void;
  onApproval?: () => void;
  /** Opens "My obligations" (TX20); absent while the flag `portal.obligations` is off. */
  onObligations?: () => void;
  /** Opens the quarterly advance tax (TX23); absent while it does not concern the person or its flag is off. */
  onAdvanceTax?: () => void;
}

/**
 * The quieter ways on: the accountant network's links (flag `accountant.network`), the account, sign out and the
 * language. Inside the desktop frame the sidebar and top bar carry sign out and the language, so they are left out.
 */
export function HomeLinks({
  actions,
  isAccountant,
  inFrame,
}: Readonly<{
  actions: HomeLinkActions;
  isAccountant: boolean;
  inFrame: boolean;
}>) {
  const { t } = useI18n();
  const network = useFlag('accountant.network');
  const { onApproval, onDelegations, onClients, onObligations, onAdvanceTax } = actions;
  return (
    <View style={{ gap: space.xs, alignItems: 'flex-start' }}>
      {onObligations ? (
        <LinkButton
          testID="open-obligations"
          label={t('obligations.title')}
          onPress={onObligations}
        />
      ) : null}
      {onAdvanceTax ? (
        <LinkButton
          testID="open-advance-tax"
          label={t('advanceTax.title')}
          onPress={onAdvanceTax}
        />
      ) : null}
      {network && onApproval ? (
        <LinkButton testID="open-approval" label={t('home.approval')} onPress={onApproval} />
      ) : null}
      {network && onDelegations ? (
        <LinkButton
          testID="open-delegations"
          label={t('home.delegations')}
          onPress={onDelegations}
        />
      ) : null}
      {network && isAccountant && onClients ? (
        <LinkButton testID="open-clients" label={t('home.accountantClients')} onPress={onClients} />
      ) : null}
      <LinkButton testID="open-account" label={t('home.account')} onPress={actions.onAccount} />
      {inFrame ? null : (
        <>
          <SignOutAction
            link
            testID="sign-out"
            label={t('home.signOut')}
            onSignOut={actions.onSignOut}
          />
          <LinkButton
            label={t('lang.switch')}
            onPress={actions.onToggleLang}
            testID="lang-switch"
          />
        </>
      )}
    </View>
  );
}
