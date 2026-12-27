import type { ComponentRef, ReactNode, RefObject } from 'react';
import { TextInput, View } from 'react-native';
import { useColors } from '../../../../providers';
import { radius, size, space, stroke, type as fonts } from '../../../../theme/tokens';

/** One cell of a table with fixed column widths. */
export function Cell({
  width,
  role = 'cell',
  right,
  label,
  children,
}: Readonly<{
  width: number;
  role?: 'cell' | 'columnheader';
  right?: boolean;
  /** The whole text for a screen reader when the cell shows only its start. */
  label?: string;
  children?: ReactNode;
}>) {
  return (
    <View
      role={role}
      {...(label ? { 'aria-label': label } : {})}
      style={{
        width,
        overflow: 'hidden',
        paddingHorizontal: space.sm,
        justifyContent: 'center',
        alignItems: right ? 'flex-end' : 'flex-start',
      }}
    >
      {children}
    </View>
  );
}

type InputRef = ComponentRef<typeof TextInput>;

/** Enter keeps the focus in the table. react-native-web knows only the older name of the property. */
const STAY = { submitBehavior: 'submit', blurOnSubmit: false } as const;

/** One field of a row for typing; Enter saves the row from any of them. */
export function RowInput({
  label,
  value,
  wrong,
  right,
  onChange,
  onEnter,
  inputRef,
  testID,
}: Readonly<{
  label: string;
  value: string;
  wrong: boolean;
  right?: boolean;
  onChange: (value: string) => void;
  onEnter: () => void;
  inputRef?: RefObject<InputRef | null>;
  testID: string;
}>) {
  const colors = useColors();
  return (
    <TextInput
      ref={inputRef}
      testID={testID}
      accessibilityLabel={label}
      aria-invalid={wrong}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onEnter}
      {...STAY}
      autoCapitalize="none"
      autoCorrect={false}
      style={[
        fonts.caption,
        {
          width: '100%',
          minHeight: size.minTapTarget,
          paddingHorizontal: space.xs,
          borderWidth: wrong ? stroke.strong : stroke.hairline,
          borderRadius: radius.xs,
          borderColor: wrong ? colors.error : colors.outline,
          color: colors.text,
          backgroundColor: colors.surface,
          textAlign: right ? 'right' : 'left',
        },
      ]}
    />
  );
}
