export interface RangeDraft {
  from: string;
  to: string;
  taxYear: string;
}

interface Props {
  draft: RangeDraft;
  error: string | null;
  onChange: (next: RangeDraft) => void;
}

export function RangeForm({ draft, error, onChange }: Props) {
  return (
    <form className="card" onSubmit={(e) => e.preventDefault()} aria-label="Period">
      <div className="row">
        <label className="field">
          <span>From</span>
          <input
            type="date"
            value={draft.from}
            onChange={(e) => onChange({ ...draft, from: e.target.value })}
          />
        </label>
        <label className="field">
          <span>To</span>
          <input
            type="date"
            value={draft.to}
            onChange={(e) => onChange({ ...draft, to: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Tax year (optional)</span>
          <input
            type="number"
            min={2000}
            max={2100}
            value={draft.taxYear}
            onChange={(e) => onChange({ ...draft, taxYear: e.target.value })}
          />
        </label>
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
