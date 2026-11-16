import { useState } from 'react';
import { useMonthData } from '../hooks/useUsageData';
import {
  METRICS,
  type UsageDay,
  buildCsv,
  formatNumber,
  hasActivity,
  isoDay,
  monthRange,
  sumDays,
} from '../model/usage';
import { EmptyNote, StateNote } from './StateNote';

function saveCsv(month: string, days: readonly UsageDay[]): void {
  const blob = new Blob([buildCsv(days)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `taxfiller-usage-${month}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function ReportsScreen() {
  const [month, setMonth] = useState(() => isoDay(new Date()).slice(0, 7));
  const range = monthRange(month);
  const state = useMonthData(range);
  const days = state.status === 'ready' ? state.data : null;
  return (
    <>
      <h1>Reports</h1>
      <p className="muted">
        Monthly totals, the sum of the daily counts. Nothing here identifies a person.
      </p>
      <div className="card">
        <label className="field">
          <span>Month</span>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        {range ? null : (
          <p className="error" role="alert">
            Pick a month.
          </p>
        )}
        <button
          type="button"
          className="btn primary"
          disabled={!days}
          onClick={() => days && saveCsv(month, days)}
        >
          Download CSV
        </button>
      </div>
      <StateNote state={state} />
      {days ? <MonthTable days={days} month={month} /> : null}
    </>
  );
}

function MonthTable({ days, month }: { days: UsageDay[]; month: string }) {
  const totals = sumDays(days);
  if (!hasActivity(totals)) return <EmptyNote />;
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">Totals for {month}</caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {METRICS.map((m) => (
            <tr key={m.id}>
              <th scope="row">{m.label}</th>
              <td>{formatNumber(totals[m.id] ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
