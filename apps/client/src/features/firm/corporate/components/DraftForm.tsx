import { type ReactNode, type RefObject, useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors } from '../../../../providers';
import { radius, space, stroke } from '../../../../theme/tokens';
import { Caption, type Choice, ChoiceRow, Section } from '../../components/FileParts';
import { ChipButton } from '../../components/FirmParts';
import { CorporateNoticeLine } from './CorporateParts';
import type { CallNotice } from '../../accounting/model/notices';
import {
  type Draft,
  type DraftProblem,
  type Drafts,
  type FieldSpec,
  type FormPart,
  type Values,
  emptyDraft,
  readDrafts,
  typedInto,
} from '../model/drafts';
import { NEW_ROW } from '../model/forms';

/** Drafts of the forms of a year by form, kept while the person looks at another section. */
export type DraftMemory = RefObject<Record<string, { from: string; drafts: Drafts }>>;

/** What a screen knows of the fields that the form does not. */
export interface FormWords {
  /** The choices of a code field; with none the field is not shown. */
  choicesOf?: (part: string, field: string, draft: Draft) => Choice[];
  hides?: (part: string, field: string, draft: Draft) => boolean;
  /** The heading of a row in a list. */
  titleOf?: (part: string, draft: Draft, index: number) => string;
  /** Under the heading of a part: what the engine computed from it. */
  above?: Partial<Record<string, ReactNode>>;
  /** Under the heading of a part that is no list: figures known from elsewhere, which can be put in its fields. */
  filler?: Partial<Record<string, (fill: (given: Draft) => void) => ReactNode>>;
  /** Under the heading of a row: the rule behind it. */
  underTitle?: (part: string, draft: Draft) => ReactNode;
  /** Instead of the plain "Add" button. */
  adder?: (part: string, add: (given: Draft) => void) => ReactNode;
}

interface FormProps {
  id: string;
  parts: readonly FormPart[];
  initial: Drafts;
  submitLabel: string;
  editable: boolean;
  busy: boolean;
  notice: CallNotice | null;
  onReload?: () => void;
  onSubmit: (values: Values) => void;
  memory?: DraftMemory;
  words?: FormWords;
}

/** The drafts of a form; those kept from before come back when the stored values are still the same. */
function useDrafts(id: string, initial: Drafts, memory: DraftMemory | undefined) {
  const from = useMemo(() => JSON.stringify(initial), [initial]);
  const [drafts, setDrafts] = useState<Drafts>(() => {
    const kept = memory?.current[id];
    return kept?.from === from ? kept.drafts : initial;
  });
  const change = useCallback(
    (part: string, rows: (now: Draft[]) => Draft[]) => {
      setDrafts((now) => {
        const next = { ...now, [part]: rows(now[part] ?? []) };
        if (memory) memory.current[id] = { from, drafts: next };
        return next;
      });
    },
    [memory, id, from],
  );
  return { drafts, change, dirty: JSON.stringify(drafts) !== from };
}

interface DraftFieldProps {
  id: string;
  part: string;
  spec: FieldSpec;
  draft: Draft;
  words: FormWords;
  editable: boolean;
  problem: DraftProblem['problem'] | null;
  onChange: (value: string) => void;
}

/** What is said about a field: its name, the sentence under it and what is wrong with it. */
function useFieldWords({ part, spec, problem }: Readonly<DraftFieldProps>) {
  const copyOf = useCopy();
  const label = copyOf(`firm.corp.field.${part}.${spec.name}`);
  return {
    label,
    typedLabel: spec.required ? label : copyOf('firm.corp.optional', { label }),
    ...(spec.hint ? { hint: copyOf(`firm.corp.hint.${part}.${spec.name}`) } : {}),
    ...(problem ? { error: copyOf(`firm.corp.wrong.${problem}`) } : {}),
  };
}

