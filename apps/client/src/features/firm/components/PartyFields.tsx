import { View } from 'react-native';
import { Field } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import type { PartyForm } from '../model/invoiceDocs';
import { ChipButton } from './FirmParts';

const FIELDS = ['name', 'address', 'identificationNumber', 'vatNumber'] as const;

/** The details of one party of a document; `person` adds the choice "company or private person" (the client). */
export function PartyFields({
  id,
  value,
  onChange,
  person,
}: Readonly<{
  id: string;
  value: PartyForm;
  onChange: (value: PartyForm) => void;
  person?: boolean;
}>) {
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.sm }}>
      {person ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {[false, true].map((individual) => (
            <ChipButton
              key={String(individual)}
              testID={`${id}-${individual ? 'person' : 'company'}`}
              label={copyOf(individual ? 'firm.bill.party.person' : 'firm.bill.party.company')}
              selected={value.individual === individual}
              onPress={() => {
                onChange({ ...value, individual });
              }}
            />
          ))}
        </View>
      ) : null}
      {FIELDS.map((field) => (
        <Field
          key={field}
          testID={`${id}-${field}`}
          label={copyOf(`firm.bill.party.${field}`)}
          {...(field === 'identificationNumber' && value.individual
            ? { hint: copyOf('firm.bill.party.notNeeded') }
            : {})}
          {...(field === 'vatNumber' ? { hint: copyOf('firm.bill.party.vatHint') } : {})}
          value={value[field]}
          onChangeText={(text) => {
            onChange({ ...value, [field]: text });
          }}
        />
      ))}
    </View>
  );
}
