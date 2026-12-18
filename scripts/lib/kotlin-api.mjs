// F02: one Kotlin interface per called operation and one RestClient implementation per target service, for the typed
// service clients (scripts/contract-clients.mjs). The caller passes the bearer token on every call: a service token or
// the person's token, as contracts/service-calls.yaml says for the hop.
import { identifier, pascal, sortImports } from './kotlin-model.mjs';

/** The `callIds` list as KDoc lines of at most ~110 characters. */
function wrapIds(prefix, ids) {
  const lines = [];
  let line = prefix;
  for (const [i, id] of ids.entries()) {
    const piece = `${id}${i < ids.length - 1 ? ',' : '.'}`;
    if (line.length + piece.length > 110) {
      lines.push(line.trimEnd());
      line = '';
    }
    line += `${piece} `;
  }
  lines.push(line.trimEnd());
  return lines.map((l) => ` * ${l}`);
}

/** The parameters of an operation's method: path, body, query (one class), bearer. */
export function methodParams(op) {
  const params = op.pathParams.map((p) => `${identifier(p.name)}: ${p.type}`);
  if (op.body) params.push(`request: ${op.body}`);
  if (op.queryParams.length) params.push(`query: ${op.queryClass}`);
  params.push('bearer: String');
  return params;
}

function signature(op, indent, prefix) {
  const params = methodParams(op);
  const result = op.response === 'Unit' ? '' : `: ${op.response}`;
  // ktlint_official: one parameter stays on the line, two or more go one per line
  if (params.length === 1) return [`${indent}${prefix}fun ${op.method}(${params[0]})${result}`];
  return [
    `${indent}${prefix}fun ${op.method}(`,
    ...params.map((p) => `${indent}    ${p},`),
    `${indent})${result}`,
  ];
}

function interfaceText(op, service) {
  return [
    '/**',
    ` * \`${op.verb} ${op.path}\` of ${service} (\`${op.operationId}\`).`,
    ...wrapIds('Call map: ', op.callIds),
    ' */',
    `interface ${op.interfaceName} {`,
    ...signature(op, '    ', ''),
    '}',
  ];
}

function queryClassText(op) {
  return [
    `/** The query parameters of \`${op.operationId}\`. */`,
    `data class ${op.queryClass}(`,
    ...op.queryParams.map(
      (q) => `    val ${identifier(q.name)}: ${q.type}${q.required ? '' : '? = null'},`,
    ),
    ')',
  ];
}

function queryValue(q) {
  const name = `query.${identifier(q.name)}`;
  if (!q.type.startsWith('List<')) return name;
  return q.required ? `${name}.joinToString(",")` : `${name}?.joinToString(",")`;
}

function uriLines(op) {
  const args = op.pathParams.map((p) => identifier(p.name));
  if (!op.queryParams.length) {
    return [`            .uri(${[`"${op.path}"`, ...args].join(', ')})`];
  }
  return [
    '            .uri { builder ->',
    '                builder',
    `                    .path("${op.path}")`,
    ...op.queryParams.map(
      (q) =>
        `                    .queryParamIfPresent("${q.name}", Optional.ofNullable(${queryValue(q)}))`,
    ),
    `                    .build(${args.join(', ')})`,
    '            }',
  ];
}

function readLines(op, service) {
  if (op.response === 'Unit') return ['            .toBodilessEntity()'];
  const generic = /[<]/.test(op.response);
  const target = generic
    ? `object : ParameterizedTypeReference<${op.response}>() {}`
    : `${op.response}::class.java`;
  return [
    `            .body(${target})`,
    `            ?: throw RestClientException("${service} ${op.operationId}: empty answer")`,
  ];
}

function implMethod(op, service) {
  const head = signature(op, '    ', 'override ');
  const chain = [
    '        http',
    `            .${op.verb.toLowerCase()}()`,
    ...uriLines(op),
    '            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")',
  ];
  // ktlint: a call after a multi-line lambda continues on the lambda's closing line (`}.header(...)`)
  const header = chain.length - 1;
  if (chain[header - 1].trim() === '}')
    chain.splice(header - 1, 2, `            }${chain[header].trim()}`);
  if (op.body)
    chain.push(
      '            .contentType(MediaType.APPLICATION_JSON)',
      '            .body(request)',
    );
  chain.push('            .retrieve()', ...readLines(op, service));
  if (op.response === 'Unit') return [...head.slice(0, -1), `${head.at(-1)} {`, ...chain, '    }'];
  head[head.length - 1] += ' ='; // expression body
  return [...head, ...chain];
}

/** The imports an API file needs. */
function apiImports(ops, typeImports) {
  const imports = new Set([
    'org.springframework.http.HttpHeaders',
    'org.springframework.web.client.RestClient',
    ...typeImports,
  ]);
  if (ops.some((o) => o.response !== 'Unit'))
    imports.add('org.springframework.web.client.RestClientException');
  if (ops.some((o) => o.body)) imports.add('org.springframework.http.MediaType');
  if (ops.some((o) => o.queryParams.length)) imports.add('java.util.Optional');
  if (ops.some((o) => o.response.includes('<')))
    imports.add('org.springframework.core.ParameterizedTypeReference');
  return sortImports([...imports]);
}

/**
 * The API file of one target: the interfaces, the query classes and `<Target>RestClient`.
 * @param {{ service: string, pkg: string, prefix: string, operations: object[], typeImports: string[] }} target
 */
export function renderApi(target, header) {
  const { service, pkg, prefix, operations } = target;
  const lines = [header, `package ${pkg}`, ''];
  lines.push(...apiImports(operations, target.typeImports).map((i) => `import ${i}`), '');
  for (const op of operations) {
    lines.push(...interfaceText(op, service), '');
    if (op.queryParams.length) lines.push(...queryClassText(op), '');
  }
  const names = operations.map((o) => o.interfaceName);
  lines.push(
    '/**',
    ` * ${service}'s operations that other services call (contracts/service-calls.yaml), over [http] (the`,
    ` * RestClient with ${service}'s base URL). Errors are Spring's RestClientException, as from any RestClient call.`,
    ' */',
    `class ${prefix}RestClient(`,
    '    private val http: RestClient,',
    names.length === 1 ? `) : ${names[0]} {` : `) : ${names[0]},`,
    ...names.slice(1).map((n, i) => `    ${n}${i === names.length - 2 ? ' {' : ','}`),
  );
  operations.forEach((op, i) => {
    if (i > 0) lines.push('');
    lines.push(...implMethod(op, service));
  });
  lines.push('}', '');
  return lines.join('\n');
}

/** `getDeadlines` → method `getDeadlines`, interface `GetDeadlinesApi`, query class `GetDeadlinesQuery`. */
export function operationNames(operationId) {
  const base = pascal(operationId);
  return {
    method: base[0].toLowerCase() + base.slice(1),
    interfaceName: `${base}Api`,
    queryClass: `${base}Query`,
  };
}
