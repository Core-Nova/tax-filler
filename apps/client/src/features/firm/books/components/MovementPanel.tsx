import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { Field, PrimaryButton, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { StatusChip } from '../../../records/components/PanelParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useDirectory } from '../../hooks/useDirectory';
import { Fact, Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { isZero, plainAmount } from '../../accounting/model/amounts';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { useStableKey } from '../hooks/useStableKey';
import { typedAmount } from '../model/entryDraft';
import { type MatchProblem, chosenItems, suggestionKey } from '../model/matching';
import type {
  BankMatch,
  BankMovement,
  MovementView,
  ProposalResult,
  Suggestion,
} from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine, CheckRow, NoteLines } from './BookParts';

type Run = ReturnType<typeof useBookCalls>['run'];
type Parts = Readonly<{
  books: Books;
  view: MovementView;
  busy: boolean;
  run: Run;
  onDone: () => void;
}>;

/** An amount in the currency of the books. A movement in another currency does not say which one that is, so none is named. */
const bookMoney = (amount: string, { data }: BankMovement, lang: 'bg' | 'en'): string =>
  data.bookAmount === null ? formatMoney(amount, data.currency, lang) : plainAmount(amount, lang);

function MovementFacts({ view }: Readonly<{ view: MovementView }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { data, status } = view.movement;
  return (
    <View style={{ gap: space.xs }}>
      <StatusChip status={status} />
      <Fact
        label={copyOf(data.amount.startsWith('-') ? 'firm.books.bank.out' : 'firm.books.bank.in')}
        value={formatMoney(data.amount.replace('-', ''), data.currency, lang)}
      />
      <Fact label={copyOf('firm.books.entry.date')} value={formatDate(data.bookingDate, lang)} />
      {data.counterpartyName ? (
        <Fact label={copyOf('firm.books.bank.partner')} value={data.counterpartyName} />
      ) : null}
      {data.counterpartyIban ? (
        <Fact label={copyOf('firm.books.bank.iban')} value={data.counterpartyIban} />
      ) : null}
      {data.reference ? (
        <Fact label={copyOf('firm.books.bank.reference')} value={data.reference} />
      ) : null}
      <Fact
        testID="books-movement-left"
        label={copyOf('firm.books.bank.left')}
        value={bookMoney(view.left, view.movement, lang)}
      />
      {view.seenBefore ? (
        <Remark tone="warning" testID="books-movement-seen">
          <Text variant="label">{copyOf('firm.books.bank.seen')}</Text>
        </Remark>
      ) : null}
    </View>
  );
}

/** What was settled with the movement already, and taking one of these back. */
function Matches({ books, view, busy, run, onDone }: Parts) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const { movement } = view;
  const undo = useCallback(
    async (match: BankMatch) => {
      if (await run(() => api.undo(movement, match.id))) onDone();
    },
    [run, api, movement, onDone],
  );
  if (view.matches.length === 0) return null;
  return (
    <View style={{ gap: space.md }} testID="books-matches">
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.books.bank.matches')}
      </Text>
      {view.matches.map((match) => (
        <View key={match.id} style={{ gap: space.xs }} testID={`books-match-${match.id}`}>
          <Text>{bookMoney(match.amount, view.movement, lang)}</Text>
          <Text variant="caption">
            {copyOf('firm.books.bank.matchedBy', {
              name: memberName(match.matchedBy),
              date: formatDate(match.matchedAt, lang),
            })}
          </Text>
          <NoteLines notes={match.reasons} testID={`books-match-reasons-${match.id}`} />
          {books.writable ? (
            <DangerAction
              compact
              testID={`books-match-undo-${match.id}`}
              label={copyOf('firm.books.bank.undo')}
              message={copyOf('firm.books.bank.undo.what')}
              busy={busy}
              disabled={busy}
              onConfirm={() => {
                fire(undo(match));
              }}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function SuggestionRow({
  suggestion,
  amount,
  movement,
  onAmount,
}: Readonly<{
  suggestion: Suggestion;
  /** What a person typed for it, or undefined while it is not ticked. */
  amount: string | undefined;
  movement: BankMovement;
  onAmount: (amount: string | undefined) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { item, score, reasons } = suggestion;
  const key = suggestionKey(suggestion);
  const document = item.documentNumber ?? copyOf('firm.books.bank.noDocument');
  const partner = item.partnerName ?? item.partnerId ?? '';
  return (
    <View
      testID={`books-suggestion-${key}`}
      style={{
        gap: space.xs,
        paddingVertical: space.sm,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <CheckRow
        testID={`books-suggestion-tick-${key}`}
        checked={amount !== undefined}
        label={[document, partner, formatDate(item.date, lang)].filter(Boolean).join(', ')}
        onPress={() => {
          onAmount(amount === undefined ? typedAmount(suggestion.amount, lang) : undefined);
        }}
      />
      <Text variant="caption">
        {copyOf('firm.books.bank.open', {
          amount: bookMoney(item.remaining.replace('-', ''), movement, lang),
          account: item.accountCode,
        })}
      </Text>
      <Text variant="label" testID={`books-suggestion-score-${key}`}>
        {copyOf('firm.books.bank.score', { n: String(score) })}
      </Text>
      <NoteLines notes={reasons} testID={`books-suggestion-reasons-${key}`} />
      {amount === undefined ? null : (
        <Field
          testID={`books-suggestion-amount-${key}`}
          label={copyOf('firm.books.bank.amount', { document })}
          hint={copyOf('firm.books.bank.amount.hint')}
          value={amount}
          inputMode="decimal"
          onChangeText={onAmount}
        />
      )}
    </View>
  );
}

/** The documents that may belong to the movement, the best first. Nothing is ticked before a person does it. */
function Suggestions({ books, view, busy, run, onDone }: Parts) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const keyOf = useStableKey();
  const { movement, left } = view;
  const { state, reload } = useLoad(
    () => api.suggestions(movement.id),
    `${lang}:${movement.id}:${String(movement.version)}`,
  );
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<MatchProblem | null>(null);
  const setAmount = useCallback((key: string, amount: string | undefined) => {
    setProblem(null);
    setTyped(({ [key]: _before, ...rest }) =>
      amount === undefined ? rest : { ...rest, [key]: amount },
    );
  }, []);
  const accept = useCallback(
    async (suggestions: Suggestion[]) => {
      const chosen = chosenItems(suggestions, typed, left);
      setProblem(chosen.problem);
      if (chosen.problem) return;
      const key = keyOf({ id: movement.id, version: movement.version, items: chosen.items });
      if (await run(() => api.accept(movement, chosen.items, key))) onDone();
    },
    [typed, left, keyOf, movement, run, api, onDone],
  );
  return (
    <LoadGate load={state} onRetry={reload}>
      {({ items }) => (
        <View style={{ gap: space.sm }} testID="books-suggestions">
          <Text variant="label" accessibilityRole="header" aria-level={3}>
            {copyOf('firm.books.bank.suggestions')}
          </Text>
          <Text variant="caption">
            {copyOf(
              items.length === 0 ? 'firm.books.bank.noSuggestions' : 'firm.books.bank.choose',
            )}
          </Text>
          {items.map((suggestion) => (
            <SuggestionRow
              key={suggestionKey(suggestion)}
              suggestion={suggestion}
              movement={movement}
              amount={typed[suggestionKey(suggestion)]}
              onAmount={(amount) => {
                setAmount(suggestionKey(suggestion), amount);
              }}
            />
          ))}
          {problem ? (
            <Text color={colors.error} accessibilityRole="alert" testID="books-match-problem">
              {copyOf(`firm.books.bank.wrong.${problem}`)}
            </Text>
          ) : null}
          {items.length > 0 && books.writable ? (
            <PrimaryButton
              testID="books-match-accept"
              label={copyOf('firm.books.bank.accept')}
              loading={busy}
              onPress={() => {
                fire(accept(items));
              }}
            />
          ) : null}
        </View>
      )}
    </LoadGate>
  );
}

const RULES = { in: ['bank_in'], out: ['bank_out', 'bank_fee'] } as const;

/** What to do with money no document was found for: a draft by a rule, or leaving the movement out of the books. */
function WithoutDocument({ books, view, busy, run, onDone }: Parts) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const keyOf = useStableKey();
  const { movement } = view;
  const [skipped, setSkipped] = useState<ProposalResult['skipped']>([]);
  const rules = RULES[movement.data.amount.startsWith('-') ? 'out' : 'in'];
  const { entityId } = books;
  const propose = useCallback(
    async (rule: string) => {
      const request = { source: 'bank' as const, refs: [movement.id], rule };
      const key = keyOf({ request, version: movement.version });
      const done = await run(() => api.propose(entityId, request, key));
      if (!done) return;
      setSkipped(done.value.skipped);
      if (done.value.entries.length > 0) onDone();
    },
    [movement, keyOf, run, api, entityId, onDone],
  );
  return (
    <View style={{ gap: space.sm }} testID="books-without-document">
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.books.bank.without')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {rules.map((rule) => (
          <ChipButton
            key={rule}
            testID={`books-movement-${rule}`}
            label={copyOf(`firm.books.bank.rule.${rule}`)}
            disabled={busy}
            onPress={() => {
              fire(propose(rule));
            }}
          />
        ))}
      </View>
      {skipped.map(({ ref, reason }) => (
        <Text key={ref} testID="books-movement-skipped">
          {reason.text[lang]}
        </Text>
      ))}
    </View>
  );
}

function StateMoves({ view, busy, run, onDone }: Parts) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { movement } = view;
  const move = useCallback(
    async (to: 'ignored' | 'open') => {
      if (await run(() => api.move('bank-movements', movement, to))) onDone();
    },
    [run, api, movement, onDone],
  );
  if (movement.status.key === 'ignored') {
    return (
      <ChipButton
        testID="books-movement-reopen"
        label={copyOf('firm.books.bank.reopen')}
        disabled={busy}
        onPress={() => {
          fire(move('open'));
        }}
      />
    );
  }
  if (movement.status.key !== 'open') return null;
  return (
    <DangerAction
      compact
      testID="books-movement-ignore"
      label={copyOf('firm.books.bank.ignore')}
      message={copyOf('firm.books.bank.ignore.what')}
      busy={busy}
      disabled={busy}
      onConfirm={() => {
        fire(move('ignored'));
      }}
    />
  );
}

/** One movement: what is known of it, what it settled, what it may settle, and what to do without a document. */
export function MovementPanel({ books, id }: Readonly<{ books: Books; id: string }>) {
  const api = useBooksApi();
  const { lang } = useI18n();
  const calls = useBookCalls();
  const { state, reload } = useLoad(() => api.movement(id), `${lang}:${id}:${String(books.stamp)}`);
  return (
    <LoadGate load={state} onRetry={reload}>
      {(view) => {
        const parts = { books, view, busy: calls.busy, run: calls.run, onDone: books.changed };
        const waiting = !isZero(view.left) && view.movement.status.key !== 'ignored';
        return (
          <View style={{ gap: space.lg }} testID={`books-movement-${id}`}>
            <MovementFacts view={view} />
            <Matches {...parts} />
            {waiting ? <Suggestions {...parts} /> : null}
            {waiting && books.writable ? <WithoutDocument {...parts} /> : null}
            {books.writable ? <StateMoves {...parts} /> : null}
            <BookNoticeLine
              notice={calls.notice}
              onReload={books.changed}
              testID="books-movement-notice"
            />
          </View>
        );
      }}
    </LoadGate>
  );
}