/** A field whose answer is one of a few: the codes of the rule pack, or yes and no. */
function ChoiceField(props: Readonly<DraftFieldProps>) {
  const { id, part, spec, draft, words, editable, onChange } = props;
  const copyOf = useCopy();
  const colors = useColors();
  const { label, hint, error } = useFieldWords(props);
  const value = draft[spec.name] ?? '';
  const answers = [
    { value: 'true', label: copyOf('firm.corp.yes') },
    { value: 'false', label: copyOf('firm.corp.no') },
  ];
  const codes = words.choicesOf?.(part, spec.name, draft) ?? [];
  const choices = spec.kind === 'flag' ? answers : codes;
  if (choices.length === 0) return null;
  const none = copyOf('firm.corp.none');
  const chosen = choices.find((c) => c.value === value)?.label ?? none;
  const clear = !spec.required && spec.kind === 'code' ? { none } : {};
  return (
    <View role="group" aria-label={label} testID={id} style={{ width: '100%', gap: space.xs }}>
      <Caption text={label} />
      {editable ? (
        <ChoiceRow id={id} choices={choices} value={value} onChange={onChange} {...clear} />
      ) : (
        <Text variant="label">{chosen}</Text>
      )}
      {hint ? (
        <Text variant="caption" color={colors.textSecondary}>
          {hint}
        </Text>
      ) : null}
      {error ? (
        <Text variant="caption" color={colors.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function TypedField(props: Readonly<DraftFieldProps>) {
  const { id, spec, draft, editable, onChange } = props;
  const { typedLabel, hint, error } = useFieldWords(props);
  return (
    <View style={{ flexGrow: 1, flexBasis: 260 }}>
      <Field
        testID={id}
        label={typedLabel}
        value={draft[spec.name] ?? ''}
        editable={editable}
        autoComplete="off"
        onChangeText={onChange}
        {...(hint ? { hint } : {})}
        {...(error ? { error } : {})}
      />
    </View>
  );
}

interface PartProps {
  id: string;
  part: FormPart;
  rows: Draft[];
  words: FormWords;
  editable: boolean;
  wrong: DraftProblem | null;
  onRows: (rows: (now: Draft[]) => Draft[]) => void;
}

function RowFields({
  id,
  part,
  rows,
  words,
  editable,
  wrong,
  onRows,
  row,
}: PartProps & { row: number }) {
  const draft = rows[row] ?? {};
  const shown = part.fields.filter((f) => !f.hidden && !words.hides?.(part.key, f.name, draft));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {shown.map((spec) => {
        const Shown = spec.kind === 'code' || spec.kind === 'flag' ? ChoiceField : TypedField;
        return (
          <Shown
            key={spec.name}
            id={[id, part.key, ...(part.many ? [String(row)] : []), spec.name].join('-')}
            part={part.key}
            spec={spec}
            draft={draft}
            words={words}
            editable={editable}
            problem={wrong?.row === row && wrong.field === spec.name ? wrong.problem : null}
            onChange={(value) => {
              onRows((now) => now.map((d, i) => (i === row ? typedInto(d, spec, value) : d)));
            }}
          />
        );
      })}
    </View>
  );
}

/** One row of a list with its heading, its fields and the way to take it out. */
function ListRow(props: Readonly<PartProps & { row: number }>) {
  const { id, part, rows, words, editable, onRows, row } = props;
  const copyOf = useCopy();
  const colors = useColors();
  const draft = rows[row] ?? {};
  const numbered = copyOf(`firm.corp.row.${part.key}`, { n: String(row + 1) });
  const title = words.titleOf?.(part.key, draft, row) || numbered;
  return (
    <View
      accessibilityRole="listitem"
      testID={`${id}-${part.key}-${String(row)}`}
      style={{
        gap: space.sm,
        padding: space.md,
        borderWidth: stroke.hairline,
        borderColor: colors.border,
        borderRadius: radius.input,
      }}
    >
      <Text variant="label">{title}</Text>
      {words.underTitle?.(part.key, draft)}
      <RowFields {...props} />
      {editable ? (
        <LinkButton
          align="flex-start"
          testID={`${id}-${part.key}-${String(row)}-remove`}
          label={copyOf('firm.corp.remove', { title })}
          onPress={() => {
            onRows((now) => now.filter((_, i) => i !== row));
          }}
        />
      ) : null}
    </View>
  );
}

function PartCard(props: Readonly<PartProps>) {
  const { id, part, rows, words, editable, onRows } = props;
  const copyOf = useCopy();
  const add = useCallback(
    (given: Draft) => {
      onRows((now) => [...now, emptyDraft(part, { ...NEW_ROW[part.key], ...given })]);
    },
    [onRows, part],
  );
  return (
    <Section
      id={`${id}-${part.key}`}
      title={copyOf(`firm.corp.part.${part.key}`)}
      note={copyOf(`firm.corp.part.${part.key}.note`)}
    >
      {words.above?.[part.key]}
      {words.filler?.[part.key]?.((given) => {
        onRows(([now]) => [{ ...now, ...given }]);
      })}
      {part.many ? (
        <View accessibilityRole="list" style={{ gap: space.md }}>
          {rows.map((_, row) => (
            // a row has no id of its own; the place in the list is all there is until it is saved
            <ListRow key={String(row)} {...props} row={row} />
          ))}
        </View>
      ) : (
        <RowFields {...props} row={0} />
      )}
      {part.many && rows.length === 0 ? (
        <Text testID={`${id}-${part.key}-empty`}>{copyOf(`firm.corp.empty.${part.key}`)}</Text>
      ) : null}
      {part.many && editable
        ? (words.adder?.(part.key, add) ?? (
            <ChipButton
              testID={`${id}-${part.key}-add`}
              label={copyOf(`firm.corp.add.${part.key}`)}
              onPress={() => {
                add({});
              }}
            />
          ))
        : null}
    </Section>
  );
}

/**
 * A form of a tax year: its parts one under another and one button that sends all of them. The parts are data
 * (`model/forms.ts`), the codes come from the rule pack. The first wrong field is named next to the button too, because it
 * can be far above it.
 */
export function DraftForm(props: Readonly<FormProps>) {
  const { id, parts, initial, submitLabel, editable, busy, notice, onReload, onSubmit } = props;
  const { memory, words = {} } = props;
  const copyOf = useCopy();
  const colors = useColors();
  const { drafts, change, dirty } = useDrafts(id, initial, memory);
  const [wrong, setWrong] = useState<DraftProblem | null>(null);
  const submit = useCallback(() => {
    const read = readDrafts(parts, drafts);
    setWrong('wrong' in read ? read.wrong : null);
    if ('values' in read) onSubmit(read.values);
  }, [parts, drafts, onSubmit]);
  return (
    <View style={{ gap: space.md }} testID={id}>
      {parts.map((part) => (
        <PartCard
          key={part.key}
          id={id}
          part={part}
          rows={drafts[part.key] ?? []}
          words={words}
          editable={editable}
          wrong={wrong?.part === part.key ? wrong : null}
          onRows={(rows) => {
            change(part.key, rows);
          }}
        />
      ))}
      {wrong ? (
        <Text color={colors.error} testID={`${id}-wrong`}>
          {copyOf('firm.corp.wrong.at', {
            part: copyOf(`firm.corp.part.${wrong.part}`),
            field: copyOf(`firm.corp.field.${wrong.part}.${wrong.field}`),
          })}
        </Text>
      ) : null}
      {editable ? (
        <View style={{ gap: space.xs }}>
          <PrimaryButton
            testID={`${id}-submit`}
            label={submitLabel}
            loading={busy}
            onPress={submit}
          />
          {memory && dirty ? (
            <Text variant="caption" color={colors.warning} testID={`${id}-unsaved`}>
              {copyOf('firm.corp.unsaved')}
            </Text>
          ) : null}
        </View>
      ) : null}
      <CorporateNoticeLine
        notice={notice}
        testID={`${id}-notice`}
        {...(onReload ? { onReload } : {})}
      />
    </View>
  );
}
