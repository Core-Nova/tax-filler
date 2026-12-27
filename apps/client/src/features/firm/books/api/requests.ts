import {
  type Caller,
  SLOW_MS,
  read as readShared,
  write as writeShared,
} from '../../accounting/api/requests';

/** The filled values as a query, or nothing. */
export function queryOf(values: Record<string, string | undefined>): string {
  const filled = Object.entries(values).filter((pair): pair is [string, string] =>
    Boolean(pair[1]),
  );
  return filled.length === 0 ? '' : `?${new URLSearchParams(filled).toString()}`;
}

/** Every call of the books may go through a whole journal, so it waits as long as the BFF does. */
export const read = <T>(caller: Caller, path: string): Promise<T> =>
  readShared<T>(caller, path, true);

type WriteArgs = Parameters<typeof writeShared>;

/** A write is never repeated by the client. */
export const write = <T>(
  caller: Caller,
  route: WriteArgs[1],
  body: unknown,
  extra: WriteArgs[3] = {},
): Promise<T> => writeShared<T>(caller, route, body, { timeoutMs: SLOW_MS, ...extra });
