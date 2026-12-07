import { useSummary } from '../hooks/useUsageData';
import type { Counts } from '../model/usage';
import { formatNumber, hasActivity } from '../model/usage';
import { EmptyNote, StateNote } from './StateNote';

interface Tile {
  id: string;
  label: string;
  value: (c: Counts) => number;
}

const n = (c: Counts, id: string): number => c[id] ?? 0;

const TILES: readonly Tile[] = [
  { id: 'signups', label: 'Sign-ups', value: (c) => n(c, 'signups') },
  { id: 'verified', label: 'Verified accounts', value: (c) => n(c, 'verified') },
  { id: 'started', label: 'Returns started', value: (c) => n(c, 'cases_started') },
  { id: 'answers', label: 'First answers', value: (c) => n(c, 'first_answers') },
  {
    id: 'scanned',
    label: 'Documents scanned',
    value: (c) => n(c, 'scans_read') + n(c, 'scans_needs_review') + n(c, 'scans_failed'),
  },
  { id: 'sent', label: 'Emails sent', value: (c) => n(c, 'emails_sent') },
  { id: 'failed', label: 'Emails failed', value: (c) => n(c, 'emails_failed') },
];

/** Today, 7 and 30 days as stat tiles. Only ADMIN and ANALYST get here; the BFF refuses the rest. */
export function OverviewStats() {
  const state = useSummary();
  if (state.status !== 'ready') return <StateNote state={state} />;
  const { today = {}, '7d': week = {}, '30d': month = {} } = state.data.periods;
  if (!hasActivity(today) && !hasActivity(week) && !hasActivity(month)) return <EmptyNote />;
  return (
    <div className="tiles">
      {TILES.map((tile) => (
        <div className="tile" key={tile.id} data-testid={`tile-${tile.id}`}>
          <div className="tile-label">{tile.label}</div>
          <div className="tile-value" aria-label={`${tile.label} today`}>
            {formatNumber(tile.value(today))}
          </div>
          <div className="muted tile-sub">
            Today · 7d: {formatNumber(tile.value(week))} · 30d: {formatNumber(tile.value(month))}
          </div>
        </div>
      ))}
    </div>
  );
}
