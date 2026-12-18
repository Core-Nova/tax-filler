import { type ComponentProps, useState } from 'react';
import { View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import {
  Card,
  Field,
  LinkButton,
  PrimaryButton,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import type { ChildFormsState } from '../hooks/useChildForms';
import {
  CHILD_ROLES,
  CHILD_TEXT_PATHS,
  type ChildChoiceField,
  type ChildErrors,
  type ChildForm,
  type ChildTextField,
  MAX_CHILDREN,
  RESIDENCES,
  childIndexOf,
} from '../model/children';

const COLUMN = { flexGrow: 1, flexBasis: 240, minWidth: 0 } as const;
const ROW = { flexDirection: 'row', flexWrap: 'wrap', gap: space.md } as const;

interface CardProps {
  index: number;
  form: ChildForm;
  errors: ChildErrors;
  open: boolean;
  state: ChildFormsState;
}

/** A text field of one child: name `child-<n>-<field>` for tests, the error of its path under it. */
function ChildField({
  p,
  field,
  label,
  hint,
  extra,
}: {
  p: CardProps;
  field: ChildTextField;
  label: string;
  hint?: string;
  extra?: Partial<ComponentProps<typeof Field>>;
}) {
  const { errorText } = useI18n();
  const code = p.errors[`children[${p.index}].${CHILD_TEXT_PATHS[field]}`];
  return (
    <View style={COLUMN}>
      <Field
        testID={`child-${p.index}-${field}`}
        label={label}
        value={p.form[field]}
        onChangeText={(v) => p.state.setText(p.form.key, field, v)}
        autoCorrect={false}
        {...(hint ? { hint } : {})}
        {...(code ? { error: errorText(code) } : {})}
        {...extra}
      />
    </View>
  );
}

/** One choice out of a few, as tiles (a radio group); the error of its path under it. */
function ChoiceTiles({
  p,
  field,
  label,
  options,
}: {
  p: CardProps;
  field: ChildChoiceField;
  label: string;
  options: { value: string; label: string }[];
}) {
  const { errorText } = useI18n();
  const colors = useColors();
  const code = p.errors[`children[${p.index}].${field}`];
  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text variant="label" color={colors.textSecondary}>
        {label}
      </Text>
      {options.map((o) => (
        <AnswerTile
          key={o.value}
          testID={`child-${p.index}-${field}-${o.value}`}
          label={o.label}
          selected={p.form[field] === o.value}
          onPress={() => p.state.setText(p.form.key, field, o.value)}
        />
      ))}
      {code ? (
        <Text variant="caption" color={colors.error} accessibilityRole="alert">
          {errorText(code)}
        </Text>
      ) : null}
    </View>
  );
}

/** A statement or a yes/no as a tick tile (a checkbox), with the error of its path under it. */
function TickTile({
  p,
  field,
  label,
}: {
  p: CardProps;
  field: 'notInStateCare' | 'disabled';
  label: string;
}) {
  const { errorText } = useI18n();
  const colors = useColors();
  const code = p.errors[`children[${p.index}].${field}`];
  return (
    <View style={{ gap: space.sm }}>
      <AnswerTile
        multi
        testID={`child-${p.index}-${field}`}
        label={label}
        selected={p.form[field]}
        onPress={() => p.state.setFlag(p.form.key, field, !p.form[field])}
      />
      {code ? (
        <Text variant="caption" color={colors.error} accessibilityRole="alert">
          {errorText(code)}
        </Text>
      ) : null}
    </View>
  );
}

function DecisionFields({ p }: { p: CardProps }) {
  const { t } = useI18n();
  return (
    <View style={ROW}>
      <ChildField p={p} field="decisionNumber" label={t('children.decision.number')} />
      <ChildField
        p={p}
        field="decisionDate"
        label={t('children.decision.date')}
        hint={t('children.birthDate.hint')}
      />
      <ChildField p={p} field="decisionValidUntil" label={t('children.decision.validUntil')} />
    </View>
  );
}

function OtherParentFields({ p }: { p: CardProps }) {
  const { t } = useI18n();
  if (!p.form.hasOtherParent) {
    return (
      <LinkButton
        testID={`child-${p.index}-other-add`}
        align="flex-start"
        label={t('children.otherParent')}
        onPress={() => p.state.setFlag(p.form.key, 'hasOtherParent', true)}
      />
    );
  }
  return (
    <View style={{ gap: space.md }}>
      <View style={ROW}>
        <ChildField p={p} field="otherFirstName" label={t('children.other.firstName')} />
        <ChildField p={p} field="otherMiddleName" label={t('children.other.middleName')} />
        <ChildField p={p} field="otherLastName" label={t('children.other.lastName')} />
        <ChildField p={p} field="otherPersonalId" label={t('children.other.pid')} />
      </View>
      <LinkButton
        testID={`child-${p.index}-other-remove`}
        align="flex-start"
        label={t('children.otherParent.remove')}
        onPress={() => p.state.setFlag(p.form.key, 'hasOtherParent', false)}
      />
    </View>
  );
}

/** The fields of one child: who, the number and birth date, the role, the statement, the disability, the other parent. */
function ChildFields({ p }: { p: CardProps }) {
  const { t } = useI18n();
  const masked = p.form.personalId.includes('*');
  return (
    <View style={{ gap: space.lg }}>
      <View style={ROW}>
        <ChildField p={p} field="firstName" label={t('children.firstName')} />
        <ChildField p={p} field="middleName" label={t('children.middleName')} />
        <ChildField p={p} field="lastName" label={t('children.lastName')} />
      </View>
      <View style={ROW}>
        <ChildField
          p={p}
          field="personalId"
          label={t('children.pid')}
          {...(masked ? { hint: t('children.pid.masked') } : {})}
          extra={{ autoCapitalize: 'none' }}
        />
        <ChildField
          p={p}
          field="birthDate"
          label={t('children.birthDate')}
          hint={t('children.birthDate.hint')}
        />
      </View>
      <ChoiceTiles
        p={p}
        field="residence"
        label={t('children.residence')}
        options={RESIDENCES.map((r) => ({ value: r, label: t(`residence.${r}` as MessageKey) }))}
      />
      <ChoiceTiles
        p={p}
        field="role"
        label={t('children.role')}
        options={CHILD_ROLES.map((r) => ({
          value: r,
          label: t(`children.role.${r}` as MessageKey),
        }))}
      />
      <TickTile p={p} field="notInStateCare" label={t('children.notInStateCare')} />
      <TickTile p={p} field="disabled" label={t('children.disabled')} />
      {p.form.disabled ? <DecisionFields p={p} /> : null}
      <OtherParentFields p={p} />
    </View>
  );
}

function RemoveAsk({
  title,
  id,
  onYes,
  onNo,
}: {
  title: string;
  id: string;
  onYes: () => void;
  onNo: () => void;
}) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View
      testID={`${id}-remove-ask`}
      accessibilityRole="alert"
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.card,
        backgroundColor: colors.brandTint,
      }}
    >
      <Text>{fill(t('children.removeAsk'), { title })}</Text>
      <PrimaryButton testID={`${id}-remove-yes`} label={t('children.removeYes')} onPress={onYes} />
      <LinkButton testID={`${id}-remove-no`} label={t('children.removeNo')} onPress={onNo} />
    </View>
  );
}

