import { type AuditEntry, formatTime } from '../model/audit';

/** One row per record: when, which staff member (opaque id and role), what they did and to what kind of thing. */
export function AuditTable({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) return <p className="muted">No staff actions match.</p>;
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">Staff actions, newest first</caption>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">Staff id</th>
            <th scope="col">Role</th>
            <th scope="col">Permission</th>
            <th scope="col">Service</th>
            <th scope="col">Resource</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.decisionId} data-testid="audit-row">
              <td>{formatTime(entry.time)}</td>
              <td>
                <code>{entry.actor.id}</code>
              </td>
              <td>{entry.actor.bundle ?? '–'}</td>
              <td>
                <code>{entry.permission}</code>
              </td>
              <td>{entry.service}</td>
              <td>{entry.resourceType}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
