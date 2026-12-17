import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import {
  type InviteErrors,
  type InviteForm,
  SCOPES,
  scopeKey,
  toggle,
  yearChoices,
} from '../model/delegation';

export interface InviteFormViewProps {
  form: InviteForm;
  /** The newest tax year offered (the registry's default); the choices end with it. */
  taxYear: number;
  errors: InviteErrors;
  busy: boolean;
  /** Text of a refusal by the server (already translated). */
  error: string | undefined;
  onChange: (patch: Partial<InviteForm>) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function GroupError({ id, text }: { id: string; text: string | undefined }) {
  const colors = useColors();
  if (!text) return null;
  return (
    <Text variant="caption" color={colors.error} accessibilityRole="alert" testID={id}>
      {text}
    </Text>
  );
}

function ScopePicker({
  form,
  errors,
  onChange,
}: Pick<InviteFormViewProps, 'form' | 'errors' | 'onChange'>) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label" color={colors.textSecondary}>
        {t('delegation.invite.scopes')}
      </Text>
      {SCOPES.map((scope) => (
        <AckCheckbox
          key={scope}
          testID={`invite-scope-${scope}`}
          label={t(scopeKey(scope)!)}
          checked={form.scopes.includes(scope)}
          onToggle={() => onChange({ scopes: toggle(form.scopes, scope, SCOPES) })}
        />
      ))}
      <GroupError id="invite-scopes-error" text={errors.scopes ? t(errors.scopes) : undefined} />
    </View>
  );
}

function YearPicker({
  form,
  taxYear,
  errors,
  onChange,
}: Pick<InviteFormViewProps, 'form' | 'taxYear' | 'errors' | 'onChange'>) {
  const { t } = useI18n();
  const colors = useColors();
  const choices = yearChoices(taxYear);
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label" color={colors.textSecondary}>
        {t('delegation.invite.years')}
      </Text>
      {choices.map((year) => (
        <AckCheckbox
          key={year}
          testID={`invite-year-${year}`}
          label={fill(t('delegation.invite.yearLabel'), { year })}
          checked={form.years.includes(year)}
          onToggle={() => onChange({ years: toggle(form.years, year, choices) })}
        />
      ))}
      <GroupError id="invite-years-error" text={errors.years ? t(errors.years) : undefined} />
    </View>
  );
}

/** Inviting an accountant (N09): who, what they may do, for which years and until when. */
export function InviteFormView(props: InviteFormViewProps) {
  const { form, taxYear, errors, busy, error, onChange } = props;
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.lg }} testID="invite-form">
      <Text variant="title" accessibilityRole="header">
        {t('delegation.invite.title')}
      </Text>
      <Field
        testID="invite-email"
        label={t('delegation.invite.email')}
        hint={t('delegation.invite.emailHint')}
        {...(errors.email ? { error: t(errors.email) } : {})}
        value={form.email}
        onChangeText={(email) => onChange({ email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <ScopePicker form={form} errors={errors} onChange={onChange} />
      <YearPicker form={form} taxYear={taxYear} errors={errors} onChange={onChange} />
      <Field
        testID="invite-last-day"
        label={t('delegation.invite.lastDay')}
        hint={t('delegation.invite.lastDayHint')}
        {...(errors.lastDay ? { error: t(errors.lastDay) } : {})}
        value={form.lastDay}
        onChangeText={(lastDay) => onChange({ lastDay })}
        autoCapitalize="none"
        placeholder="2027-03-31"
      />
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="invite-error">
          {error}
        </Text>
      ) : null}
      <PrimaryButton
        testID="invite-send"
        label={t('delegation.invite.send')}
        loading={busy}
        onPress={props.onSubmit}
      />
      <LinkButton
        testID="invite-cancel"
        label={t('delegation.invite.cancel')}
        onPress={props.onCancel}
      />
    </View>
  );
}
