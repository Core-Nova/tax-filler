import type { Section } from './places';
import type { BookAccount } from './types';

/** What every part of a company's books works with. */
export interface Books {
  entityId: string;
  clientId: string;
  /** The month the books are looked at in, `YYYY-MM`. */
  month: string;
  chart: BookAccount[];
  /** The chart has more accounts than one answer holds. */
  truncated: boolean;
  /** Whether this member may change the books; the service decides on every call. */
  writable: boolean;
  /** Goes up with every change, so the parts that load on their own read again. */
  stamp: number;
  changed: () => void;
  go: (section: Section, month?: string) => void;
}
