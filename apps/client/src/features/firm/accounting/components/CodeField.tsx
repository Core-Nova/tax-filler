import { useState } from 'react';
import { View } from 'react-native';
import { Field, LinkButton } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { ChoiceRow } from '../../components/FileParts';
import type { BgEn } from '../model/scope';

interface Code {
  code: string;
  name: BgEn;
}

/**
 * A code of the rule pack: typed by those who know it, with its name under the field, or chosen from the list by those
 * who do not. The codes come from the layout of the year.
 */
export function CodeField({
  id,
  label,
  codes,
  value,
  error,
  onChange,
  onEnter,
}: Readonly<{
  id: string;
  label: string;
  codes: Code[];
  value: string;
  error?: string;
  onChange: (code: string) => void;
  onEnter?: () => void;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const known = codes.find((c) => c.code === value.trim());
  return (
    <View style={{ gap: space.xs }}>
      <Field
        testID={id}
        label={label}
        value={value}
        autoCapitalize="none"
        onChangeText={onChange}
        {...(onEnter ? { onSubmitEditing: onEnter } : {})}
        {...(known ? { hint: known.name[lang] } : {})}
        {...(error ? { error } : {})}
      />
      <LinkButton
        align="flex-start"
        testID={`${id}-list`}
        label={copyOf(open ? 'firm.vat.codes.hide' : 'firm.vat.codes.show')}
        onPress={() => {
          setOpen((now) => !now);
        }}
      />
      {open ? (
        <ChoiceRow
          id={`${id}-choice`}
          choices={codes.map((c) => ({ value: c.code, label: `${c.code} – ${c.name[lang]}` }))}
          value={value}
          onChange={(code) => {
            onChange(code);
            setOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}
