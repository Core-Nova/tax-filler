import type { FirmScreen, RecordEnvelope } from '@taxfiller/api-types';
import { envelopesOf, isPartial, itemsOf, num, str } from './screens';

export type TodayKey =
  'my-work' | 'meetings' | 'waiting-for-review' | 'risk' | 'my-time' | 'invoices';

export interface CountRow {
  key: string;
  count: number;
}

export interface TimeRow {
  hours: string;
  target: string;
  submitted: boolean;
}

/** One of today's meetings: ids, times and the status only (the client's name is looked up by the screen). */
export interface MeetingRow {
  id: string;
  clientId?: string;
  start: string;
  end?: string;
  /** The status as the BFF labelled it in the person's language, else its key. */
  status: string;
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
  /** Today's meetings, in time order (the "meetings" block). */
  meetings: MeetingRow[];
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

function meetingsOf(screen: FirmScreen): MeetingRow[] {
  return itemsOf(screen, 'meetings').flatMap((row) => {
    const id = str(row, 'meetingId');
    const start = str(row, 'start');
    const status = str(row, 'statusLabel') ?? str(row, 'status');
    if (!id || !start || !status) return [];
    const meeting: MeetingRow = { id, start, status };
    const clientId = str(row, 'clientId');
    const end = str(row, 'end');
    if (clientId) meeting.clientId = clientId;
    if (end) meeting.end = end;
    return [meeting];
  });
}

/** The blocks to show: the meetings block follows "my work", and only when the BFF sent it (or it failed). */
function keysOf(screen: FirmScreen): TodayKey[] {
  const withMeetings =
    screen.sections.some((s) => s.key === 'meetings') || isPartial(screen, 'meetings');
  const keys: TodayKey[] = withMeetings ? ['my-work', 'meetings', ...ORDER.slice(1)] : [...ORDER];
  return screen.sections.some((s) => s.key === 'invoices') ? [...keys, 'invoices'] : keys;
}

/**
 * The Today screen as stacked blocks: my work, today's meetings (when sent), waiting for my review, risk, my time;
 * invoices only when sent.
 */
export function todayBlocks(screen: FirmScreen): TodayBlock[] {
  return keysOf(screen).map((key) => {
    const own = key === 'my-work' ? ['my-work', 'my-jobs', 'my-triage'] : [key];
    const block: TodayBlock = {
      key,
      partial: isPartial(screen, ...own),
      counts: key === 'my-time' || key === 'meetings' ? [] : countsOf(screen, key),
      jobs: key === 'my-work' ? envelopesOf(screen, 'my-jobs') : [],
      meetings: key === 'meetings' ? meetingsOf(screen) : [],
    };
    const time = key === 'my-time' ? timeOf(screen) : undefined;
    return time ? { ...block, time } : block;
  });
}
