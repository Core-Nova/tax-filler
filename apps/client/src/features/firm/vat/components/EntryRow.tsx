import { type ComponentRef, type RefObject, useCallback, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { useAnnounce } from '../../../../components/announcer';
import { SecondaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { radius, size, space, stroke, type as fonts } from '../../../../theme/tokens';
import { ChipButton } from '../../components/FirmParts';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire, useVatCalls } from '../hooks/useVatCalls';
import {
  amountsWith,
  type DraftProblems,
  type EntryDraft,
  documentTypesOf,
  draftBody,
  draftProblems,
  emptyDraft,
  nextDraft,
} from '../model/entryDraft';
import type { VatNotice } from '../model/notices';
import type { Ledger, VatColumn, VatLayout } from '../model/types';
import { Cell, TEXT_COLUMNS, WIDTH } from './LedgerTable';
import { VatNoticeLine } from './VatParts';

type InputRef = ComponentRef<typeof TextInput>;

/** One field of the row for typing; Enter saves the row from any of them. */
function RowInput({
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
      submitBehavior="submit"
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

/** What is wrong with the typed row, a line for each field with its name. */
function ProblemLines({
  problems,
  columns,
}: Readonly<{ problems: DraftProblems; columns: VatColumn[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const all = Object.entries(problems);
  if (all.length === 0) return null;
  return (
    <View accessibilityRole="alert" testID="vat-entry-problems">
      {all.map(([field, problem]) => {
        const column = columns.find((c) => `amount:${c.column}` === field);
        const name = column
          ? copyOf('firm.vat.column', { n: column.column })
          : copyOf(`firm.vat.field.${field}`);
        return (
          <Text key={field} variant="caption" color={colors.error}>
            {[name, copyOf(`firm.vat.wrong.${problem}`)].join(': ')}
          </Text>
        );
      })}
    </View>
  );
}

/** After a refusal for a twin: the person has looked and wants the row all the same. */
export function TwinButton({
  notice,
  busy,
  onPress,
}: Readonly<{ notice: VatNotice | null; busy: boolean; onPress: () => void }>) {
  const copyOf = useCopy();
  if (notice?.key !== 'firm.vat.problem.duplicate_entry') return null;
  return (
    <ChipButton
      testID="vat-entry-twin"
      label={copyOf('firm.vat.entry.saveTwin')}
      disabled={busy}
      onPress={onPress}
    />
  );
}

interface EntryRowProps {
  periodId: string;
  ledger: Ledger;
  layout: VatLayout;
  columns: VatColumn[];
  onSaved: () => void;
}

/** The row being typed: saved on Enter, then empty again with the type and the date kept and the number in focus. */
function useTypedRow({ periodId, ledger, layout, onSaved }: EntryRowProps) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const announce = useAnnounce();
  const calls = useVatCalls();
  const [draft, setDraft] = useState<EntryDraft>(emptyDraft);
  const [problems, setProblems] = useState<DraftProblems>({});
  const number = useRef<InputRef>(null);
  const key = useRef(newIdempotencyKey());
  const { run } = calls;
  const set = useCallback((patch: Partial<EntryDraft>) => {
    key.current = newIdempotencyKey();
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const save = useCallback(
    async (acceptDuplicate: boolean) => {
      const found = draftProblems(draft, layout, ledger);
      setProblems(found);
      if (Object.keys(found).length > 0) return;
      const body = { ...draftBody(draft), periodId, ledger, acceptDuplicate };
      const done = await run(() => api.createEntry(body, key.current));
      if (!done) return;
      key.current = newIdempotencyKey();
      setDraft(nextDraft(draft));
      announce(copyOf('firm.vat.entry.saved', { number: done.value.data.documentNumber }));
      number.current?.focus();
      onSaved();
    },
    [draft, layout, ledger, periodId, run, api, announce, copyOf, onSaved],
  );
  return { draft, set, problems, save, number, calls };
}

/**
 * Typing rows from the keyboard, in the table itself and in the order of the ledger: Tab goes to the next column, Enter
 * saves the row from anywhere and starts the next. A changed row gets a new key, so an answer that was lost does not
 * store it twice and a corrected row is a new one.
 */
export function EntryRow(props: Readonly<EntryRowProps>) {
  const { layout, ledger, columns } = props;
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const row = useTypedRow(props);
  const { draft, set, problems, calls } = row;
  const enter = useCallback(() => {
    fire(row.save(false));
  }, [row]);
  const type = documentTypesOf(layout, ledger).find((t) => t.code === draft.documentType.trim());
  return (
    <View
      testID="vat-entry-row"
      style={{
        backgroundColor: colors.surfaceMuted,
        borderBottomWidth: stroke.regular,
        borderColor: colors.border,
        paddingVertical: space.xs,
      }}
    >
      <View role="row" style={{ flexDirection: 'row' }}>
        <Cell width={WIDTH.check} />
        {TEXT_COLUMNS.map((name) => (
          <Cell key={name} width={WIDTH[name]}>
            <RowInput
              testID={`vat-new-${name}`}
              label={copyOf(`firm.vat.field.${name}`)}
              value={draft[name]}
              wrong={name in problems}
              {...(name === 'documentNumber' ? { inputRef: row.number } : {})}
              onChange={(value) => {
                set({ [name]: value });
              }}
              onEnter={enter}
            />
          </Cell>
        ))}
        {columns.map((c) => (
          <Cell key={c.column} width={WIDTH.amount} right>
            <RowInput
              right
              testID={`vat-new-amount-${c.column}`}
              label={`${copyOf('firm.vat.column', { n: c.column })}, ${c.name[lang]}`}
              value={draft.amounts[c.column] ?? ''}
              wrong={`amount:${c.column}` in problems}
              onChange={(value) => {
                set({
                  amounts: amountsWith(layout[ledger], draft.amounts, [c.column, value], lang),
                });
              }}
              onEnter={enter}
            />
          </Cell>
        ))}
        <Cell width={WIDTH.status}>
          <SecondaryButton
            testID="vat-new-save"
            label={copyOf('firm.vat.entry.add')}
            disabled={calls.busy}
            onPress={enter}
          />
        </Cell>
      </View>
      <View style={{ paddingHorizontal: space.sm, gap: space.xs }}>
        <Text variant="caption" color={colors.textSecondary}>
          {type ? `${type.code} – ${type.name[lang]}` : copyOf('firm.vat.entry.keys')}
        </Text>
        <ProblemLines problems={problems} columns={columns} />
        <VatNoticeLine notice={calls.notice} testID="vat-entry-notice" />
        <TwinButton
          notice={calls.notice}
          busy={calls.busy}
          onPress={() => {
            fire(row.save(true));
          }}
        />
      </View>
    </View>
  );
}
