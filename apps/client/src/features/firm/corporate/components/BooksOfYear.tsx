import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Fact, Remark } from '../../accounting/components/Parts';
import { useAmounts } from '../../books/hooks/useAmounts';
import { useBooksApi } from '../../books/hooks/useBooks';
import { seesBooks } from '../../books/model/access';
import { ChipButton } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { usePageFlags } from '../../hooks/usePageFlags';
import { isEditable } from '../model/access';
import { type BooksOfYear as Figures, booksOfYear, statementsFrom } from '../model/books';
import type { Draft } from '../model/drafts';
import type { YearWork } from './YearForm';

type Props = Readonly<{ work: YearWork; onFill: (given: Draft) => void }>;

/** Expenses the books are marked for, each with the way to the section that asks about it. */
function Marked({ work, books }: Readonly<{ work: YearWork; books: Figures }>) {
  const copyOf = useCopy();
  const { money } = useAmounts();
  if (books.marked.length === 0) return null;
  return (
    <View style={{ gap: space.xs }} testID="corp-books-marked">
      <Text variant="label">{copyOf('firm.corp.books.marked')}</Text>
      {books.marked.map(({ tag, amount, section }) => (
        <View
          key={tag}
          style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}
        >
          <Fact label={copyOf(`firm.books.tag.${tag}`)} value={money(amount, books.currency)} />
          {section === 'figures' ? null : (
            <LinkButton
              align="flex-start"
              testID={`corp-books-${tag}`}
              label={copyOf('firm.corp.books.goto', {
                section: copyOf(`firm.corp.section.${section}`),
              })}
              onPress={() => {
                work.onGo(section);
              }}
            />
          )}
        </View>
      ))}
    </View>
  );
}

function Known({ work, onFill }: Props) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { me } = useFirm();
  const { lang } = useI18n();
  const { money } = useAmounts();
  const { entityId, taxYear } = work.view.year.data;
  const { state } = useLoad(
    () => api.yearFigures(entityId, String(taxYear)),
    `${lang}:${entityId}:${String(taxYear)}`,
  );
  // the books are a help here: without them, or when they do not answer, the figures are typed as before
  const books = state.status === 'ready' ? booksOfYear(state.data) : null;
  if (!books) return null;
  return (
    <Remark tone="info" testID="corp-books">
      <Text variant="label">{copyOf('firm.corp.books.title', { year: String(taxYear) })}</Text>
      <Fact
        testID="corp-books-income"
        label={copyOf('firm.corp.field.statements.income')}
        value={money(books.income, books.currency)}
      />
      <Fact
        testID="corp-books-expenses"
        label={copyOf('firm.corp.books.expenses')}
        value={money(books.expenses, books.currency)}
      />
      {isEditable(work.view.year, me) ? (
        <View style={{ flexDirection: 'row' }}>
          <ChipButton
            testID="corp-books-fill"
            label={copyOf('firm.corp.books.fill')}
            onPress={() => {
              onFill(statementsFrom(books, lang));
            }}
          />
        </View>
      ) : null}
      <Marked work={work} books={books} />
    </Remark>
  );
}

/** The figures of the year from the company's books, for a member who may see them; nothing is taken over by itself. */
export function BooksOfYear(props: Props) {
  const { me } = useFirm();
  return seesBooks(me, usePageFlags()) ? <Known {...props} /> : null;
}
