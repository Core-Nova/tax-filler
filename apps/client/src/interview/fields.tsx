import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { Text, Tap } from '../components/ui';
import { useColors, useI18n } from '../providers';
import { radius, size, space, type } from '../theme/tokens';
import { allowedKinds, maxIdentifierLength } from './identifiers';
import { COUNTRIES, countryName, searchCountries } from './countries';
import { currencyLabel, localText } from './logic';
import type { DateParts } from './logic';
import type { Question } from './types';
import { selectedProps } from '../components/selectedState';

function useInputStyle(hasError: boolean) {
  const colors = useColors();
  return [
    type.body,
    {
      minHeight: size.input,
      borderRadius: radius.input,
      borderWidth: 1.5,
      borderColor: hasError ? colors.error : colors.outline,
      backgroundColor: colors.surface,
      color: colors.text,
      paddingHorizontal: space.lg,
    },
  ];
}

interface BaseProps {
  question: Question;
  hasError: boolean;
  onSubmit: () => void;
  /** Called when the input loses focus (desktop block page saves on blur). */
  onBlur?: () => void;
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="label" color={colors.textSecondary}>
        {label}
      </Text>
      {children}
    </View>
  );
}

/** A single-line input with an optional suffix such as a currency or "%". */
function SuffixInput({
  label,
  suffix,
  value,
  onChange,
  hasError,
  onSubmit,
  onBlur,
  placeholder,
  keyboardType,
  testID,
}: {
  label: string;
  suffix?: string;
  value: string;
  onChange: (v: string) => void;
  hasError: boolean;
  onSubmit: () => void;
  onBlur?: (() => void) | undefined;
  placeholder?: string;
  keyboardType: TextInputProps['keyboardType'];
  testID: string;
}) {
  const colors = useColors();
  const style = useInputStyle(hasError);
  return (
    <Labeled label={label}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <TextInput
          testID={testID}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          keyboardType={keyboardType}
          inputMode={keyboardType === 'number-pad' ? 'numeric' : 'decimal'}
          placeholder={placeholder}
          placeholderTextColor={colors.textSecondary}
          onSubmitEditing={onSubmit}
          onBlur={onBlur}
          returnKeyType="done"
          style={[style, { flex: 1 }]}
        />
        {suffix ? (
          <Text variant="answer" accessibilityRole="text">
            {suffix}
          </Text>
        ) : null}
      </View>
    </Labeled>
  );
}

export function AmountField({
  question,
  currency,
  value,
  onChange,
  hasError,
  onSubmit,
  onBlur,
}: BaseProps & { currency: string; value: string; onChange: (v: string) => void }) {
  const { t, lang } = useI18n();
  return (
    <SuffixInput
      testID="field-money"
      label={`${t('field.amount')} (${currencyLabel(currency)})`}
      suffix={currencyLabel(currency)}
      value={value}
      onChange={onChange}
      hasError={hasError}
      onSubmit={onSubmit}
      onBlur={onBlur}
      placeholder={question.placeholder ? localText(question.placeholder, lang) : undefined}
      keyboardType="decimal-pad"
    />
  );
}

export function NumberField({
  question,
  value,
  onChange,
  hasError,
  onSubmit,
  onBlur,
}: BaseProps & { value: string; onChange: (v: string) => void }) {
  const { t, lang } = useI18n();
  return (
    <SuffixInput
      testID="field-number"
      label={t('field.number')}
      value={value}
      onChange={onChange}
      hasError={hasError}
      onSubmit={onSubmit}
      onBlur={onBlur}
      placeholder={question.placeholder ? localText(question.placeholder, lang) : undefined}
      keyboardType="number-pad"
    />
  );
}

export function PercentField({
  question,
  value,
  onChange,
  hasError,
  onSubmit,
  onBlur,
}: BaseProps & { value: string; onChange: (v: string) => void }) {
  const { t, lang } = useI18n();
  return (
    <SuffixInput
      testID="field-percent"
      label={t('field.percent')}
      suffix="%"
      value={value}
      onChange={onChange}
      hasError={hasError}
      onSubmit={onSubmit}
      onBlur={onBlur}
      placeholder={question.placeholder ? localText(question.placeholder, lang) : undefined}
      keyboardType="decimal-pad"
    />
  );
}

