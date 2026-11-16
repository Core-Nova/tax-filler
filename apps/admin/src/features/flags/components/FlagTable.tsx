import { type AdminFlag, isStale, ruleSummary } from '../model/flag';

interface FlagTableProps {
  flags: AdminFlag[];
  today: Date;
  onOpen: (key: string) => void;
}

/** One row per flag: key, description, owner, default, current rule, and an amber badge when it is past its removal date. */
export function FlagTable({ flags, today, onOpen }: FlagTableProps) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Key</th>
            <th>Description</th>
            <th>Owner</th>
            <th>Default</th>
            <th>Current rule</th>
          </tr>
        </thead>
        <tbody>
          {flags.map(({ flag }) => (
            <tr key={flag.key} onClick={() => onOpen(flag.key)}>
              <td>
                <button
                  type="button"
                  className="btn"
                  style={{ border: 0, padding: 0, background: 'none', color: 'var(--brand)' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(flag.key);
                  }}
                >
                  {flag.key}
                </button>{' '}
                {isStale(flag.removeBy, today) ? (
                  <span className="chip warn" title={`Remove by ${flag.removeBy}`}>
                    Stale
                  </span>
                ) : null}
              </td>
              <td>{flag.description}</td>
              <td>{flag.owner}</td>
              <td>{String(flag.default)}</td>
              <td>{ruleSummary(flag.rule)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
