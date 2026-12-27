import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { Field, LinkButton, Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { Section } from '../../components/FileParts';
import { ChipButton } from '../../components/FirmParts';
import { Fact, Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { accountLabel, groupedAccounts, searchAccounts } from '../model/chart';
import type { BookAccount } from '../model/types';
import type { Books } from '../model/workspace';
import { AccountForm } from './AccountForm';
import { AccountLedgerView } from './AccountLedgerView';
import { BookNoticeLine, Unconfirmed } from './BookParts';

function AccountRow({
  account,
  onOpen,
}: Readonly<{ account: BookAccount; onOpen: (id: string) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { data } = account;
  const about = [
    data.role ? copyOf(`firm.books.role.${data.role}`) : '',
    data.taxTag ? copyOf(`firm.books.tag.${data.taxTag}`) : '',
    data.verify ? copyOf('firm.books.account.unconfirmed') : '',
    account.status.key === 'closed' ? copyOf('firm.books.account.closed') : '',
  ].filter(Boolean);
  return (
    <Tap
      testID={`books-account-row-${data.code}`}
      accessibilityRole="button"
      onPress={() => {
        onOpen(account.id);
      }}
      style={{
        paddingVertical: space.sm,
        paddingLeft: data.parentCode ? space.lg : 0,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <Text variant="label" color={colors.brand}>{`${accountLabel(account, lang)} `}</Text>
      {about.length > 0 ? (
        <Text variant="caption" color={colors.textSecondary}>{`${about.join(' · ')} `}</Text>
      ) : null}
    </Tap>
  );
}

/** Confirming, closing and opening an account again; an account with a balance is not closed and the service says so. */
function AccountActions({
  books,
  account,
  onEdit,
  onUnder,
}: Readonly<{ books: Books; account: BookAccount; onEdit: () => void; onUnder: () => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const calls = useBookCalls();
  const { run } = calls;
  const { changed } = books;
  const change = useCallback(
    async (call: () => Promise<unknown>) => {
      if (await run(call)) changed();
    },
    [run, changed],
  );
  const active = account.status.key === 'active';
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {account.data.verify ? (
          <ChipButton
            testID="books-account-confirm"
            label={copyOf('firm.books.account.confirm')}
            disabled={calls.busy}
            onPress={() => {
              fire(change(() => api.edit('accounts', account, { verify: false })));
            }}
          />
        ) : null}
        <ChipButton
          testID="books-account-edit"
          label={copyOf('firm.books.account.edit')}
          disabled={calls.busy}
          onPress={onEdit}
        />
        {active ? (
          <ChipButton
            testID="books-account-under"
            label={copyOf('firm.books.account.addUnder')}
            disabled={calls.busy}
            onPress={onUnder}
          />
        ) : (
          <ChipButton
            testID="books-account-reopen"
            label={copyOf('firm.books.account.reopen')}
            disabled={calls.busy}
            onPress={() => {
              fire(change(() => api.move('accounts', account, 'active')));
            }}
          />
        )}
      </View>
      {active ? (
        <DangerAction
          compact
          testID="books-account-close"
          label={copyOf('firm.books.account.close')}
          message={copyOf('firm.books.account.close.what')}
          busy={calls.busy}
          disabled={calls.busy}
          onConfirm={() => {
            fire(change(() => api.move('accounts', account, 'closed')));
          }}
        />
      ) : null}
      <BookNoticeLine notice={calls.notice} onReload={changed} testID="books-account-notice" />
    </View>
  );
}

function AccountPage({
  books,
  account,
  onBack,
}: Readonly<{ books: Books; account: BookAccount; onBack: () => void }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [form, setForm] = useState<'none' | 'edit' | 'under'>('none');
  const { data } = account;
  const closeForm = useCallback(() => {
    setForm('none');
  }, []);
  return (
    <View style={{ gap: space.md }}>
      <LinkButton
        align="flex-start"
        testID="books-account-back"
        label={copyOf('firm.books.accounts.back')}
        onPress={onBack}
      />
      <Section id="books-account" title={accountLabel(account, lang)}>
        <StatusChip status={account.status} />
        <Fact
          label={copyOf('firm.books.account.type')}
          value={copyOf(`firm.books.type.${data.type}`)}
        />
        {data.role ? (
          <Fact
            label={copyOf('firm.books.account.role')}
            value={copyOf(`firm.books.role.${data.role}`)}
          />
        ) : null}
        {data.taxTag ? (
          <Fact
            label={copyOf('firm.books.account.tag')}
            value={copyOf(`firm.books.tag.${data.taxTag}`)}
          />
        ) : null}
        {data.verify ? (
          <Unconfirmed
            testID="books-account-unconfirmed"
            text={copyOf('firm.books.account.unconfirmed.what')}
          />
        ) : null}
        {form === 'none' && books.writable ? (
          <AccountActions
            books={books}
            account={account}
            onEdit={() => {
              setForm('edit');
            }}
            onUnder={() => {
              setForm('under');
            }}
          />
        ) : null}
        {form === 'none' ? null : (
          <AccountForm
            key={form}
            books={books}
            account={form === 'edit' ? account : null}
            parent={form === 'under' ? account : null}
            onDone={closeForm}
          />
        )}
      </Section>
      <AccountLedgerView account={account} month={books.month} stamp={books.stamp} />
    </View>
  );
}

/** The groups of the chart under the search. */
function AccountGroups({
  books,
  onAdd,
  onOpen,
}: Readonly<{ books: Books; onAdd: () => void; onOpen: (id: string) => void }>) {
  const copyOf = useCopy();
  const [typed, setTyped] = useState('');
  const { chart, truncated, writable } = books;
  const groups = useMemo(() => groupedAccounts(searchAccounts(chart, typed)), [chart, typed]);
  return (
    <>
      <Field
        testID="books-accounts-search"
        label={copyOf('firm.books.accounts.search')}
        value={typed}
        maxLength={100}
        onChangeText={setTyped}
      />
      {writable ? (
        <View style={{ flexDirection: 'row' }}>
          <ChipButton
            testID="books-account-add"
            label={copyOf('firm.books.account.new')}
            onPress={onAdd}
          />
        </View>
      ) : null}
      {truncated ? (
        <Remark tone="warning" testID="books-chart-truncated">
          <Text variant="label">{copyOf('firm.books.accounts.truncated')}</Text>
        </Remark>
      ) : null}
      {groups.length === 0 ? (
        <Text testID="books-accounts-empty">{copyOf('firm.books.empty.filtered')}</Text>
      ) : null}
      {groups.map((group) => (
        <Section
          key={group.type}
          id={`books-group-${group.type}`}
          title={copyOf(`firm.books.type.${group.type}`)}
        >
          {group.items.map((account) => (
            <AccountRow key={account.id} account={account} onOpen={onOpen} />
          ))}
        </Section>
      ))}
    </>
  );
}

/** The chart of a company by group, with a search; one account opens with its ledger. */
export function AccountsPanel({ books }: Readonly<{ books: Books }>) {
  const copyOf = useCopy();
  const [openId, setOpenId] = useState('');
  const [adding, setAdding] = useState(false);
  const { chart } = books;
  const open = chart.find((account) => account.id === openId);
  const closeForm = useCallback(() => {
    setAdding(false);
  }, []);
  const back = useCallback(() => {
    setOpenId('');
  }, []);
  return (
    <ScrollView
      tabIndex={0}
      testID="books-accounts"
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
    >
      {open ? <AccountPage key={open.id} books={books} account={open} onBack={back} /> : null}
      {adding && !open ? (
        <Section id="books-account-new" title={copyOf('firm.books.account.new')}>
          <AccountForm books={books} account={null} parent={null} onDone={closeForm} />
        </Section>
      ) : null}
      {adding || open ? null : (
        <AccountGroups
          books={books}
          onAdd={() => {
            setAdding(true);
          }}
          onOpen={setOpenId}
        />
      )}
    </ScrollView>
  );
}
