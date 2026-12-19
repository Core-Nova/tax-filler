import type { RecordEnvelope, StatementImport, StatementMatch } from '@taxfiller/api-types';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish/model/money';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useLoad } from '../../../api/query/useLoad';
import { useCalls } from '../hooks/useRecordCalls';
import { invoiceRow } from '../model/billing';
import { formatDate, isoDay } from '../../../i18n/dates';
import { confirmTarget, isOpenMatch, matchNotice } from '../model/statementMatching';
import { CallNoticeLine, Caption, ChoiceRow, Section } from './FileParts';
import { ChipButton } from './FirmParts';

type InvoiceLabel = (id: string) => string;

/** One line of the statement: its date, amount, what matched and, while open, Confirm and Reject. */
function MatchRow({
  match,
  label,
  busy,
  onConfirm,
  onReject,
}: {
  match: StatementMatch;
  label: InvoiceLabel;
  busy: boolean;
  onConfirm: (id: string, invoiceId: string | undefined) => void;
  onReject: (id: string) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const target = confirmTarget(match, chosen);
  const open = isOpenMatch(match);
  return (
    <View style={{ gap: space.xs }} testID={`match-${match.id}`} accessibilityRole="listitem">
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'baseline' }}
      >
        <Text testID={`match-${match.id}-amount`} variant="answer">
          {formatMoney(match.amount.amount, match.amount.currency, lang)}
        </Text>
        <Text color={colors.textSecondary}>
          {copyOf('firm.match.line', {
            entry: String(match.entry),
            date: formatDate(match.bookedOn, lang),
          })}
        </Text>
      </View>
      <Text testID={`match-${match.id}-status`} color={colors.textSecondary}>
        {[
          copyOf(`firm.match.status.${match.status}`),
          match.basis ? copyOf(`firm.match.basis.${match.basis}`) : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {match.status === 'ambiguous' && open ? (
        <>
          <Caption text={copyOf('firm.match.candidates')} />
          <ChoiceRow
            id={`match-${match.id}-candidate`}
            choices={match.candidates.map((c) => ({ value: c, label: label(c) }))}
            value={chosen ?? ''}
            onChange={(v) => setChosen(v || undefined)}
          />
        </>
      ) : match.invoiceId ? (
        <Text testID={`match-${match.id}-invoice`}>
          {copyOf('firm.match.invoice', { invoice: label(match.invoiceId) })}
        </Text>
      ) : null}
      {open ? (
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <ChipButton
            testID={`match-confirm-${match.id}`}
            label={copyOf('firm.match.confirm')}
            disabled={busy || !target.ok}
            onPress={() => onConfirm(match.id, target.invoiceId)}
          />
          <DangerAction
            compact
            testID={`match-reject-${match.id}`}
            label={copyOf('firm.match.reject')}
            title={copyOf('firm.match.rejectTitle')}
            message={copyOf('firm.match.rejectMessage')}
            disabled={busy}
            busy={busy}
            onConfirm={() => onReject(match.id)}
          />
        </View>
      ) : null}
    </View>
  );
}

/** The invoices as short labels (number, client, total) by id; an id the list does not hold is "not in the list". */
function useInvoiceLabels(): InvoiceLabel {
  const { api } = useFirm();
  const copyOf = useCopy();
  const directory = useDirectory();
  const list = useLoad(() => api.list('invoices', { limit: 100 }), 'invoices');
  const byId = useMemo(() => {
    const today = isoDay(new Date());
    const items: RecordEnvelope[] = list.state.status === 'ready' ? list.state.data.items : [];
    return new Map(items.map((r) => [r.id, invoiceRow(r, today)]));
  }, [list.state]);
  return useCallback(
    (id) => {
      const r = byId.get(id);
      if (!r) return copyOf('firm.match.invoiceUnknown');
      const number = copyOf('firm.bill.invoiceNo', { number: r.number });
      return [number, r.clientId ? directory.clientName(r.clientId) : '', r.total]
        .filter(Boolean)
        .join(' · ');
    },
    [byId, copyOf, directory],
  );
}

function ImportChoice({
  imports,
  selected,
  onSelect,
}: {
  imports: StatementImport[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <ChoiceRow
      id="match-import"
      choices={imports.map((i) => ({
        value: i.documentId,
        label: `${copyOf('firm.match.statement', {
          date: formatDate(i.receivedAt.slice(0, 10), lang),
          count: String(i.transactionCount),
          format: i.format,
        })} · ${copyOf(i.status === 'pending' ? 'firm.match.statementPending' : 'firm.match.statementProposed')}`,
      }))}
      value={selected}
      onChange={onSelect}
    />
  );
}

/** The matches of the chosen statement; a statement with no proposals yet shows "Find matches". */
function Matches({
  item,
  label,
  onAsked,
}: {
  item: StatementImport;
  label: InvoiceLabel;
  onAsked: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const [stamp, setStamp] = useState(0);
  const list = useLoad(
    () =>
      item.status === 'pending'
        ? Promise.resolve({ items: [] })
        : api.statementMatches(item.documentId),
    `${item.documentId}|${item.status}|${stamp}`,
  );
  const calls = useCalls(() => setStamp((s) => s + 1), matchNotice);
  const find = useCallback(
    () =>
      void calls.run(async () => {
        await api.proposeStatementMatches(item.documentId);
        onAsked();
      }),
    [api, calls, item.documentId, onAsked],
  );
  const items = list.state.status === 'ready' ? list.state.data.items : [];
  return (
    <View style={{ gap: space.sm }} testID="match-list">
      {item.status === 'pending' ? (
        <ChipButton
          testID="match-find"
          label={copyOf(calls.busy ? 'firm.match.finding' : 'firm.match.find')}
          disabled={calls.busy}
          onPress={find}
        />
      ) : null}
      {item.status === 'proposed' && list.state.status === 'ready' && items.length === 0 ? (
        <Text color={colors.textSecondary} testID="match-none">
          {copyOf('firm.match.none')}
        </Text>
      ) : null}
      <View accessibilityRole="list" style={{ gap: space.md }}>
        {items.map((m) => (
          <MatchRow
            key={m.id}
            match={m}
            label={label}
            busy={calls.busy}
            onConfirm={(id, invoiceId) =>
              void calls.run(() => api.confirmStatementMatch(id, invoiceId))
            }
            onReject={(id) => void calls.run(() => api.rejectStatementMatch(id))}
          />
        ))}
      </View>
      <CallNoticeLine
        notice={calls.notice}
        onReload={() => setStamp((s) => s + 1)}
        testID="match-notice"
      />
    </View>
  );
}

/**
 * Billing, Bank matches (AF41d, flag `billing.statement_matching`): the firm's own imported statements, and per
 * statement its credit lines with the proposed invoice (or the candidates of an unclear one), Confirm (records the
 * payment) and Reject (red, asked first). Only amounts, dates and invoices are shown, never a reference or a name of
 * the line. Billing decides every permission; a refusal is a line of text.
 */
export function StatementMatchesView() {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const on = useFlag('billing.statement_matching');
  const [stamp, setStamp] = useState(0);
  const imports = useLoad(() => api.statementImports(), String(stamp));
  const label = useInvoiceLabels();
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const items = imports.state.status === 'ready' ? imports.state.data.items : [];
  const current = items.find((i) => i.documentId === (picked ?? items[0]?.documentId));
  if (!on) {
    return <Text color={colors.textSecondary}>{copyOf('firm.match.off')}</Text>;
  }
  return (
    <Section
      id="bank-matches"
      title={copyOf('firm.match.title')}
      note={copyOf('firm.match.note')}
      failed={imports.state.status === 'error'}
      onRetry={imports.reload}
    >
      {imports.state.status === 'ready' && items.length === 0 ? (
        <Text color={colors.textSecondary} testID="match-no-statements">
          {copyOf('firm.match.noStatements')}
        </Text>
      ) : null}
      {items.length > 0 ? (
        <>
          <Caption text={copyOf('firm.match.statements')} />
          <ImportChoice imports={items} selected={current?.documentId ?? ''} onSelect={setPicked} />
        </>
      ) : null}
      {current ? (
        <Matches
          key={current.documentId}
          item={current}
          label={label}
          onAsked={() => setStamp((s) => s + 1)}
        />
      ) : null}
    </Section>
  );
}
