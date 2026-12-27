import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Caption, ChoiceRow } from '../../components/FileParts';
import { fire } from '../../accounting/hooks/useCalls';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { useStableKey } from '../hooks/useStableKey';
import { ROLES, TAGS, TYPES, accountLabel } from '../model/chart';
import type {
  AccountPatch,
  AccountRole,
  AccountTag,
  AccountType,
  BookAccount,
} from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine } from './BookParts';

interface AccountDraft {
  code: string;
  name: string;
  nameEn: string;
  type: AccountType;
  role: '' | AccountRole;
  taxTag: '' | AccountTag;
}

const CODE = /^[A-Za-z0-9][A-Za-z0-9./-]{0,31}$/;

/** A new account, or one under another: then it starts with the same number, type and role. */
const draftUnder = (parent: BookAccount | null): AccountDraft => ({
  code: parent ? `${parent.data.code}/` : '',
  name: '',
  nameEn: '',
  type: parent?.data.type ?? 'asset',
  role: parent?.data.role ?? '',
  taxTag: parent?.data.taxTag ?? '',
});

const draftOf = ({ data }: BookAccount): AccountDraft => ({
  code: data.code,
  name: data.name,
  nameEn: data.nameEn ?? '',
  type: data.type,
  role: data.role ?? '',
  taxTag: data.taxTag ?? '',
});

const bodyOf = (draft: AccountDraft): AccountPatch => ({
  code: draft.code.trim(),
  name: draft.name.trim(),
  nameEn: draft.nameEn.trim() || null,
  type: draft.type,
  role: draft.role || null,
  taxTag: draft.taxTag || null,
});

type FieldsProps = Readonly<{
  draft: AccountDraft;
  set: (patch: Partial<AccountDraft>) => void;
  tried: boolean;
  /** An account of another keeps the type of that one. */
  typed: boolean;
}>;

const chipsOf = (values: readonly string[], group: string, copyOf: ReturnType<typeof useCopy>) =>
  values.map((value) => ({ value, label: copyOf(`firm.books.${group}.${value}`) }));

function AccountFields({ draft, set, tried, typed }: FieldsProps) {
  const copyOf = useCopy();
  return (
    <>
      <Field
        testID="books-account-code"
        label={copyOf('firm.books.account.code')}
        hint={copyOf('firm.books.account.code.hint')}
        value={draft.code}
        maxLength={32}
        autoCapitalize="none"
        onChangeText={(code) => {
          set({ code });
        }}
        {...(tried && !CODE.test(draft.code.trim())
          ? { error: copyOf('firm.books.account.code.wrong') }
          : {})}
      />
      <Field
        testID="books-account-name"
        label={copyOf('firm.books.account.name')}
        value={draft.name}
        maxLength={200}
        onChangeText={(name) => {
          set({ name });
        }}
        {...(tried && !draft.name.trim() ? { error: copyOf('firm.books.wrong.required') } : {})}
      />
      <Field
        testID="books-account-nameEn"
        label={copyOf('firm.books.account.nameEn')}
        value={draft.nameEn}
        maxLength={200}
        onChangeText={(nameEn) => {
          set({ nameEn });
        }}
      />
      {typed ? null : (
        <>
          <Caption text={copyOf('firm.books.account.type')} />
          <ChoiceRow
            id="books-account-type"
            choices={chipsOf(TYPES, 'type', copyOf)}
            value={draft.type}
            onChange={(type) => {
              set({ type: type as AccountType });
            }}
          />
        </>
      )}
      <Caption text={copyOf('firm.books.account.role')} />
      <ChoiceRow
        id="books-account-role"
        none={copyOf('firm.books.role.none')}
        choices={chipsOf(ROLES, 'role', copyOf)}
        value={draft.role}
        onChange={(role) => {
          set({ role: role as AccountDraft['role'] });
        }}
      />
      <Caption text={copyOf('firm.books.account.tag')} />
      <ChoiceRow
        id="books-account-tag"
        none={copyOf('firm.books.tag.none')}
        choices={chipsOf(TAGS, 'tag', copyOf)}
        value={draft.taxTag}
        onChange={(taxTag) => {
          set({ taxTag: taxTag as AccountDraft['taxTag'] });
        }}
      />
    </>
  );
}

/** A new account, one under [parent], or the change of [account]. The number and kind of a used account stay as they are. */
export function AccountForm({
  books,
  account,
  parent,
  onDone,
}: Readonly<{
  books: Books;
  account: BookAccount | null;
  parent: BookAccount | null;
  onDone: () => void;
}>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const calls = useBookCalls();
  const keyOf = useStableKey();
  const { run } = calls;
  const { entityId, changed } = books;
  const [draft, setDraft] = useState(() => (account ? draftOf(account) : draftUnder(parent)));
  const [tried, setTried] = useState(false);
  const set = useCallback((patch: Partial<AccountDraft>) => {
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const save = useCallback(async () => {
    setTried(true);
    if (!CODE.test(draft.code.trim()) || !draft.name.trim()) return;
    const body = {
      ...bodyOf(draft),
      ...(parent ? { parentCode: parent.data.code } : {}),
    };
    const done = await run(() =>
      account
        ? api.edit<BookAccount>('accounts', account, body)
        : api.addAccount(entityId, body, keyOf(body)),
    );
    if (!done) return;
    changed();
    onDone();
  }, [draft, parent, account, run, api, entityId, keyOf, changed, onDone]);
  return (
    <View style={{ gap: space.md }} testID="books-account-form">
      {parent ? (
        <Text variant="label" testID="books-account-parent">
          {copyOf('firm.books.account.under', { account: accountLabel(parent, lang) })}
        </Text>
      ) : null}
      <AccountFields
        draft={draft}
        set={set}
        tried={tried}
        typed={parent !== null || Boolean(account?.data.parentCode)}
      />
      <PrimaryButton
        testID="books-account-save"
        label={copyOf('firm.books.save')}
        loading={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <BookNoticeLine notice={calls.notice} onReload={changed} testID="books-account-notice" />
      <LinkButton
        testID="books-account-cancel"
        label={copyOf('firm.books.cancel')}
        onPress={onDone}
      />
    </View>
  );
}
