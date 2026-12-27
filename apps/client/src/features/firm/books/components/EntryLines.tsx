import { type ComponentRef, type RefObject, useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { Field, LinkButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { radius, size, space, stroke, type as fonts } from '../../../../theme/tokens';
import { useIsPhone } from '../../components/AreaTabs';
import { ChipButton } from '../../components/FirmParts';
import { Cell } from '../../accounting/components/TableParts';
import { accountOf, nameOf } from '../model/chart';
import { type LineDraft, type LineField, missingAmount, typedAmount } from '../model/entryDraft';
import type { EntryEditor } from '../hooks/useEntryEditor';
import type { BookAccount } from '../model/types';
import { AccountField, AccountOffers } from './BookParts';

type LinesProps = Readonly<{ editor: EntryEditor; chart: BookAccount[] }>;
type Column = 'account' | 'debit' | 'credit' | 'partnerName' | 'dueOn' | 'note';

/** Together with the button they fit the workspace of a 1280 px window, so nothing is cut off at its edge. */
const COLUMNS: { key: Column; width: number; right?: boolean }[] = [
  { key: 'account', width: 200 },
  { key: 'debit', width: 115, right: true },
  { key: 'credit', width: 115, right: true },
  { key: 'partnerName', width: 160 },
  { key: 'dueOn', width: 110 },
  { key: 'note', width: 150 },
];
const REMOVE = 110;

type InputRef = ComponentRef<typeof TextInput>;
/** Enter keeps the focus in the table. react-native-web knows only the older name of the property. */
const STAY = { submitBehavior: 'submit', blurOnSubmit: false } as const;

function LineInput({
  label,
  value,
  wrong,
  right,
  testID,
  inputRef,
  onChange,
  onEnter,
  onFocus,
}: Readonly<{
  label: string;
  value: string;
  wrong: boolean;
  right: boolean;
  testID: string;
  inputRef: RefObject<InputRef | null> | undefined;
  onChange: (value: string) => void;
  onEnter: () => void;
  onFocus: () => void;
}>) {
  const colors = useColors();
  return (
    <TextInput
      {...(inputRef ? { ref: inputRef } : {})}
      testID={testID}
      accessibilityLabel={label}
      aria-invalid={wrong}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onEnter}
      onFocus={onFocus}
      {...STAY}
      autoCapitalize="none"
      autoCorrect={false}
      style={[
        fonts.caption,
        {
          width: '100%',
          minHeight: size.minTapTarget,
          paddingHorizontal: space.sm,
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

/** What is wrong with a line, in words; the red frame of the field is not the only sign. */
function LineProblems({ editor, line }: Readonly<{ editor: EntryEditor; line: LineDraft }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const wrong = [...new Set(Object.values(editor.problems?.lines[line.key] ?? {}))];
  if (wrong.length === 0) return null;
  return (
    <Text variant="caption" color={colors.error} testID={`books-line-wrong-${String(line.key)}`}>
      {wrong.map((code) => copyOf(`firm.books.line.wrong.${code}`)).join(' ')}
    </Text>
  );
}

/** Puts what the entry lacks on the side of this line that would make it balance. */
function FillMissing({ editor, line }: Readonly<{ editor: EntryEditor; line: LineDraft }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const missing = missingAmount(editor.draft.lines);
  if (!missing || line.debit.trim() || line.credit.trim() || !line.account.trim()) return null;
  const amount = typedAmount(missing.amount, lang);
  return (
    <ChipButton
      testID={`books-line-fill-${String(line.key)}`}
      label={copyOf(`firm.books.line.fill.${missing.side}`, { amount })}
      onPress={() => {
        editor.setLine(line.key, { [missing.side]: amount });
      }}
    />
  );
}

function LineRow({
  editor,
  chart,
  line,
  n,
  first,
  onEnter,
}: LinesProps &
  Readonly<{
    line: LineDraft;
    n: number;
    /** The account field of the last line, which Enter moves to. */
    first: RefObject<InputRef | null> | undefined;
    onEnter: () => void;
  }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const [near, setNear] = useState(false);
  const wrong = editor.problems?.lines[line.key] ?? {};
  const known = accountOf(chart, line.account);
  return (
    <View style={{ borderBottomWidth: stroke.hairline, borderColor: colors.border }}>
      <View role="row" style={{ flexDirection: 'row', paddingVertical: space.xs }}>
        {COLUMNS.map((c) => (
          <Cell key={c.key} width={c.width}>
            <LineInput
              testID={`books-line-${c.key}-${String(line.key)}`}
              label={copyOf('firm.books.line.field', {
                name: copyOf(`firm.books.line.${c.key}`),
                n: String(n),
              })}
              value={line[c.key]}
              right={c.right ?? false}
              wrong={wrong[c.key as LineField] !== undefined}
              inputRef={c.key === 'account' ? first : undefined}
              onChange={(value) => {
                editor.setLine(line.key, { [c.key]: value });
              }}
              onEnter={onEnter}
              onFocus={() => {
                setNear(c.key === 'account');
              }}
            />
          </Cell>
        ))}
        <Cell width={REMOVE}>
          <LinkButton
            testID={`books-line-remove-${String(line.key)}`}
            label={copyOf('firm.books.line.remove')}
            accessibilityLabel={copyOf('firm.books.line.remove.of', { n: String(n) })}
            onPress={() => {
              editor.removeLine(line.key);
            }}
          />
        </Cell>
      </View>
      <View style={{ paddingHorizontal: space.sm, paddingBottom: space.xs, gap: space.xs }}>
        {known ? <Text variant="caption">{nameOf(known, lang)}</Text> : null}
        {near ? (
          <AccountOffers
            id={`books-line-account-${String(line.key)}`}
            chart={chart}
            typed={line.account}
            onChoose={(account) => {
              editor.setLine(line.key, { account });
            }}
          />
        ) : null}
        <FillMissing editor={editor} line={line} />
        <LineProblems editor={editor} line={line} />
      </View>
    </View>
  );
}

/** The lines as a table for the keyboard: Tab goes along the line, Enter opens the next one. */
function LineTable({ editor, chart }: LinesProps) {
  const copyOf = useCopy();
  const colors = useColors();
  const last = useRef<InputRef>(null);
  const { lines } = editor.draft;
  const count = useRef(lines.length);
  useEffect(() => {
    if (lines.length > count.current) last.current?.focus();
    count.current = lines.length;
  }, [lines.length]);
  return (
    <ScrollView horizontal tabIndex={0}>
      <View role="table" aria-label={copyOf('firm.books.entry.lines')} testID="books-line-table">
        <View role="row" style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted }}>
          {COLUMNS.map((c) => (
            <Cell key={c.key} width={c.width} role="columnheader" right={c.right ?? false}>
              <Text variant="caption" color={colors.textSecondary}>
                {copyOf(`firm.books.line.${c.key}`)}
              </Text>
            </Cell>
          ))}
          <Cell width={REMOVE} role="columnheader" label={copyOf('firm.books.line.remove')} />
        </View>
        {lines.map((line, i) => (
          <LineRow
            key={line.key}
            editor={editor}
            chart={chart}
            line={line}
            n={i + 1}
            first={i === lines.length - 1 ? last : undefined}
            onEnter={editor.addLine}
          />
        ))}
      </View>
    </ScrollView>
  );
}

const CARD_FIELDS = ['debit', 'credit', 'partnerName', 'dueOn', 'note'] as const;

/** The same lines as cards on a phone. */
function LineCard({
  editor,
  chart,
  line,
  n,
}: LinesProps & Readonly<{ line: LineDraft; n: number }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const wrong = editor.problems?.lines[line.key] ?? {};
  return (
    <View
      testID={`books-line-card-${String(line.key)}`}
      style={{
        gap: space.sm,
        padding: space.md,
        borderWidth: stroke.hairline,
        borderRadius: radius.input,
        borderColor: colors.border,
      }}
    >
      <Text variant="label">{copyOf('firm.books.line.title', { n: String(n) })}</Text>
      <AccountField
        id={`books-line-account-${String(line.key)}`}
        label={copyOf('firm.books.line.account')}
        chart={chart}
        value={line.account}
        error={wrong.account ? copyOf('firm.books.line.wrong.account') : undefined}
        onChange={(account) => {
          editor.setLine(line.key, { account });
        }}
      />
      {CARD_FIELDS.map((name) => (
        <Field
          key={name}
          testID={`books-line-${name}-${String(line.key)}`}
          label={copyOf(`firm.books.line.${name}`)}
          value={line[name]}
          {...(name === 'debit' || name === 'credit' ? { inputMode: 'decimal' as const } : {})}
          onChangeText={(value) => {
            editor.setLine(line.key, { [name]: value });
          }}
        />
      ))}
      <FillMissing editor={editor} line={line} />
      <LineProblems editor={editor} line={line} />
      <LinkButton
        align="flex-start"
        testID={`books-line-remove-${String(line.key)}`}
        label={copyOf('firm.books.line.remove')}
        accessibilityLabel={copyOf('firm.books.line.remove.of', { n: String(n) })}
        color={colors.error}
        onPress={() => {
          editor.removeLine(line.key);
        }}
      />
    </View>
  );
}

/** The lines of an entry being typed: a table on a wide screen, cards on a phone. */
export function EntryLines(props: LinesProps) {
  const copyOf = useCopy();
  const phone = useIsPhone();
  const { editor, chart } = props;
  return (
    <View style={{ gap: space.sm }}>
      {phone ? (
        editor.draft.lines.map((line, i) => (
          <LineCard key={line.key} editor={editor} chart={chart} line={line} n={i + 1} />
        ))
      ) : (
        <LineTable {...props} />
      )}
      <LinkButton
        align="flex-start"
        testID="books-line-add"
        label={copyOf('firm.books.line.add')}
        onPress={editor.addLine}
      />
    </View>
  );
}
