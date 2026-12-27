import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { Fact } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { accountLabel, accountOf } from '../model/chart';
import type { BookAccount, PostingRule } from '../model/types';
import type { Books } from '../model/workspace';
import { AccountField, BookNoticeLine, Unconfirmed } from './BookParts';

/** A line whose account the rule names; the others take theirs from the record, such as the bank account. */
const changeable = (rule: PostingRule) => rule.lines.filter((line) => line.account !== null);

/** Only what differs from the usual numbers is kept as the company's own. */
function ownAccounts(rule: PostingRule, typed: Record<string, string>): Record<string, string> {
  const own = changeable(rule)
    .map((line) => [line.key, (typed[line.key] ?? '').trim(), line.account] as const)
    .filter(([, code, usual]) => code !== '' && code !== usual);
  return Object.fromEntries(own.map(([key, code]) => [key, code]));
}

/** What a line posts: which sums go to this account. A sum of the payroll or the bank is named in the same way. */
function useLineName(rule: PostingRule): (key: string) => string {
  const copyOf = useCopy();
  return (key) => {
    const line = rule.lines.find((l) => l.key === key);
    const side = copyOf(`firm.books.line.${line?.side ?? 'debit'}`);
    const name = copyOf(`firm.books.rule.line.${key}`);
    return `${name} (${side})`;
  };
}

function RuleForm({
  books,
  rule,
  onSaved,
  onClose,
}: Readonly<{ books: Books; rule: PostingRule; onSaved: () => void; onClose: () => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const calls = useBookCalls();
  const { run } = calls;
  const nameLine = useLineName(rule);
  const { entityId, chart } = books;
  const [typed, setTyped] = useState<Record<string, string>>(() => ({ ...rule.accounts }));
  const [tried, setTried] = useState(false);
  const wrong = changeable(rule).filter(
    (line) => (typed[line.key] ?? '').trim() !== '' && !accountOf(chart, typed[line.key] ?? ''),
  );
  const save = useCallback(async () => {
    setTried(true);
    if (wrong.length > 0) return;
    const change = {
      version: rule.version,
      enabled: rule.enabled,
      accounts: ownAccounts(rule, typed),
    };
    if (await run(() => api.saveRule(entityId, rule.key, change))) onSaved();
  }, [wrong.length, rule, typed, run, api, entityId, onSaved]);
  return (
    <View style={{ gap: space.md }} testID={`books-rule-form-${rule.key}`}>
      {changeable(rule).map((line) => (
        <AccountField
          key={line.key}
          id={`books-rule-${rule.key}-${line.key}`}
          label={copyOf('firm.books.rule.usual', {
            name: nameLine(line.key),
            code: line.account ?? '',
          })}
          chart={chart}
          value={typed[line.key] ?? ''}
          error={
            tried && wrong.includes(line) ? copyOf('firm.books.line.wrong.account') : undefined
          }
          onChange={(code) => {
            setTyped((now) => ({ ...now, [line.key]: code }));
          }}
        />
      ))}
      <PrimaryButton
        testID="books-rule-save"
        label={copyOf('firm.books.save')}
        loading={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <BookNoticeLine notice={calls.notice} onReload={onSaved} testID="books-rule-notice" />
      <LinkButton
        testID="books-rule-cancel"
        label={copyOf('firm.books.cancel')}
        onPress={onClose}
      />
    </View>
  );
}

/** The accounts the rule posts to for this company; one that is not in the chart is said to be missing. */
function RuleAccounts({ rule, chart }: Readonly<{ rule: PostingRule; chart: BookAccount[] }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const nameLine = useLineName(rule);
  const lines = changeable(rule);
  const facts = lines.map((line) => {
    const code = rule.accounts[line.key] ?? line.account ?? '';
    const account = accountOf(chart, code);
    return (
      <Fact
        key={line.key}
        label={nameLine(line.key)}
        value={account ? accountLabel(account, lang) : copyOf('firm.books.rule.missing', { code })}
      />
    );
  });
  return (
    <>
      {facts}
      {lines.length === 0 ? (
        <Text variant="caption">{copyOf('firm.books.rule.fromRecord')}</Text>
      ) : null}
    </>
  );
}

function RuleCard({
  books,
  rule,
  onSaved,
}: Readonly<{ books: Books; rule: PostingRule; onSaved: () => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const calls = useBookCalls();
  const { run } = calls;
  const [editing, setEditing] = useState(false);
  const { entityId, writable } = books;
  const toggle = useCallback(async () => {
    const change = {
      version: rule.version,
      enabled: !rule.enabled,
      accounts: ownAccounts(rule, rule.accounts),
    };
    if (await run(() => api.saveRule(entityId, rule.key, change))) onSaved();
  }, [rule, run, api, entityId, onSaved]);
  const close = useCallback(() => {
    setEditing(false);
  }, []);
  return (
    <Section id={`books-rule-${rule.key}`} title={rule.name[lang]} note={rule.description[lang]}>
      {rule.verify ? (
        <Unconfirmed
          testID={`books-rule-unconfirmed-${rule.key}`}
          text={copyOf('firm.books.rule.unconfirmed')}
        />
      ) : null}
      {editing ? (
        <RuleForm books={books} rule={rule} onSaved={onSaved} onClose={close} />
      ) : (
        <>
          <RuleAccounts rule={rule} chart={books.chart} />
          <Text variant="label" testID={`books-rule-state-${rule.key}`}>
            {copyOf(rule.enabled ? 'firm.books.rule.on' : 'firm.books.rule.off')}
          </Text>
          {writable ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {changeable(rule).length > 0 ? (
                <ChipButton
                  testID={`books-rule-edit-${rule.key}`}
                  label={copyOf('firm.books.rule.edit')}
                  accessibilityLabel={copyOf('firm.books.rule.edit.of', { name: rule.name[lang] })}
                  disabled={calls.busy}
                  onPress={() => {
                    setEditing(true);
                  }}
                />
              ) : null}
              <ChipButton
                testID={`books-rule-toggle-${rule.key}`}
                label={copyOf(rule.enabled ? 'firm.books.rule.turnOff' : 'firm.books.rule.turnOn')}
                accessibilityLabel={copyOf(
                  rule.enabled ? 'firm.books.rule.turnOff.of' : 'firm.books.rule.turnOn.of',
                  { name: rule.name[lang] },
                )}
                disabled={calls.busy}
                onPress={() => {
                  fire(toggle());
                }}
              />
            </View>
          ) : null}
          <BookNoticeLine notice={calls.notice} onReload={onSaved} testID="books-rule-notice" />
        </>
      )}
    </Section>
  );
}

/** How entries are proposed for this company: the usual accounts, its own in their place, or a rule switched off. */
export function RulesPanel({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(
    () => api.rules(books.entityId),
    `${lang}:${books.entityId}:${String(books.stamp)}`,
  );
  return (
    <ScrollView
      tabIndex={0}
      testID="books-rules"
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
    >
      <Text>{copyOf('firm.books.rules.what')}</Text>
      <LoadGate load={state} onRetry={reload}>
        {({ items }) =>
          items.map((rule) => (
            <RuleCard
              key={`${rule.key}:${String(rule.version)}`}
              books={books}
              rule={rule}
              onSaved={reload}
            />
          ))
        }
      </LoadGate>
    </ScrollView>
  );
}
