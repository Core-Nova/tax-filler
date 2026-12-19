import type { FirmRenderedTemplate } from '@taxfiller/api-types';
import { useCallback } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { type ItemForm, type TemplateForm, emptyItem } from '../model/templateLibrary';
import { ChipButton } from './FirmParts';

/** What the picker adds to: the subject, the text, the request title or a line. */
export type FieldTarget = 'subject' | 'body' | 'title' | `item-${number}`;

/** The fields a template may use, as buttons; a press adds the field to the text changed last. */
export function FieldPicker({ keys, onPick }: { keys: string[]; onPick: (key: string) => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }} testID="tplib-fields">
      <Text variant="label">{copyOf('firm.tplib.fields')}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.tplib.fieldsHint')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {keys.map((key) => (
          <ChipButton
            key={key}
            testID={`tplib-field-${key}`}
            label={`{${key}} ${copyOf(`firm.tplib.field.${key}`)}`}
            onPress={() => onPick(key)}
          />
        ))}
      </View>
    </View>
  );
}

function patched(items: ItemForm[], index: number, patch: Partial<ItemForm>): ItemForm[] {
  return items.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

/** The lines of a list template: text, and for tasks a due offset and urgency. */
export function ItemLines({
  form,
  onChange,
  onTarget,
}: {
  form: TemplateForm;
  onChange: (items: ItemForm[]) => void;
  onTarget: (target: FieldTarget) => void;
}) {
  const copyOf = useCopy();
  const set = useCallback(
    (index: number, patch: Partial<ItemForm>) => onChange(patched(form.items, index, patch)),
    [form.items, onChange],
  );
  return (
    <View style={{ gap: space.md }} testID="tplib-items">
      {form.items.map((item, index) => (
        <View key={index} style={{ gap: space.sm }}>
          <Field
            testID={`tplib-item-${index}`}
            label={copyOf('firm.tplib.itemText', { n: String(index + 1) })}
            value={item.text}
            onFocus={() => onTarget(`item-${index}`)}
            onChangeText={(text) => {
              onTarget(`item-${index}`);
              set(index, { text });
            }}
          />
          {form.kind === 'task_list' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Field
                testID={`tplib-due-${index}`}
                label={copyOf('firm.tplib.itemDue')}
                value={item.dueInDays}
                keyboardType="numbers-and-punctuation"
                onChangeText={(dueInDays) => set(index, { dueInDays })}
              />
              <ChipButton
                testID={`tplib-urgent-${index}`}
                label={copyOf('firm.tplib.urgent')}
                selected={item.urgent}
                onPress={() => set(index, { urgent: !item.urgent })}
              />
            </View>
          ) : null}
          <LinkButton
            testID={`tplib-remove-${index}`}
            label={copyOf('firm.tplib.removeItem', { n: String(index + 1) })}
            onPress={() => onChange(form.items.filter((_, i) => i !== index))}
          />
        </View>
      ))}
      <ChipButton
        testID="tplib-add-item"
        label={copyOf('firm.tplib.addItem')}
        onPress={() => onChange([...form.items, emptyItem()])}
      />
    </View>
  );
}

/** The draft filled by the service: subject and text of a message, or the lines of a list; fields still without a value. */
export function PreviewBox({
  rendered,
  unknown,
}: {
  rendered: FirmRenderedTemplate | undefined;
  unknown: string[];
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const bad = unknown.length > 0 ? unknown : (rendered?.unknown ?? []);
  return (
    <View style={{ gap: space.xs }} testID="tplib-preview">
      <Text variant="label">{copyOf('firm.tplib.preview')}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.tplib.previewSample')}
      </Text>
      {rendered?.subject ? <Text testID="tplib-preview-subject">{rendered.subject}</Text> : null}
      {rendered?.title ? <Text testID="tplib-preview-title">{rendered.title}</Text> : null}
      {rendered?.body ? <Text testID="tplib-preview-body">{rendered.body}</Text> : null}
      {(rendered?.items ?? []).map((line, index) => (
        <Text key={index} testID={`tplib-preview-item-${index}`}>
          {`• ${line}`}
        </Text>
      ))}
      {bad.length > 0 ? (
        <Text
          variant="caption"
          color={colors.error}
          testID="tplib-unknown"
          accessibilityRole="alert"
        >
          {copyOf('firm.tplib.unknown', { names: bad.map((key) => `{${key}}`).join(', ') })}
        </Text>
      ) : null}
      {rendered && rendered.missing.length > 0 ? (
        <Text variant="caption" color={colors.textSecondary} testID="tplib-missing">
          {copyOf('firm.tplib.missing', {
            names: rendered.missing.map((key) => `{${key}}`).join(', '),
          })}
        </Text>
      ) : null}
    </View>
  );
}
