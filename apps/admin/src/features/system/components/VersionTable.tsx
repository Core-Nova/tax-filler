import { type ServiceVersion, formatBuiltAt, shortCommit } from '../model/system';

function StatusCell({ row }: { row: ServiceVersion }) {
  if (row.status === 'unreachable') return <span className="chip bad">Unreachable</span>;
  return row.drift ? (
    <span className="chip warn">Drift</span>
  ) : (
    <span className="chip good">In step</span>
  );
}

/** One row per service; a service on another build than most is marked "Drift" in words, not only by colour. */
export function VersionTable({ services }: { services: ServiceVersion[] }) {
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">Versions per service</caption>
        <thead>
          <tr>
            <th scope="col">Service</th>
            <th scope="col">Version</th>
            <th scope="col">Commit</th>
            <th scope="col">Built</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {services.map((row) => (
            <tr key={row.service} data-testid="version-row" data-drift={row.drift}>
              <th scope="row">{row.service}</th>
              <td>{row.status === 'up' ? row.version : '–'}</td>
              <td>{row.status === 'up' ? <code>{shortCommit(row.commit)}</code> : '–'}</td>
              <td>{row.status === 'up' ? formatBuiltAt(row.builtAt) : '–'}</td>
              <td>
                <StatusCell row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
