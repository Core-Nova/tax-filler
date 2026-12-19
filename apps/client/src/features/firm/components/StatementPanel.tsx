import type { BankStatement, BankTransaction } from '@taxfiller/api-types';
import { useCallback } from 'react';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useCalls } from '../hooks/useRecordCalls';
import { useLoad } from '../../../api/query/useLoad';
import { formatDate } from '../../../i18n/dates';
import { bridgeNotice } from '../model/bridges';
import { CallNoticeLine, Caption } from './FileParts';
import { ChipButton } from './FirmParts';

function Line({
  line,
  statementCurrency,
  id,
}: {
  line: BankTransaction;
  statementCurrency: string;
  id: string;
}) {
  const { lang } = useI18n();
  const colors = useColors();
  return (
    <View
      accessibilityRole="listitem"
      testID={id}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'baseline' }}
    >
      <Text>{formatDate(line.bookingDate, lang)}</Text>
      <Text>{line.counterpartyName ?? ''}</Text>
      <Text color={colors.textSecondary}>{line.reference ?? ''}</Text>
      <Text testID={`${id}-amount`} variant="answer">
        {formatMoney(line.amount, line.currency || statementCurrency, lang)}
      </Text>
    </View>
  );
}

function OneStatement({
  statement,
  index,
  total,
}: {
  statement: BankStatement;
  index: number;
  total: number;
}) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }} testID={`statement-${index}`}>
      {total > 1 ? (
        <Caption
          text={copyOf('firm.bridge.statement.number', {
            n: String(index + 1),
            total: String(total),
          })}
        />
      ) : null}
      <Text>
        {copyOf('firm.bridge.statement.account', {
          iban: statement.iban,
          currency: statement.currency,
        })}
      </Text>
      <Text testID={`statement-${index}-period`}>
        {copyOf('firm.bridge.statement.period', {
          from: formatDate(statement.periodFrom, lang),
          to: formatDate(statement.periodTo, lang),
        })}
      </Text>
      <Text testID={`statement-${index}-opening`}>
        {copyOf('firm.bridge.statement.opening', {
          amount: formatMoney(statement.openingBalance, statement.currency, lang),
        })}
      </Text>
      <Text testID={`statement-${index}-closing`}>
        {copyOf('firm.bridge.statement.closing', {
          amount: formatMoney(statement.closingBalance, statement.currency, lang),
        })}
      </Text>
      <Caption text={copyOf('firm.bridge.statement.lines')} />
      {statement.transactions.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.bridge.statement.noLines')}</Text>
      ) : (
        <View accessibilityRole="list" style={{ gap: space.xs }}>
          <Text variant="caption" color={colors.textSecondary}>
            {[
              copyOf('firm.bridge.statement.date'),
              copyOf('firm.bridge.statement.counterparty'),
              copyOf('firm.bridge.statement.reference'),
              copyOf('firm.bridge.statement.amount'),
            ].join(' · ')}
          </Text>
          {statement.transactions.map((line, i) => (
            <Line
              key={i}
              id={`statement-${index}-line-${i}`}
              line={line}
              statementCurrency={statement.currency}
            />
          ))}
        </View>
      )}
    </View>
  );
}

/** Saves the CSV the service builds; the member's permission and the flags are the service's to decide. */
function ExportButtons({ fileId }: { fileId: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const platform = usePlatform();
  const { api } = useFirm();
  const calls = useCalls(
    () => undefined,
    (p) => bridgeNotice(p),
  );
  const save = useCallback(
    (delimiter: 'comma' | 'semicolon') =>
      void calls.run(async () => {
        const { blob, fileName } = await api.exportStatement(fileId, delimiter);
        await platform.files.saveBlob?.(fileName, blob);
      }),
    [calls, api, fileId, platform],
  );
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <ChipButton
          testID={`statement-export-${fileId}`}
          label={copyOf('firm.bridge.export')}
          disabled={calls.busy || !platform.files.saveBlob}
          onPress={() => save('comma')}
        />
        <ChipButton
          testID={`statement-export-semicolon-${fileId}`}
          label={copyOf('firm.bridge.exportSemicolon')}
          disabled={calls.busy || !platform.files.saveBlob}
          onPress={() => save('semicolon')}
        />
      </View>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.bridge.exportNote')}
      </Text>
      <CallNoticeLine notice={calls.notice} testID="statement-export-notice" />
    </View>
  );
}

/**
 * The bank statement of a firm file (AF41, flag `firm.bank_import`): per statement the account, period, opening and
 * closing balance and the transactions, amounts through the money helper; the CSV export shows with flag
 * `firm.bookkeeping_bridges`. Read when opened; a 404 (flag off for the firm, no statement in the file) is a note.
 */
export function StatementPanel({ fileId }: { fileId: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const bridges = useFlag('firm.bookkeeping_bridges');
  const list = useLoad(() => api.fileStatement(fileId), fileId);
  return (
    <View style={{ gap: space.md }} testID={`statement-panel-${fileId}`}>
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.bridge.statement.title')}
      </Text>
      {list.state.status === 'error' ? (
        <Text color={colors.textSecondary} testID={`statement-none-${fileId}`}>
          {copyOf(list.state.code === 'not_found' ? 'firm.bridge.statement.none' : 'firm.partial')}
        </Text>
      ) : null}
      {list.state.status === 'ready'
        ? list.state.data.statements.map((s, i, all) => (
            <OneStatement key={i} statement={s} index={i} total={all.length} />
          ))
        : null}
      {list.state.status === 'ready' && bridges ? <ExportButtons fileId={fileId} /> : null}
    </View>
  );
}
