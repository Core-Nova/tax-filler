import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Field, Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { radius, size, space, stroke } from '../../../../theme/tokens';
import { useFlag } from '../../../flags/useFlag';
import { NoticeLine } from '../../accounting/components/Parts';
import { type Closed, PageGate } from '../../accounting/components/WorkspaceGate';
import type { CallNotice } from '../../accounting/model/notices';
import { ChipButton } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';
import { accountLabel, accountOf, nameOf, suggestedAccounts } from '../model/chart';
import type { BookAccount, Note } from '../model/types';

/** Why the books are closed to this member: the firm does not keep them here yet, or the member may not read them. */
function useClosed(): Closed {
  const { me } = useFirm();
  const accounting = useFlag('firm.accounting');
  const books = useFlag('firm.bookkeeping');
  if (!accounting || !books) return 'off';
  return can(me, 'accounting.read') ? null : 'forbidden';
}

/** A page of the books, or the sentence that says why it is closed. The services decide on every call as well. */
export function BooksGate({ children }: Readonly<{ children: ReactNode }>) {
  const closed = useClosed();
  return (
    <PageGate scope="books" closed={closed}>
      {children}
    </PageGate>
  );
}

/** Why the last call was refused, with the checklist points behind it and "Reload" when somebody else changed the record. */
export function BookNoticeLine({
  notice,
  onReload,
  testID,
}: Readonly<{ notice: CallNotice | null; onReload?: () => void; testID: string }>) {
  const copyOf = useCopy();
  return (
    <NoticeLine
      notice={notice}
      wordOf={(code) => copyOf(`firm.books.point.${code}`)}
      onReload={onReload}
      testID={testID}
    />
  );
}

/** Reasons, unconfirmed points and what nobody checked, in the service's own words. */
export function NoteLines({ notes, testID }: Readonly<{ notes: Note[]; testID: string }>) {
  const { lang } = useI18n();
  if (notes.length === 0) return null;
  return (
    <View style={{ gap: space.xs }} accessibilityRole="list" testID={testID}>
      {notes.map((note) => (
        <View key={note.key} accessibilityRole="listitem">
          <Text variant="caption">{`• ${note.text[lang]}`}</Text>
        </View>
      ))}
    </View>
  );
}

/** Says in words that nobody confirmed this for the company; the frame is not the only sign. */
export function Unconfirmed({ text, testID }: Readonly<{ text: string; testID?: string }>) {
  const colors = useColors();
  return (
    <View
      testID={testID}
      style={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
        borderRadius: radius.input,
        borderWidth: stroke.hairline,
        borderColor: colors.warning,
      }}
    >
      <Text variant="caption">{text}</Text>
    </View>
  );
}

/** A check box with its text beside it; the state is in the box, in `aria-checked` and in the accessibility state. */
export function CheckRow({
  checked,
  label,
  spoken,
  onPress,
  disabled,
  testID,
}: Readonly<{
  checked: boolean;
  /** Empty when the row it stands in says what it is; then `spoken` names it. */
  label: string;
  spoken?: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}>) {
  const colors = useColors();
  return (
    <Tap
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ checked, disabled: Boolean(disabled) }}
      aria-checked={checked}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        minHeight: size.touchTarget,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <Text color={colors.brand}>{checked ? '☑' : '☐'}</Text>
      {label ? (
        <Text variant="label" style={{ flexShrink: 1 }}>
          {label}
        </Text>
      ) : null}
    </Tap>
  );
}

/** The accounts a typed number or word may mean, as chips; pressing one fills the field. */
export function AccountOffers({
  id,
  chart,
  typed,
  onChoose,
}: Readonly<{
  id: string;
  chart: BookAccount[];
  typed: string;
  onChoose: (code: string) => void;
}>) {
  const { lang } = useI18n();
  const offers = suggestedAccounts(chart, typed);
  if (offers.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} testID={`${id}-offers`}>
      {offers.map((account) => (
        <ChipButton
          key={account.id}
          testID={`${id}-offer-${account.data.code}`}
          label={accountLabel(account, lang)}
          onPress={() => {
            onChoose(account.data.code);
          }}
        />
      ))}
    </View>
  );
}

/** An account by its number, with its name under the field, or found by a part of the name. */
export function AccountField({
  id,
  label,
  chart,
  value,
  error,
  onChange,
}: Readonly<{
  id: string;
  label: string;
  chart: BookAccount[];
  value: string;
  error?: string;
  onChange: (code: string) => void;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const known = accountOf(chart, value);
  return (
    <View style={{ gap: space.xs }}>
      <Field
        testID={id}
        label={label}
        value={value}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={onChange}
        hint={known ? nameOf(known, lang) : copyOf('firm.books.account.find')}
        {...(error ? { error } : {})}
      />
      <AccountOffers id={id} chart={chart} typed={value} onChoose={onChange} />
    </View>
  );
}

/** The foot of a long list: the next page, or that it could not be read. */
export function MoreRows({
  cursor,
  more,
  onMore,
  testID,
}: Readonly<{
  cursor: string | null;
  more: 'idle' | 'loading' | 'error';
  onMore: () => void;
  testID: string;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!cursor) return null;
  return (
    <View style={{ gap: space.xs, paddingVertical: space.md, alignItems: 'flex-start' }}>
      {more === 'error' ? (
        <Text color={colors.error} accessibilityRole="alert">
          {copyOf('firm.loadFailed')}
        </Text>
      ) : null}
      <ChipButton
        testID={testID}
        label={copyOf('firm.books.more')}
        disabled={more === 'loading'}
        onPress={onMore}
      />
    </View>
  );
}
