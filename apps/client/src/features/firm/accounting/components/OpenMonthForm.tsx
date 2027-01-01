import { type ReactNode, useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { monthLabel, monthToFile, parseMonth } from '../model/months';
import type { Scope } from '../model/scope';

/** Opens a month: the one due next is filled in. The service refuses a month that cannot be opened; `children` says why. */
export function OpenMonthForm({
  scope,
  busy,
  onOpen,
  children,
}: Readonly<{
  scope: Scope;
  busy: boolean;
  onOpen: (month: string) => void;
  children: ReactNode;
}>) {
  const copyOf = useCopy();
  const [typed, setTyped] = useState(() => monthLabel(monthToFile(sofiaDay(new Date()))));
  const [wrong, setWrong] = useState(false);
  const open = useCallback(() => {
    const month = parseMonth(typed);
    setWrong(month === null);
    if (month !== null) onOpen(month);
  }, [typed, onOpen]);
  return (
    <View style={{ gap: space.sm }} testID={`${scope}-open-month`}>
      <Field
        testID={`${scope}-open-month-field`}
        label={copyOf('firm.vat.months.open.field')}
        hint={copyOf('firm.vat.months.open.hint')}
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={open}
        {...(wrong ? { error: copyOf('firm.vat.months.open.wrong') } : {})}
      />
      <PrimaryButton
        testID={`${scope}-open-month-go`}
        label={copyOf('firm.vat.months.open')}
        loading={busy}
        onPress={open}
      />
      {children}
    </View>
  );
}
