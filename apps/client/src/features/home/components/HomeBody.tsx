import { View } from 'react-native';
import { SignOutAction } from '../../../components/SignOutAction';
import {
  Card,
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { hasStarted, type HomeData } from '../model/home';
import { HomeReturns } from './HomeReturns';
import { HomeStages } from './HomeStages';
import type { CaseInfo } from '../../../interview/types';
import type { PackJurisdiction } from '@taxfiller/api-types';

/**
 * Start or Continue. The wrapper's id tells the two states apart for the phone flows (`start-return`, `continue-return`);
 * the button keeps `start-interview` for the browser specs.
 */
function MainButton({ home, onPress }: { home: HomeData | null; onPress: () => void }) {
  const { t } = useI18n();
  const started = hasStarted(home);
  return (
    <View testID={started ? 'continue-return' : 'start-return'}>
      <PrimaryButton
        testID="start-interview"
        label={started ? t('home.continue') : t('home.start')}
        onPress={onPress}
      />
    </View>
  );
}

/** The notice when the stages could not be read: says so, offers to try again; the rest of the screen stays. */
function LoadFailed({ onRetry }: { onRetry: () => void }) {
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

/** What the signed-in home shows; separate from the route so a test can render it with data. */
export function HomeBody({
  me,
  home,
  onContinue,
  onDocuments,
  onAccount,
  onSignOut,
  onToggleLang,
  onRetry,
  onDelegations,
  onClients,
  onApproval,
  returns,
}: {
  me: { id: string; roles: string[] };
  home: HomeData | null;
  onContinue: () => void;
  onDocuments: () => void;
  onAccount: () => void;
  onSignOut: () => void;
  onToggleLang: () => void;
  /** Set when the stages could not be read (a service is down or slow): the screen says so and offers to try again. */
  onRetry?: () => void;
  /** The accountant network (flag `accountant.network`): give access, my clients, a return to approve. */
  onDelegations?: () => void;
  onClients?: () => void;
  onApproval?: () => void;
  /** Every return by country and year, and the ones to start (CY17); drawn only when there is something to choose. */
  returns?: {
    cases: CaseInfo[];
    choices: PackJurisdiction[];
    failed?: boolean;
    onStart: (j: PackJurisdiction) => void;
    /** Opens a return: the interview, documents and review then work on it. */
    onOpen?: (caseId: string) => void;
  };
}) {
  const { t } = useI18n();
  const colors = useColors();
  const network = useFlag('accountant.network');
  const isAccountant = me.roles.includes('ACCOUNTANT');
  return (
    <Screen
      scroll
      footer={
        <>
          <MainButton home={home} onPress={onContinue} />
          <SecondaryButton
            testID="open-documents"
            label={t('home.documents')}
            onPress={onDocuments}
          />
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
            <LinkButton
              testID="open-clients"
              label={t('home.accountantClients')}
              onPress={onClients}
            />
          ) : null}
          <LinkButton testID="open-account" label={t('home.account')} onPress={onAccount} />
          <SignOutAction link testID="sign-out" label={t('home.signOut')} onSignOut={onSignOut} />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="home-title">
        {t('home.title')}
      </Text>
      {onRetry ? <LoadFailed onRetry={onRetry} /> : null}
      {home ? <HomeStages stages={home.stages} /> : null}
      {returns ? (
        <HomeReturns
          cases={returns.cases}
          choices={returns.choices}
          states={home?.returns}
          onStart={returns.onStart}
          {...(returns.onOpen ? { onOpen: returns.onOpen } : {})}
        />
      ) : null}
      {returns?.failed ? (
        <Text
          variant="caption"
          color={colors.error}
          accessibilityRole="alert"
          testID="returns-start-failed"
        >
          {t('home.returns.startFailed')}
        </Text>
      ) : null}
      <Card>
        <Text variant="label" color={colors.textSecondary}>
          {t('home.signedInAs')}
        </Text>
        <Text variant="body" testID="user-id">
          {me.id}
        </Text>
        <Text variant="label" color={colors.textSecondary} style={{ marginTop: space.sm }}>
          {t('home.role')}
        </Text>
        {me.roles.map((role) => (
          <Text key={role} variant="answer" testID={`role-${role}`}>
            {t(`home.role.${role}` as MessageKey) ?? role}
          </Text>
        ))}
      </Card>
      <LinkButton label={t('lang.switch')} onPress={onToggleLang} testID="lang-switch" />
    </Screen>
  );
}
