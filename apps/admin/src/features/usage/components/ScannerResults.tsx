import { type Counts, formatNumber, percent } from '../model/usage';

const RESULTS = [
  { id: 'scans_read', label: 'Read' },
  { id: 'scans_needs_review', label: 'Needs review' },
  { id: 'scans_failed', label: 'Failed' },
] as const;

/** Scanner outcomes with shares of all scans, and how often people corrected a proposed field. */
export function ScannerResults({ totals }: { totals: Counts }) {
  const all = RESULTS.reduce((sum, r) => sum + (totals[r.id] ?? 0), 0);
  const confirmed = totals.fields_confirmed ?? 0;
  const corrected = totals.fields_corrected ?? 0;
  return (
    <>
      <h2>Scanner results</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Result</th>
              <th scope="col">Scans</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {RESULTS.map((r) => (
              <tr key={r.id} data-testid={`scan-${r.id}`}>
                <th scope="row">{r.label}</th>
                <td>{formatNumber(totals[r.id] ?? 0)}</td>
                <td>{percent(totals[r.id] ?? 0, all)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 style={{ marginTop: 16 }}>Corrections</h2>
      <p data-testid="corrections">
        Fields corrected: {formatNumber(corrected)} of {formatNumber(confirmed)} confirmed (
        {percent(corrected, confirmed)})
      </p>
    </>
  );
}
