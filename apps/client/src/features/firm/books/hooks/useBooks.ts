import { useApiOf } from '../../accounting/hooks/useApiOf';
import { useCalls } from '../../accounting/hooks/useCalls';
import { type BooksCalls, booksCalls } from '../api/booksApi';
import { bookNotice } from '../model/notices';

/** The calls of the books over the app's request layer; their texts follow the language switch. */
export const useBooksApi = (): BooksCalls => useApiOf(booksCalls);

/** Runs the writes of a books screen one at a time; a refused one leaves its sentence as the notice. */
export const useBookCalls = () => useCalls(bookNotice);

export type BookCallsState = ReturnType<typeof useBookCalls>;
