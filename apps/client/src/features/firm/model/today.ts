import type { FirmScreen, RecordEnvelope } from '@taxfiller/api-types';
import { envelopesOf, isPartial, itemsOf, num, str } from './screens';

export type TodayKey = 'my-work' | 'waiting-for-review' | 'risk' | 'my-time' | 'invoices';

export interface CountRow {
  key: string;
  count: number;
}

export interface TimeRow {
  hours: string;
  target: string;
  submitted: boolean;
}

/** One stacked block of the Today screen. */
export interface TodayBlock {
  key: TodayKey;
  /** The service behind the block did not answer: show "try again". */
  partial: boolean;
  counts: CountRow[];
  time?: TimeRow;
  /** My jobs, under "my work". */
  jobs: RecordEnvelope[];
}

const ORDER: TodayKey[] = ['my-work', 'waiting-for-review', 'risk', 'my-time'];

function countsOf(screen: FirmScreen, key: string): CountRow[] {
  return itemsOf(screen, key).map((row) => ({
    key: str(row, 'key') ?? '',
    count: num(row, 'count'),
  }));
}

function timeOf(screen: FirmScreen): TimeRow | undefined {
  const row = itemsOf(screen, 'my-time')[0];
  if (!row) return undefined;
  return {
    hours: str(row, 'hours') ?? '0.00',
    target: str(row, 'targetHours') ?? '0.00',
    submitted: row.submitted === true,
  };
}

/** The Today screen as stacked blocks: my work, waiting for my review, risk, my time; invoices only when sent. */
export function todayBlocks(screen: FirmScreen): TodayBlock[] {
  const keys: TodayKey[] = screen.sections.some((s) => s.key === 'invoices')
    ? [...ORDER, 'invoices']
    : ORDER;
  return keys.map((key) => {
    const own = key === 'my-work' ? ['my-work', 'my-jobs', 'my-triage'] : [key];
    const block: TodayBlock = {
      key,
      partial: isPartial(screen, ...own),
      counts: key === 'my-time' ? [] : countsOf(screen, key),
      jobs: key === 'my-work' ? envelopesOf(screen, 'my-jobs') : [],
    };
    const time = key === 'my-time' ? timeOf(screen) : undefined;
    return time ? { ...block, time } : block;
  });
}
