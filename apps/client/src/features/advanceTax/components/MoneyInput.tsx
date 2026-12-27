import { Field } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';

const ERRORS = {
  required: 'advanceTax.amountRequired',
  not_an_amount: 'advanceTax.amountError',
  too_large: 'advanceTax.amountTooLarge',
} as const;

/** A field for an amount, with the number keyboard on the phone. */
export function MoneyInput({
  label,
  hint,
  error,
  value,
  onChange,
  testID,
}: Readonly<{
  label: string;
  hint?: string;
  error?: keyof typeof ERRORS | null;
  value: string;
  onChange: (text: string) => void;
  testID: string;
}>) {
  const copyOf = useCopy();
  return (
    <Field
      testID={testID}
      label={label}
      {...(hint ? { hint } : {})}
      {...(error ? { error: copyOf(ERRORS[error]) } : {})}
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      inputMode="decimal"
      autoComplete="off"
    />
  );
}
