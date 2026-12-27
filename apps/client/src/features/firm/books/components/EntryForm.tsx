import { useCallback } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { fire } from '../../accounting/hooks/useCalls';
import { isZero, plainAmount } from '../../accounting/model/amounts';
import { Remark } from '../../accounting/components/Parts';
import { type EntryEditor, linesLocked, useEntryEditor } from '../hooks/useEntryEditor';
import { totalsOf } from '../model/entryDraft';
import type { JournalEntry } from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine } from './BookParts';
import { EntryLines } from './EntryLines';
import { LinesTable } from './EntryView';

/** The sums while a person types, always in sight, with how much is missing and on which side. */
function RunningTotal({ editor }: Readonly<{ editor: EntryEditor }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { debit, credit, difference } = totalsOf(editor.draft.lines);
  const even = isZero(difference);
  const side = difference.startsWith('-') ? 'debit' : 'credit';
  const amount = plainAmount(difference.replace('-', ''), lang);
  return (
    <View testID="books-total" aria-live="polite" style={{ gap: space.xs }}>
      <Text variant="label">
        {copyOf('firm.books.entry.sums', {
          debit: plainAmount(debit, lang),
          credit: plainAmount(credit, lang),
        })}
      </Text>
      <Text variant="answer" color={even ? colors.success : colors.error} testID="books-difference">
        {even
          ? copyOf('firm.books.entry.even')
          : copyOf(`firm.books.entry.missing.${side}`, { amount })}
      </Text>
    </View>
  );
}

function DocumentField({
  editor,
  name,
}: Readonly<{ editor: EntryEditor; name: 'documentType' | 'documentNumber' | 'documentDate' }>) {
  const copyOf = useCopy();
  const { draft, set, problems } = editor;
  return (
    <View style={{ flexGrow: 1, flexBasis: 180 }}>
      <Field
        testID={`books-entry-${name}`}
        label={copyOf(`firm.books.entry.${name}`)}
        value={draft[name]}
        maxLength={100}
        onChangeText={(value) => {
          set({ [name]: value });
        }}
        {...(name === 'documentDate' && problems?.documentDate
          ? { error: copyOf('firm.books.wrong.date') }
          : {})}
      />
    </View>
  );
}

function Heading({ editor }: Readonly<{ editor: EntryEditor }>) {
  const copyOf = useCopy();
  const { draft, set, problems } = editor;
  return (
    <View style={{ gap: space.md }}>
      <Field
        testID="books-entry-date"
        label={copyOf('firm.books.entry.date')}
        hint={copyOf('firm.books.day.hint')}
        value={draft.entryDate}
        onChangeText={(entryDate) => {
          set({ entryDate });
        }}
        {...(problems?.entryDate ? { error: copyOf('firm.books.wrong.date') } : {})}
      />
      <Field
        testID="books-entry-description"
        label={copyOf('firm.books.entry.description')}
        value={draft.description}
        maxLength={500}
        onChangeText={(description) => {
          set({ description });
        }}
        {...(problems?.description ? { error: copyOf('firm.books.wrong.required') } : {})}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        <DocumentField editor={editor} name="documentType" />
        <DocumentField editor={editor} name="documentNumber" />
        <DocumentField editor={editor} name="documentDate" />
      </View>
    </View>
  );
}

/**
 * A new entry, or a draft to change. It is stored only when it balances, and posting is a step of its own; a posted entry
 * never comes here.
 */
export function EntryForm({
  books,
  entry,
  onDone,
  onClose,
}: Readonly<{
  books: Books;
  entry: JournalEntry | null;
  onDone: () => void;
  onClose: () => void;
}>) {
  const copyOf = useCopy();
  const editor = useEntryEditor(books, entry, onDone);
  const { calls, submit, draft } = editor;
  const uneven = !isZero(totalsOf(draft.lines).difference);
  const reload = useCallback(() => {
    books.changed();
    onDone();
  }, [books, onDone]);
  return (
    <Section
      id="books-entry-form"
      title={copyOf(entry ? 'firm.books.entry.edit' : 'firm.books.entry.new')}
    >
      <Heading editor={editor} />
      {entry && linesLocked(entry) ? (
        <>
          <Remark tone="info" testID="books-lines-locked">
            <Text variant="label">{copyOf('firm.books.entry.bankLines')}</Text>
          </Remark>
          <LinesTable entry={entry} chart={books.chart} />
        </>
      ) : (
        <EntryLines editor={editor} chart={books.chart} />
      )}
      <RunningTotal editor={editor} />
      <PrimaryButton
        testID="books-entry-post"
        label={copyOf('firm.books.entry.savePost')}
        loading={calls.busy}
        disabled={uneven}
        {...(uneven ? { hint: copyOf('firm.books.entry.uneven') } : {})}
        onPress={() => {
          fire(submit(true));
        }}
      />
      <SecondaryButton
        testID="books-entry-save"
        label={copyOf('firm.books.entry.save')}
        disabled={calls.busy || uneven}
        onPress={() => {
          fire(submit(false));
        }}
      />
      <Text variant="caption">{copyOf('firm.books.entry.postedNote')}</Text>
      <BookNoticeLine notice={calls.notice} onReload={reload} testID="books-entry-notice" />
      <LinkButton
        testID="books-entry-cancel"
        label={copyOf('firm.books.cancel')}
        onPress={onClose}
      />
    </Section>
  );
}
