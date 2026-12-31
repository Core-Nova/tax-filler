import { View } from 'react-native';
import { Field, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import { Caption, ChoiceRow, MultiChoiceRow } from '../../firm/components/FileParts';
import { ChipButton } from '../../firm/components/FirmParts';
import { type PublicPageForm, toggled } from '../model/publicPage';

export interface Choice {
  value: string;
  label: string;
}

interface Props {
  form: PublicPageForm;
  services: readonly Choice[];
  people: readonly Choice[];
  disabled: boolean;
  onChange: (patch: Partial<PublicPageForm>) => void;
}

function Texts({ form, disabled, onChange }: Readonly<Omit<Props, 'services' | 'people'>>) {
  const copyOf = useCopy();
  const pairs = [
    ['introBg', 'firm.pp.introBg'],
    ['introEn', 'firm.pp.introEn'],
    ['howBg', 'firm.pp.howBg'],
    ['howEn', 'firm.pp.howEn'],
  ] as const;
  return (
    <>
      {pairs.map(([key, label]) => (
        <Field
          key={key}
          testID={`pp-${key}`}
          label={copyOf(label)}
          value={form[key]}
          multiline
          maxLength={1200}
          editable={!disabled}
          onChangeText={(text) => {
            onChange({ [key]: text });
          }}
        />
      ))}
    </>
  );
}

/** V47: the firm's privacy information, an https link or its own text; one is needed to open the page. */
function Privacy({ form, disabled, onChange }: Readonly<Omit<Props, 'services' | 'people'>>) {
  const copyOf = useCopy();
  return (
    <>
      <Caption text={copyOf('firm.pp.privacy')} />
      <Field
        testID="pp-privacyUrl"
        label={copyOf('firm.pp.privacyUrl')}
        value={form.privacyUrl}
        maxLength={500}
        autoCapitalize="none"
        editable={!disabled}
        onChangeText={(privacyUrl) => {
          onChange({ privacyUrl });
        }}
      />
      {(['privacyBg', 'privacyEn'] as const).map((key) => (
        <Field
          key={key}
          testID={`pp-${key}`}
          label={copyOf(`firm.pp.${key}`)}
          value={form[key]}
          multiline
          maxLength={8000}
          editable={!disabled}
          onChangeText={(text) => {
            onChange({ [key]: text });
          }}
        />
      ))}
    </>
  );
}

function Who({ form, people, disabled, onChange }: Readonly<Omit<Props, 'services'>>) {
  const copyOf = useCopy();
  return (
    <>
      <Caption text={copyOf('firm.pp.leadOwner')} />
      <ChoiceRow
        id="pp-owner"
        choices={[...people]}
        value={form.leadOwnerId}
        none={copyOf('firm.pp.leadOwnerNone')}
        onChange={(leadOwnerId) => {
          if (!disabled) onChange({ leadOwnerId });
        }}
      />
      <Caption text={copyOf('firm.pp.notify')} />
      <MultiChoiceRow
        id="pp-notify"
        choices={[...people]}
        values={form.notifyMemberIds}
        onToggle={(id) => {
          if (!disabled) onChange({ notifyMemberIds: toggled(form.notifyMemberIds, id) });
        }}
      />
    </>
  );
}

/** The fields of the page: switch, address, texts, services, who gets sign-ups and the power of attorney option. */
export function PublicPageFields({ form, services, people, disabled, onChange }: Readonly<Props>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <ChipButton
        testID="pp-enabled"
        label={copyOf(form.enabled ? 'firm.pp.on' : 'firm.pp.off')}
        selected={form.enabled}
        disabled={disabled}
        onPress={() => {
          onChange({ enabled: !form.enabled });
        }}
      />
      <Field
        testID="pp-slug"
        label={copyOf('firm.pp.slug')}
        hint={copyOf('firm.pp.slugHint')}
        value={form.slug}
        maxLength={40}
        autoCapitalize="none"
        editable={!disabled}
        onChangeText={(slug) => {
          onChange({ slug });
        }}
      />
      <Texts form={form} disabled={disabled} onChange={onChange} />
      <Caption text={copyOf('firm.pp.services')} />
      {services.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.pp.noServices')}</Text>
      ) : (
        <MultiChoiceRow
          id="pp-service"
          choices={[...services]}
          values={form.serviceIds}
          onToggle={(id) => {
            if (!disabled) onChange({ serviceIds: toggled(form.serviceIds, id) });
          }}
        />
      )}
      <Who form={form} people={people} disabled={disabled} onChange={onChange} />
      <Privacy form={form} disabled={disabled} onChange={onChange} />
      <ChipButton
        testID="pp-poa"
        label={copyOf('firm.pp.poa')}
        selected={form.poaWithProposal}
        disabled={disabled}
        onPress={() => {
          onChange({ poaWithProposal: !form.poaWithProposal });
        }}
      />
    </View>
  );
}