function cardTitle(t: (k: MessageKey) => string, index: number, form: ChildForm): string {
  const name = [form.firstName, form.lastName]
    .map((v) => v.trim())
    .filter(Boolean)
    .join(' ');
  return name
    ? fill(t('children.itemNamed'), { n: index + 1, name })
    : fill(t('children.item'), { n: index + 1 });
}

/** One child: a title with Edit and Remove (named after the child for screen readers), the fields when open. */
function ChildCard(p: CardProps) {
  const { t } = useI18n();
  const colors = useColors();
  const [asking, setAsking] = useState(false);
  const title = cardTitle(t, p.index, p.form);
  const id = `child-${p.index}`;
  const hasError = Object.keys(p.errors).some((path) => childIndexOf(path) === p.index);
  return (
    <Card>
      <View
        testID={id}
        accessibilityRole="summary"
        accessibilityLabel={title}
        style={{ gap: space.md }}
      >
        <Text variant="answer" accessibilityRole="header" aria-level={3}>
          {title}
        </Text>
        {hasError && !p.open ? (
          <Text variant="caption" color={colors.error} accessibilityRole="alert">
            {t('children.incomplete')}
          </Text>
        ) : null}
        {p.open ? <ChildFields p={p} /> : null}
        {asking ? (
          <RemoveAsk
            title={title}
            id={id}
            onYes={() => p.state.remove(p.form.key)}
            onNo={() => setAsking(false)}
          />
        ) : (
          <View style={{ flexDirection: 'row', gap: space.xl }}>
            <LinkButton
              testID={`${id}-toggle`}
              align="flex-start"
              label={p.open ? t('children.done') : t('children.edit')}
              accessibilityLabel={fill(t(p.open ? 'children.doneLabel' : 'children.editLabel'), {
                title,
              })}
              onPress={() => p.state.toggle(p.form.key)}
            />
            <LinkButton
              testID={`${id}-remove`}
              align="flex-start"
              color={colors.error}
              label={t('children.remove')}
              accessibilityLabel={fill(t('children.removeLabel'), { title })}
              onPress={() => setAsking(true)}
            />
          </View>
        )}
      </View>
    </Card>
  );
}

/** The children of forms 2005 and 2006: a repeater of cards, an add button, the section error. */
export function ChildrenSection({ state }: { state: ChildFormsState }) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const sectionError = state.errors.children;
  const full = state.forms.length >= MAX_CHILDREN;
  return (
    <View testID="children-section" style={{ gap: space.md }}>
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header" aria-level={2}>
        {t('children.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t('children.intro')}
      </Text>
      {state.forms.length === 0 ? <Text testID="children-none">{t('children.none')}</Text> : null}
      {state.forms.map((form, index) => (
        <ChildCard
          key={form.key}
          index={index}
          form={form}
          errors={state.errors}
          open={state.open.includes(form.key)}
          state={state}
        />
      ))}
      {sectionError ? (
        <Text color={colors.error} accessibilityRole="alert" testID="children-error">
          {errorText(sectionError)}
        </Text>
      ) : null}
      {full ? null : (
        <SecondaryButton
          testID="children-add"
          label={state.forms.length === 0 ? t('children.add') : t('children.addAnother')}
          onPress={state.add}
        />
      )}
    </View>
  );
}
