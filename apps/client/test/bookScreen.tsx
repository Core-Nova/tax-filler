// Renders the bookkeeping screens for their tests (TX29); the data is in bookFixtures.ts, which loads no component.
import { useState } from 'react';
import { BooksScreen } from '../src/features/firm/books/components/BooksScreen';
import type { Section } from '../src/features/firm/books/model/places';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { ENTITY, renderVat } from './vatFixtures';

export { setWidth } from './support/width';

function Placed({ start, month }: Readonly<{ start: Section; month: string }>) {
  const [place, setPlace] = useState({ section: start, month });
  return <BooksScreen entityId={ENTITY} {...place} onPlace={setPlace} />;
}

/** The books of one company at one of their parts, for a member who may write and close. */
export const showBooks = (
  start: Section,
  options: Parameters<typeof renderVat>[1] = {},
  month = '2026-11',
) => renderVat(<Placed start={start} month={month} />, options);

/** Both flags of the workspace, or back to what the registry says. */
export const booksOn = (on: boolean | undefined) => {
  setFlagOverride('firm.accounting', on);
  setFlagOverride('firm.bookkeeping', on);
};
