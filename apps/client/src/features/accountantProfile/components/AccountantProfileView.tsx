import { ActivityIndicator, ScrollView, View } from 'react-native';
import {
  Card,
  Field,
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatWhen } from '../../account/model/format';
import type { ProfileState } from '../hooks/useAccountantProfile';
import {
  type AccountantProfile,
  type ApplicationErrorKey,
  NAME_MAX,
  NUMBER_MAX,
  canEdit,
  profileStatusKey,
} from '../model/accountantProfile';

export interface AccountantProfileViewProps {
  state: ProfileState;
  name: string;
  number: string;
  fieldErrors: ApplicationErrorKey[];
  sending: boolean;
  /** An API code for `errorText`. */
  error: string | undefined;
  onName: (value: string) => void;
  onNumber: (value: string) => void;
  onSend: () => void;
  onRetry: () => void;
  onBack: () => void;
}

function StatusCard({ profile }: { profile: AccountantProfile }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="accountant-status" accessibilityLiveRegion="polite">
        <Text variant="answer">{t(profileStatusKey(profile))}</Text>
        <Text color={colors.textSecondary}>
          {fill(t('accountant.profile.sent'), { date: formatWhen(profile.submittedAt, lang) })}
        </Text>
      </View>
    </Card>
  );
}

function ProfileForm(props: AccountantProfileViewProps & { again: boolean }) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const nameError = props.fieldErrors.find((k) => k.startsWith('accountant.profile.name'));
  const numberError = props.fieldErrors.find((k) => k.startsWith('accountant.profile.number'));
  return (
    <View style={{ gap: space.lg }} testID="accountant-form">
      <Field
        testID="accountant-name"
        label={t('accountant.profile.name')}
        value={props.name}
        maxLength={NAME_MAX}
        autoComplete="name"
        onChangeText={props.onName}
        {...(nameError ? { error: t(nameError) } : {})}
      />
      <Field
        testID="accountant-number"
        label={t('accountant.profile.number')}
        hint={t('accountant.profile.numberHint')}
        value={props.number}
        maxLength={NUMBER_MAX}
        autoComplete="off"
        onChangeText={props.onNumber}
        {...(numberError ? { error: t(numberError) } : {})}
      />
      {props.error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="accountant-error">
          {errorText(props.error)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="accountant-send"
        label={t(props.again ? 'accountant.profile.update' : 'accountant.profile.send')}
        loading={props.sending}
        onPress={props.onSend}
      />
    </View>
  );
}

function Body(props: AccountantProfileViewProps) {
  const { t } = useI18n();
  const colors = useColors();
  const { state } = props;
  if (state.status === 'loading') {
    return <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />;
  }
  if (state.status === 'error') {
    return (
      <View style={{ gap: space.md }}>
        <Text accessibilityRole="alert">{t('accountant.profile.loadFailed')}</Text>
        <SecondaryButton
          testID="accountant-retry"
          label={t('accountant.profile.retry')}
          onPress={props.onRetry}
        />
      </View>
    );
  }
  return (
    <>
      {state.profile ? <StatusCard profile={state.profile} /> : null}
      {canEdit(state.profile) ? <ProfileForm {...props} again={state.profile !== null} /> : null}
    </>
  );
}

/** "Become an accountant": where the request stands and, while it may change, the form. Separate from the route for tests. */
export function AccountantProfileView(props: AccountantProfileViewProps) {
  const { t } = useI18n();
  return (
    <Screen
      footer={
        <LinkButton
          testID="accountant-back"
          label={t('accountant.profile.back')}
          onPress={props.onBack}
        />
      }
    >
      <ScrollView contentContainerStyle={{ gap: space.xl, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="accountant-title">
          {t('accountant.profile.title')}
        </Text>
        <Text>{t('accountant.profile.intro')}</Text>
        <Body {...props} />
      </ScrollView>
    </Screen>
  );
}
