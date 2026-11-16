import { type FunnelStep, formatNumber, funnelRows } from '../model/usage';

/** Horizontal bars, widths relative to the first step; the numbers beside them are the text alternative. */
export function FunnelChart({ steps }: { steps: FunnelStep[] }) {
  return (
    <ol className="funnel" aria-label="Funnel">
      {funnelRows(steps).map((row) => (
        <li key={row.step} className="funnel-row" data-testid={`funnel-${row.step}`}>
          <span className="funnel-label">{row.label}</span>
          <span className="funnel-track" aria-hidden="true">
            <span
              className="funnel-bar"
              data-testid={`funnel-bar-${row.step}`}
              style={{ width: `${row.width}%` }}
            />
          </span>
          <span className="funnel-count">
            {formatNumber(row.count)}
            {row.ofPrevious ? (
              <span className="muted"> · {row.ofPrevious} of previous step</span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
