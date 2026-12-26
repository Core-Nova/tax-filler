import type { DocumentText } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { LinkButton, Tap, Text } from '../components/ui';
import { localText } from '../interview/logic';
import { useColors, useI18n } from '../providers';
import { radius, size, space, stroke } from '../theme/tokens';
import { type Picked, TEXT_LINE, distinctFound, targetFor, writtenValue } from './pickText';
import { fill } from './logic';
import type { ProposalField } from './types';

const FIRST_SHOWN = 12;

/** One value or line to tap: what it is called on the paper, and what it says. */
function Pick({
  label,
  shown,
  testID,
  onPress,
}: Readonly<{
  label: string;
  shown: string;
  testID: string;
  onPress: () => void;
}>) {
  const colors = useColors();
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        minHeight: size.touchTarget,
        justifyContent: 'center',
        maxWidth: '100%',
        paddingHorizontal: space.md,
        paddingVertical: space.xs,
        borderRadius: radius.input,
        borderWidth: stroke.regular,
        borderColor: colors.outline,
        backgroundColor: colors.surface,
      }}
    >
      {label ? (
        <Text variant="caption" color={colors.textSecondary}>
          {label}
        </Text>
      ) : null}
      <Text>{shown}</Text>
    </Tap>
  );
}

interface Target {
  fields: readonly ProposalField[];
  inputs: Readonly<Record<string, string>>;
  focused: string | undefined;
  onFill: (key: string, value: string) => void;
  t: ReturnType<typeof useI18n>['t'];
  lang: 'bg' | 'en';
}

/** Writes the tapped value where it belongs; the answer is the sentence that says where, or what to do first. */
function writePicked(picked: Picked, target: Target): string {
  const { fields, inputs, focused, onFill, t, lang } = target;
  const field = targetFor(picked, fields, inputs, focused);
  if (!field) return t('found.chooseBox');
  onFill(field.key, writtenValue(picked, field, lang));
  return fill(t('found.added'), { field: localText(field.label, lang) || t('manual.note') });
}

/**
 * "Found in the document" (K27): the values and lines read from any page or photo. A tap writes one into the input the
 * person was last in, or into the first empty input made for it, and says where it went.
 */
export function FoundText({
  text,
  fields,
  inputs,
  focused,
  onFill,
}: Readonly<{
  text: DocumentText | undefined;
  fields: readonly ProposalField[];
  inputs: Readonly<Record<string, string>>;
  /** The input the person was last in. */
  focused: string | undefined;
  onFill: (key: string, value: string) => void;
}>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const [all, setAll] = useState(false);
  const [lines, setLines] = useState(false);
  const [status, setStatus] = useState('');
  if (!text || text.lines.length === 0) return null;

  const target: Target = { fields, inputs, focused, onFill, t, lang };
  const found = distinctFound(text);
  const shown = all ? found : found.slice(0, FIRST_SHOWN);
  // how an amount is written does not depend on the field it ends up in
  const amount: ProposalField = { key: 'amount', type: 'money', confidence: 1 };

  return (
    <View
      testID="found-text"
      style={{
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.card,
        borderWidth: stroke.regular,
        borderColor: colors.border,
      }}
    >
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {t('found.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t(found.length > 0 ? 'found.body' : 'found.noValues')}
      </Text>
      <Text aria-live="polite" variant="caption" color={colors.textSecondary} testID="found-status">
        {status}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {shown.map((f, i) => (
          <Pick
            key={found.indexOf(f)}
            testID={`found-${String(i)}`}
            label={f.label}
            shown={f.kind === 'amount' ? writtenValue(f, amount, lang) : f.value}
            onPress={() => {
              setStatus(writePicked(f, target));
            }}
          />
        ))}
      </View>
      {found.length > shown.length ? (
        <LinkButton
          testID="found-more"
          align="flex-start"
          label={fill(t('found.more'), { n: found.length - shown.length })}
          onPress={() => {
            setAll(true);
          }}
        />
      ) : null}
      <LinkButton
        testID="found-lines"
        align="flex-start"
        label={t(lines ? 'found.hideText' : 'found.showText')}
        onPress={() => {
          setLines(!lines);
        }}
      />
      {lines ? (
        <View style={{ gap: space.xs }}>
          {text.lines.map((line, i) => (
            <Pick
              key={text.lines.indexOf(line)}
              testID={`found-line-${String(i)}`}
              label=""
              shown={line.text}
              onPress={() => {
                setStatus(writePicked({ kind: TEXT_LINE, value: line.text }, target));
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
