import { View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import { Field, LinkButton, Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { ReliefFormsState } from '../hooks/useReliefForms';
import { type HomeField, LOAN_SIGNERS, type SpouseField } from '../model/reliefParties';

const COLUMN = { flexGrow: 1, flexBasis: 240, minWidth: 0 } as const;
const ROW = { flexDirection: 'row', flexWrap: 'wrap', gap: space.md } as const;

type SpouseText = Exclude<SpouseField, 'loanSignedBy'>;

const SPOUSE_LABELS: Record<SpouseText, MessageKey> = {
  firstName: 'spouse.firstName',
  middleName: 'spouse.middleName',
  lastName: 'spouse.lastName',
  personalId: 'spouse.pid',
};

const HOME_LABELS: Record<HomeField, MessageKey> = {
  region: 'repairedHome.region',
  municipality: 'repairedHome.municipality',
  settlement: 'repairedHome.settlement',
  postcode: 'repairedHome.postcode',
  street: 'repairedHome.street',
};

/** One text field of the spouse (`spouse-<field>`); the error of its server path under it. */
function SpouseInput({ state, name }: { state: ReliefFormsState; name: SpouseText }) {
  const { t, errorText } = useI18n();
  const code = state.errors[`spouse.${name}`];
  const masked = name === 'personalId' && state.spouse.personalId.includes('*');
  return (
    <View style={COLUMN}>
      <Field
        testID={`spouse-${name}`}
        label={t(SPOUSE_LABELS[name])}
        value={state.spouse[name]}
        onChangeText={(v) => state.setSpouse(name, v)}
        autoCorrect={false}
        {...(name === 'personalId' ? { autoCapitalize: 'none' as const } : {})}
        {...(masked ? { hint: t('spouse.pid.masked') } : {})}
        {...(code ? { error: errorText(code) } : {})}
      />
    </View>
  );
}

/** One text field of the repaired home's address (`home-<field>`); the error of its server path under it. */
function HomeInput({ state, name }: { state: ReliefFormsState; name: HomeField }) {
  const { t, errorText } = useI18n();
  const code = state.errors[`repairedHome.${name}`];
  return (
    <View style={COLUMN}>
      <Field
        testID={`home-${name}`}
        label={t(HOME_LABELS[name])}
        value={state.home[name]}
        onChangeText={(v) => state.setHome(name, v)}
        autoCorrect={false}
        {...(name === 'postcode'
          ? { hint: t('repairedHome.postcode.hint'), keyboardType: 'number-pad' }
          : {})}
        {...(code ? { error: errorText(code) } : {})}
      />
    </View>
  );
}

/** Who signed the mortgage contract: three tiles (a radio group), the error under them. */
function LoanSigner({ state }: { state: ReliefFormsState }) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const code = state.errors['spouse.loanSignedBy'];
  return (
    <View
      style={{ gap: space.sm }}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('spouse.loanSignedBy')}
    >
      <Text variant="label" color={colors.textSecondary}>
        {t('spouse.loanSignedBy')}
      </Text>
      {LOAN_SIGNERS.map((s) => (
        <AnswerTile
          key={s}
          testID={`spouse-loanSignedBy-${s}`}
          label={t(`spouse.loanSignedBy.${s}` as MessageKey)}
          selected={state.spouse.loanSignedBy === s}
          onPress={() => state.setSpouse('loanSignedBy', s)}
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

/** The spouse of the young-family relief (Part V т. 6): names, the number, who signed the loan. */
function SpouseSection({ state }: { state: ReliefFormsState }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View testID="spouse-section" style={{ gap: space.md }}>
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header" aria-level={2}>
        {t('spouse.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t('spouse.intro')}
      </Text>
      <View style={ROW}>
        <SpouseInput state={state} name="firstName" />
        <SpouseInput state={state} name="middleName" />
        <SpouseInput state={state} name="lastName" />
      </View>
      <View style={ROW}>
        <SpouseInput state={state} name="personalId" />
      </View>
      <LoanSigner state={state} />
      <LinkButton
        testID="spouse-clear"
        align="flex-start"
        label={t('spouse.clear')}
        onPress={state.clearSpouse}
      />
    </View>
  );
}

/** The address of the home whose repair is claimed (Part VIII т. 3): region, municipality, settlement, postcode, street. */
function HomeSection({ state }: { state: ReliefFormsState }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View testID="home-section" style={{ gap: space.md }}>
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header" aria-level={2}>
        {t('repairedHome.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t('repairedHome.intro')}
      </Text>
      <View style={ROW}>
        <HomeInput state={state} name="region" />
        <HomeInput state={state} name="municipality" />
        <HomeInput state={state} name="settlement" />
      </View>
      <View style={ROW}>
        <HomeInput state={state} name="postcode" />
        <HomeInput state={state} name="street" />
      </View>
      <LinkButton
        testID="home-clear"
        align="flex-start"
        label={t('repairedHome.clear')}
        onPress={state.clearHome}
      />
    </View>
  );
}

/** The two reliefs' personal data: the spouse (Part V т. 6) and the repaired home (Part VIII т. 3), each only when it applies. */
export function ReliefPartiesSection({ state }: { state: ReliefFormsState }) {
  return (
    <>
      {state.spouseShown ? <SpouseSection state={state} /> : null}
      {state.homeShown ? <HomeSection state={state} /> : null}
    </>
  );
}
