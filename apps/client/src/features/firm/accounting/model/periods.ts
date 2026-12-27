/** The latest period of a list: the one that began last. */
export function latest<T extends { from: string }>(periods: T[]): T | undefined {
  return [...periods].sort((a, b) => b.from.localeCompare(a.from))[0];
}
