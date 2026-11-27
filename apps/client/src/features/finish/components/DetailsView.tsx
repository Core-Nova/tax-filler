import type { ComponentProps } from 'react';
import { ScrollView, View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import { Field, LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import type { ChildFormsState } from '../hooks/useChildForms';
import { RESIDENCES } from '../model/children';
import type { FieldErrors, FieldName, Form } from '../model/details';
import type { ReliefFormsState } from '../hooks/useReliefForms';
import { ChildrenSection } from './ChildrenSection';
import { ReliefPartiesSection } from './ReliefPartiesSection';

export interface DetailsViewProps {
  form: Form;
  /** Error codes by field; shown as text in the language of the app. */
  errors: FieldErrors;
  prefilled: boolean;
  /** The "eye" button: hidden when there is no stored number or the server refused (403). */
  reveal: 'hidden' | 'show' | 'hide';
  saving: boolean;
  /** A message above the form (a conflict, a failed save), already translated. */
  banner?: string | undefined;
  /** The field to put the cursor in. */
  focus: FieldName | null;
  onChange: (field: FieldName, value: string) => void;
  onToggleReveal: () => void;
  onSave: () => void;
  /** The person's tax residence (BG or EU_EEA), its error code, and the change handler. */
  residence: string | null;
  residenceError?: string | undefined;
  onResidence: (value: string) => void;
  /** The children being edited; null hides the section (no children expected and none stored). */
  kids: ChildFormsState | null;
  /** The spouse and the repaired home's address; null hides both (neither relief applies and none is stored). */
  relief: ReliefFormsState | null;
}

/** One field of the details form with its label, error and the focus rule. */
function DetailsField({
  name,
  label,
  props,
  hint,
  extra,
}: {
  name: FieldName;
  label: string;
  props: DetailsViewProps;
  hint?: string;
  extra?: Partial<ComponentProps<typeof Field>>;
}) {
  const { errorText } = useI18n();
  const code = props.errors[name];
  return (
    <Field
      testID={`details-${name}`}
      label={label}
      value={props.form[name]}
      onChangeText={(v) => props.onChange(name, v)}
      autoFocus={props.focus === name}
      autoCorrect={false}
      {...(hint ? { hint } : {})}
      {...(code ? { error: errorText(code) } : {})}
      {...extra}
    />
  );
}

/** Where the person is tax resident: two tiles (a radio group), the error under them. */
function ResidenceChoice({ props }: { props: DetailsViewProps }) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  return (
    <View
      style={{ gap: space.sm }}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('details.residence')}
    >
      <Text variant="label" color={colors.textSecondary}>
        {t('details.residence')}
      </Text>
      {RESIDENCES.map((r) => (
        <AnswerTile
          key={r}
          testID={`details-residence-${r}`}
          label={t(`residence.${r}`)}
          selected={props.residence === r}
          onPress={() => props.onResidence(r)}
        />
      ))}
      {props.residenceError ? (
        <Text variant="caption" color={colors.error} accessibilityRole="alert">
          {errorText(props.residenceError)}
        </Text>
      ) : (
        <Text variant="caption" color={colors.textSecondary}>
          {t('details.residence.hint')}
        </Text>
      )}
    </View>
  );
}

/** The "Your details" form: pre-filled values, a reveal button for the number, per-field errors. */
export function DetailsView(props: DetailsViewProps) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Screen
      footer={
        <PrimaryButton
          testID="details-save"
          label={t('details.save')}
          loading={props.saving}
          onPress={props.onSave}
        />
      }
    >
      <ScrollView contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="details-title">
          {t('details.title')}
        </Text>
        {props.prefilled ? (
          <View
            style={{
              backgroundColor: colors.brandTint,
              padding: space.md,
              borderRadius: radius.input,
            }}
          >
            <Text variant="label" testID="details-prefilled">
              {t('details.prefilled')}
            </Text>
          </View>
        ) : null}
        {props.banner ? (
          <Text color={colors.error} accessibilityRole="alert" testID="details-banner">
            {props.banner}
          </Text>
        ) : null}
        <Text
          variant="label"
          color={colors.textSecondary}
          accessibilityRole="header"
          aria-level={2}
        >
          {t('details.name')}
        </Text>
        <DetailsField name="firstName" label={t('details.firstName')} props={props} />
        <DetailsField name="middleName" label={t('details.middleName')} props={props} />
        <DetailsField name="lastName" label={t('details.lastName')} props={props} />
        <DetailsField name="egn" label={t('details.pid')} props={props} />
        {props.reveal !== 'hidden' ? (
          <LinkButton
            testID="details-reveal"
            align="flex-start"
            label={props.reveal === 'show' ? t('details.reveal') : t('details.hide')}
            onPress={props.onToggleReveal}
          />
        ) : null}
        <DetailsField name="address" label={t('details.address')} props={props} />
        <DetailsField
          name="phone"
          label={t('details.phone')}
          props={props}
          extra={{ keyboardType: 'phone-pad' }}
        />
        <DetailsField
          name="email"
          label={t('details.email')}
          props={props}
          extra={{ keyboardType: 'email-address', autoCapitalize: 'none' }}
        />
        <DetailsField
          name="iban"
          label={t('details.iban')}
          hint={t('details.iban.hint')}
          props={props}
          extra={{ autoCapitalize: 'characters' }}
        />
        <ResidenceChoice props={props} />
        {props.kids ? <ChildrenSection state={props.kids} /> : null}
        {props.relief ? <ReliefPartiesSection state={props.relief} /> : null}
      </ScrollView>
    </Screen>
  );
}
