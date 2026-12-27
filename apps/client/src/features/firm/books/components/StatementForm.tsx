import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Caption, ChoiceRow, Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { StatementPanel } from '../../components/StatementPanel';
import { useFirm } from '../../hooks/FirmProvider';
import { fileRow } from '../../model/documents';
import { Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { useStableKey } from '../hooks/useStableKey';
import { accountLabel } from '../model/chart';
import type { StatementTaken } from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine } from './BookParts';

const FILES_SHOWN = 50;

/** The bank accounts a file holds statements of; one is chosen when there are several. */
const ibansOf = (statements: { iban?: string | null }[]): string[] => [
  ...new Set(statements.map((s) => s.iban ?? '').filter(Boolean)),
];

/** The state of a file that a person still has to look at before its movements go to the books. */
const NOT_CHECKED = 'received';

/** What came of a statement: new movements, those the books had already, and entries of zero that were left out. */
function Taken({ taken }: Readonly<{ taken: StatementTaken }>) {
  const copyOf = useCopy();
  return (
    <Remark tone="success" testID="books-statement-taken">
      <Text variant="label" aria-live="polite">
        {copyOf('firm.books.statement.created', { n: String(taken.created) })}
      </Text>
      {taken.known > 0 ? (
        <Text variant="caption">
          {copyOf('firm.books.statement.known', { n: String(taken.known) })}
        </Text>
      ) : null}
      {taken.withoutAmount > 0 ? (
        <Text variant="caption">
          {copyOf('firm.books.statement.withoutAmount', { n: String(taken.withoutAmount) })}
        </Text>
      ) : null}
    </Remark>
  );
}

/** One statement: what the scanner read, for a person to check, and the button that hands it to the books. */
function ChosenStatement({
  books,
  file,
  accountId,
}: Readonly<{ books: Books; file: RecordEnvelope; accountId: string }>) {
  const { api: firm } = useFirm();
  const api = useBooksApi();
  const copyOf = useCopy();
  const calls = useBookCalls();
  const keyOf = useStableKey();
  const { run } = calls;
  const [checked, setChecked] = useState(file.status.key !== NOT_CHECKED);
  const [iban, setIban] = useState('');
  const [taken, setTaken] = useState<StatementTaken | null>(null);
  const { state } = useLoad(() => firm.fileStatement(file.id), file.id);
  const ibans = state.status === 'ready' ? ibansOf(state.data.statements) : [];
  const { entityId, changed } = books;
  const take = useCallback(async () => {
    if (!checked) {
      const marked = await run(() =>
        firm.transition('files', file.id, file.version, { to: 'reviewed' }),
      );
      if (!marked) return;
      setChecked(true);
    }
    const body = { entityId, accountId, fileId: file.id, ...(iban ? { iban } : {}) };
    const done = await run(() => api.takeStatement(body, keyOf(body)));
    if (!done) return;
    setTaken(done.value);
    changed();
  }, [checked, run, firm, file, entityId, accountId, iban, api, keyOf, changed]);
  const missing = !accountId || (ibans.length > 1 && !iban) || state.status !== 'ready';
  return (
    <View style={{ gap: space.md }}>
      <Text>{copyOf('firm.books.statement.check')}</Text>
      <StatementPanel fileId={file.id} />
      {ibans.length > 1 ? (
        <>
          <Caption text={copyOf('firm.books.statement.iban')} />
          <ChoiceRow
            id="books-statement-iban"
            choices={ibans.map((value) => ({ value, label: value }))}
            value={iban}
            onChange={setIban}
          />
        </>
      ) : null}
      {taken ? (
        <Taken taken={taken} />
      ) : (
        <PrimaryButton
          testID="books-statement-take"
          label={copyOf(checked ? 'firm.books.statement.take' : 'firm.books.statement.checkTake')}
          loading={calls.busy}
          disabled={missing}
          onPress={() => {
            fire(take());
          }}
        />
      )}
      <BookNoticeLine notice={calls.notice} testID="books-statement-notice" />
    </View>
  );
}

/** Takes the movements of a bank statement of the client's files: the account, the file, a look at it, and the hand-over. */
export function StatementForm({ books, onClose }: Readonly<{ books: Books; onClose: () => void }>) {
  const { api: firm } = useFirm();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { clientId, entityId, chart } = books;
  const banks = chart.filter((a) => a.data.role === 'bank' && a.status.key === 'active');
  const [account, setAccount] = useState(banks.length === 1 ? (banks[0]?.id ?? '') : '');
  const [fileId, setFileId] = useState('');
  const { state, reload } = useLoad(
    () =>
      firm.list('files', {
        client: clientId,
        entity: entityId,
        kind: 'bank_statements',
        limit: FILES_SHOWN,
      }),
    entityId,
  );
  return (
    <Section id="books-statement" title={copyOf('firm.books.statement.title')}>
      <Caption text={copyOf('firm.books.statement.account')} />
      {banks.length === 0 ? (
        <Text testID="books-statement-no-account">{copyOf('firm.books.statement.noAccount')}</Text>
      ) : (
        <ChoiceRow
          id="books-statement-account"
          choices={banks.map((a) => ({ value: a.id, label: accountLabel(a, lang) }))}
          value={account}
          onChange={setAccount}
        />
      )}
      <Caption text={copyOf('firm.books.statement.file')} />
      <LoadGate load={state} onRetry={reload}>
        {({ items }) => {
          const file = items.find((item) => item.id === fileId);
          return (
            <>
              {items.length === 0 ? (
                <Text testID="books-statement-no-files">
                  {copyOf('firm.books.statement.noFiles')}
                </Text>
              ) : (
                <ChoiceRow
                  id="books-statement-file"
                  choices={items.map((item) => ({ value: item.id, label: fileRow(item).name }))}
                  value={fileId}
                  onChange={setFileId}
                />
              )}
              {file ? (
                <ChosenStatement key={file.id} books={books} file={file} accountId={account} />
              ) : null}
            </>
          );
        }}
      </LoadGate>
      <LinkButton
        testID="books-statement-close"
        label={copyOf('firm.books.statement.close')}
        onPress={onClose}
      />
    </Section>
  );
}
