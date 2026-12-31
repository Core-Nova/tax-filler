import {
  type Deletion,
  STATE_WORDS,
  STATUS_WORDS,
  deletedRows,
  keptOf,
  reasonsOf,
  timeOf,
} from '../model/deletion';

function Services({ deletion }: Readonly<{ deletion: Deletion }>) {
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">Where every service stands</caption>
        <thead>
          <tr>
            <th scope="col">Service</th>
            <th scope="col">Answer</th>
            <th scope="col">Against it</th>
            <th scope="col">Rows deleted</th>
            <th scope="col">Kept</th>
          </tr>
        </thead>
        <tbody>
          {deletion.services.map((service) => (
            <tr key={service.service} data-testid={`deletion-service-${service.service}`}>
              <td>{service.service}</td>
              <td>{STATE_WORDS[service.state]}</td>
              <td>{reasonsOf(service) || '–'}</td>
              <td>{deletedRows(service)}</td>
              <td>{keptOf(service) || '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One request: what, its status and times, and the services. Ids only; no names. */
export function DeletionCard({ deletion }: Readonly<{ deletion: Deletion }>) {
  return (
    <article className="card" data-testid="deletion">
      <h2>
        {deletion.clientId ? 'Client group' : 'Whole firm'}: {STATUS_WORDS[deletion.status]}
      </h2>
      <dl>
        <dt>Request</dt>
        <dd>
          <code>{deletion.id}</code>
        </dd>
        <dt>Firm</dt>
        <dd>
          <code>{deletion.firmId}</code>
        </dd>
        {deletion.clientId ? (
          <>
            <dt>Client group</dt>
            <dd>
              <code>{deletion.clientId}</code>
            </dd>
          </>
        ) : null}
        <dt>Export statement</dt>
        <dd>{deletion.handover === 'received' ? 'Received the copy' : 'Declined a copy'}</dd>
        <dt>Asked</dt>
        <dd>
          {timeOf(deletion.requestedAt)} by <code>{deletion.requestedBy}</code>
        </dd>
        <dt>Confirmed</dt>
        <dd>{timeOf(deletion.confirmedAt)}</dd>
        <dt>Not before</dt>
        <dd>{timeOf(deletion.notBefore)}</dd>
        <dt>Started</dt>
        <dd>{timeOf(deletion.startedAt)}</dd>
        <dt>Completed</dt>
        <dd>{timeOf(deletion.completedAt)}</dd>
      </dl>
      <Services deletion={deletion} />
    </article>
  );
}
