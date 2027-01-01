import { View } from 'react-native';
import { Field, Text, Tap } from '../../../components/ui';
import type { Language } from '../../../i18n/messages';
import { useColors } from '../../../providers';
import { radius, size, space } from '../../../theme/tokens';
import { copy } from '../../../i18n/copy';
import { type FieldRow, fieldRows } from '../model/fields';
import type { FieldSpec } from '../model/types';
import '../../../i18n/recordCatalog';

/** Label and value pairs of a record, read-only; an unset field says so quietly. */
export function FieldList({ rows, language }: { rows: FieldRow[]; language: Language }) {
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="record-fields">
      {rows.map((row) => (
        <View key={row.key} style={{ gap: 2 }} testID={`field-${row.key}`}>
          <Text variant="caption" color={colors.textSecondary}>
            {row.label}
          </Text>
          <Text color={row.empty ? colors.textSecondary : colors.text}>
            {row.empty ? copy(language, 'record.empty') : row.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

function EnumChoice({
  spec,
  value,
  language,
  onChange,
}: {
  spec: FieldSpec;
  value: string;
  language: Language;
  onChange: (text: string) => void;
}) {
  const colors = useColors();
  return (
    <View
      style={{ gap: space.sm }}
      accessibilityRole="radiogroup"
      aria-label={spec.label[language]}
    >
      <Text variant="label" color={colors.textSecondary}>
        {spec.label[language]}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {spec.options?.map((o) => (
          <Tap
            key={o.value}
            testID={`edit-${spec.key}-${o.value}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: o.value === value }}
            accessibilityLabel={o.label[language]}
            onPress={() => onChange(o.value)}
            style={{
              minHeight: size.touchTarget,
              justifyContent: 'center',
              paddingHorizontal: space.lg,
              borderRadius: radius.pill,
              borderWidth: 1.5,
              borderColor: o.value === value ? colors.brand : colors.outline,
              backgroundColor: o.value === value ? colors.brandTint : colors.surface,
            }}
          >
            <Text variant="label">{o.label[language]}</Text>
          </Tap>
        ))}
      </View>
    </View>
  );
}

/** One input per editable field; money edits the amount only (the currency stays as it is). */
export function EditForm({
  fields,
  draft,
  invalid,
  language,
  onChange,
}: {
  fields: FieldSpec[];
  draft: Record<string, string>;
  invalid: string[];
  language: Language;
  onChange: (key: string, text: string) => void;
}) {
  const editable = fields.filter((f) => !f.readOnly);
  return (
    <View style={{ gap: space.lg }} testID="record-edit">
      {editable.map((spec) =>
        spec.kind === 'enum' && spec.options ? (
          <EnumChoice
            key={spec.key}
            spec={spec}
            value={draft[spec.key] ?? ''}
            language={language}
            onChange={(text) => onChange(spec.key, text)}
          />
        ) : (
          <Field
            key={spec.key}
            testID={`edit-${spec.key}`}
            label={spec.label[language]}
            value={draft[spec.key] ?? ''}
            onChangeText={(text) => onChange(spec.key, text)}
            {...(spec.kind === 'date' ? { placeholder: 'YYYY-MM-DD' } : {})}
            {...(spec.kind === 'money' || spec.kind === 'number'
              ? { keyboardType: 'decimal-pad' as const }
              : {})}
            {...(invalid.includes(spec.key)
              ? { error: copy(language, 'record.check.invalid') }
              : {})}
          />
        ),
      )}
    </View>
  );
}

/** The "check your changes" list: each changed field with its value before and after. */
export function ChangeReview({
  before,
  after,
  changed,
  fields,
  language,
}: {
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  changed: string[];
  fields: FieldSpec[];
  language: Language;
}) {
  const colors = useColors();
  const specs = fields.filter((f) => changed.includes(f.key));
  const was = fieldRows(before, specs, language);
  const now = fieldRows(after, specs, language);
  const empty = copy(language, 'record.empty');
  return (
    <View style={{ gap: space.md }} testID="record-review">
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copy(language, 'record.check.title')}
      </Text>
      <Text color={colors.textSecondary}>
        {copy(language, changed.length ? 'record.check.intro' : 'record.check.none')}
      </Text>
      {was.map((row, i) => (
        <View key={row.key} style={{ gap: 2 }} testID={`change-${row.key}`}>
          <Text variant="label">{row.label}</Text>
          <Text color={colors.textSecondary}>
            {copy(language, 'record.check.before', { value: row.empty ? empty : row.text })}
          </Text>
          <Text>
            {copy(language, 'record.check.after', {
              value: now[i]?.empty ? empty : (now[i]?.text ?? ''),
            })}
          </Text>
        </View>
      ))}
    </View>
  );
}
