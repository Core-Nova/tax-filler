import { TextInput, View } from 'react-native';
import { useColors, useI18n } from '../providers';
import { radius, size, space, stroke, type } from '../theme/tokens';
import { Text } from './ui';

/**
 * A value read from a document, as a labelled input. `selected` outlines it (the matching box
 * on the page is outlined too); `needsInput` adds the amber hint for values we are unsure about.
 */
export function ValueRow({
  label,
  value,
  onChange,
  onFocus,
  selected,
  needsInput,
  error,
  suffix,
  keyboardType,
  testID,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onFocus: () => void;
  selected: boolean;
  needsInput: boolean;
  error?: string | undefined;
  suffix?: string | undefined;
  keyboardType?: 'default' | 'decimal-pad' | 'number-pad';
  testID?: string;
}) {
  const colors = useColors();
  const { t } = useI18n();
  const empty = value.trim() === '';
  const amber = needsInput && empty;
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label" color={colors.textSecondary}>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <TextInput
          testID={testID}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          onFocus={onFocus}
          keyboardType={keyboardType ?? 'default'}
          style={[
            type.body,
            {
              flex: 1,
              minHeight: size.input,
              borderRadius: radius.input,
              borderWidth: selected || error || amber ? stroke.strong : stroke.regular,
              borderColor: error
                ? colors.error
                : amber
                  ? colors.warning
                  : selected
                    ? colors.brand
                    : colors.outline,
              backgroundColor: colors.surface,
              color: colors.text,
              paddingHorizontal: space.lg,
            },
          ]}
        />
        {suffix ? <Text variant="answer">{suffix}</Text> : null}
      </View>
      {error ? (
        <Text
          variant="caption"
          color={colors.error}
          accessibilityRole="alert"
          testID={testID ? `${testID}-error` : undefined}
        >
          {error}
        </Text>
      ) : amber ? (
        <Text
          variant="caption"
          color={colors.warning}
          testID={testID ? `${testID}-hint` : undefined}
        >
          {`⚠ ${t('check.typeThis')}`}
        </Text>
      ) : null}
    </View>
  );
}
