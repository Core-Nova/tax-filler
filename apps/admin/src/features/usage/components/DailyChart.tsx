import { type UsageDay, formatNumber } from '../model/usage';

const W = 640;
const H = 200;
const PAD = { l: 36, r: 12, t: 12, b: 24 };

const SERIES = [
  { id: 'signups', label: 'Sign-ups', color: 'var(--brand)', dash: undefined },
  { id: 'cases_started', label: 'Returns started', color: 'var(--warning)', dash: '6 4' },
] as const;

function points(days: readonly UsageDay[], metric: string, max: number): string {
  const span = Math.max(days.length - 1, 1);
  const inner = { w: W - PAD.l - PAD.r, h: H - PAD.t - PAD.b };
  return days
    .map((d, i) => {
      const x = PAD.l + (days.length === 1 ? inner.w / 2 : (i / span) * inner.w);
      const y = PAD.t + inner.h - ((d.metrics[metric] ?? 0) / max) * inner.h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function total(days: readonly UsageDay[], id: string): number {
  return days.reduce((sum, d) => sum + (d.metrics[id] ?? 0), 0);
}

/** Hand-rolled SVG lines for sign-ups and returns started per day, with a hidden table as text alternative. */
export function DailyChart({ days }: { days: UsageDay[] }) {
  const max = Math.max(1, ...days.flatMap((d) => SERIES.map((s) => d.metrics[s.id] ?? 0)));
  const summary = `Daily sign-ups and returns started, ${days.length} days: ${formatNumber(
    total(days, 'signups'),
  )} sign-ups, ${formatNumber(total(days, 'cases_started'))} returns started, highest day ${formatNumber(max)}.`;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="chart-svg">
        <line x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} className="chart-axis" />
        <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={H - PAD.b} className="chart-axis" />
        <text x={PAD.l - 4} y={PAD.t + 4} textAnchor="end" className="chart-text">
          {formatNumber(max)}
        </text>
        <text x={PAD.l - 4} y={H - PAD.b} textAnchor="end" className="chart-text">
          0
        </text>
        <text x={PAD.l} y={H - 6} className="chart-text">
          {days[0]?.day}
        </text>
        <text x={W - PAD.r} y={H - 6} textAnchor="end" className="chart-text">
          {days[days.length - 1]?.day}
        </text>
        {SERIES.map((s) => (
          <polyline
            key={s.id}
            data-testid={`line-${s.id}`}
            points={points(days, s.id, max)}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeDasharray={s.dash}
          />
        ))}
      </svg>
      <figcaption className="row chart-legend">
        {SERIES.map((s) => (
          <span key={s.id}>
            <span className="swatch" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </figcaption>
      <table className="visually-hidden">
        <caption>Daily sign-ups and returns started</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Sign-ups</th>
            <th scope="col">Returns started</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{d.metrics.signups ?? 0}</td>
              <td>{d.metrics.cases_started ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