/** A personal or company number: digits only, as long as the longest allowed kind. */
export function IdentifierField({
  question,
  value,
  onChange,
  hasError,
  onSubmit,
  onBlur,
}: BaseProps & { value: string; onChange: (v: string) => void }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const style = useInputStyle(hasError);
  const maxLength = maxIdentifierLength(allowedKinds(question.kinds));
  const label = t('field.identifier');
  return (
    <Labeled label={label}>
      <TextInput
        testID="field-identifier"
        accessibilityLabel={label}
        value={value}
        onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, maxLength))}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={maxLength}
        autoComplete="off"
        autoCorrect={false}
        placeholder={question.placeholder ? localText(question.placeholder, lang) : undefined}
        placeholderTextColor={colors.textSecondary}
        onSubmitEditing={onSubmit}
        onBlur={onBlur}
        returnKeyType="done"
        style={style}
      />
    </Labeled>
  );
}

type DatePartContext = Omit<BaseProps, 'question'> & {
  value: DateParts;
  onChange: (v: DateParts) => void;
  colors: ReturnType<typeof useColors>;
  style: ReturnType<typeof useInputStyle>;
};

function renderDatePart(
  ctx: DatePartContext,
  key: keyof DateParts,
  label: string,
  maxLength: number,
  width: number,
) {
  const { value, onChange, colors, style, onSubmit, onBlur } = ctx;
  return (
    <View style={{ width, gap: space.sm }}>
      <Text variant="label" color={colors.textSecondary}>
        {label}
      </Text>
      <TextInput
        testID={`field-${key}`}
        accessibilityLabel={label}
        value={value[key]}
        onChangeText={(v) =>
          onChange({ ...value, [key]: v.replace(/\D/g, '').slice(0, maxLength) })
        }
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={maxLength}
        onSubmitEditing={onSubmit}
        onBlur={onBlur}
        style={[style, { textAlign: 'center', paddingHorizontal: space.sm }]}
      />
    </View>
  );
}

/** Three short fields, day / month / year: no wheel and no calendar popup. */
export function DateField({
  value,
  onChange,
  hasError,
  onSubmit,
  onBlur,
}: Omit<BaseProps, 'question'> & { value: DateParts; onChange: (v: DateParts) => void }) {
  const { t } = useI18n();
  const colors = useColors();
  const style = useInputStyle(hasError);
  const ctx = { value, onChange, hasError, onSubmit, onBlur, colors, style };
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      {renderDatePart(ctx, 'day', t('field.day'), 2, 80)}
      {renderDatePart(ctx, 'month', t('field.month'), 2, 80)}
      {renderDatePart(ctx, 'year', t('field.year'), 4, 120)}
    </View>
  );
}

export function TextField({
  question,
  value,
  onChange,
  hasError,
  onBlur,
}: BaseProps & { value: string; onChange: (v: string) => void }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const style = useInputStyle(hasError);
  return (
    <Labeled label={t('field.text')}>
      <TextInput
        testID="field-text"
        accessibilityLabel={t('field.text')}
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        multiline
        maxLength={question.maxLength ?? 500}
        placeholder={question.placeholder ? localText(question.placeholder, lang) : undefined}
        placeholderTextColor={colors.textSecondary}
        style={[style, { minHeight: 120, paddingVertical: space.md, textAlignVertical: 'top' }]}
      />
    </Labeled>
  );
}

/** Search-and-pick from a built-in list; the value is the ISO code. */
export function CountryField({
  value,
  onChange,
  hasError,
}: Omit<BaseProps, 'question' | 'onSubmit'> & {
  value: string;
  onChange: (code: string) => void;
}) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const style = useInputStyle(hasError);
  const [query, setQuery] = useState('');
  const results = searchCountries(query, lang);
  return (
    <View style={{ gap: space.md }}>
      <Labeled label={t('field.countrySearch')}>
        <TextInput
          testID="field-country-search"
          accessibilityLabel={t('field.countrySearch')}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          style={style}
        />
      </Labeled>
      {value && COUNTRIES.some((c) => c.code === value) ? (
        <Text variant="answer" testID="country-selected">
          {`✓ ${countryName(value, lang)} (${value}) – ${t('interview.selected')}`}
        </Text>
      ) : null}
      {results.length === 0 ? (
        <Text color={colors.textSecondary}>{t('field.countryNone')}</Text>
      ) : (
        <View accessibilityRole="list">
          {results.map((c) => {
            const selected = c.code === value;
            return (
              <View key={c.code} role="listitem">
                <Tap
                  testID={`country-${c.code}`}
                  accessibilityRole="button"
                  accessibilityLabel={countryName(c.code, lang)}
                  {...selectedProps(selected, false, 'button')}
                  onPress={() => onChange(c.code)}
                  style={{
                    minHeight: size.touchTarget,
                    justifyContent: 'center',
                    paddingHorizontal: space.md,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                    backgroundColor: selected ? colors.brandTint : 'transparent',
                  }}
                >
                  <Text variant="body">{selected ? `✓ ${c[lang]}` : c[lang]}</Text>
                </Tap>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}
