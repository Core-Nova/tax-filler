import type { TemplateParam } from '../model/template';

/** The parameters of a template with the synthetic values the preview uses. */
export function ParamTable({ params }: { params: TemplateParam[] }) {
  if (params.length === 0) return <p className="muted">This template has no parameters.</p>;
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">Sample values</caption>
        <thead>
          <tr>
            <th scope="col">Parameter</th>
            <th scope="col">Kind</th>
            <th scope="col">Sample value</th>
          </tr>
        </thead>
        <tbody>
          {params.map((param) => (
            <tr key={param.name}>
              <th scope="row">{param.name}</th>
              <td>{param.kind}</td>
              <td>
                <code>{param.sample}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
