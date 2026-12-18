// C17: one Kotlin server interface per operation of a contract, for the generated server stubs
// (scripts/contract-servers.mjs). The Spring Web mapping sits on the interface: a controller that implements it
// inherits the route, the HTTP method and the binding of every parameter, and its types are the contract's own data
// classes (the same ones the typed clients use). Errors stay the service's problem answers (exceptions), as now.
import { operationNames } from './kotlin-api.mjs';
import { identifier, pascal, sortImports } from './kotlin-model.mjs';

const JSON_TYPES = ['application/json', 'application/merge-patch+json'];
/** Kotlin types Spring binds from a query or header text without help. */
const BINDABLE = new Set([
  'String',
  'Int',
  'Long',
  'BigDecimal',
  'Boolean',
  'LocalDate',
  'Instant',
  'UUID',
]);
const STATUS = {
  200: 'OK',
  201: 'CREATED',
  202: 'ACCEPTED',
  203: 'NON_AUTHORITATIVE_INFORMATION',
  204: 'NO_CONTENT',
  205: 'RESET_CONTENT',
  206: 'PARTIAL_CONTENT',
};
const MAPPINGS = {
  GET: 'GetMapping',
  POST: 'PostMapping',
  PUT: 'PutMapping',
  PATCH: 'PatchMapping',
  DELETE: 'DeleteMapping',
};
const WEB = 'org.springframework.web.bind.annotation';

function jsonOf(content) {
  const media = JSON_TYPES.find((m) => content?.[m]);
  return media ? content[media] : null;
}

function successCodes(op) {
  return Object.keys(op.responses ?? {})
    .filter((c) => /^2\d\d$/.test(c))
    .sort();
}

/** The parameters of an operation, path-level ones first and replaced by an operation-level one of the same name. */
export function parametersOf(doc, item, op) {
  const byKey = new Map();
  for (const declared of [...(item.parameters ?? []), ...(op.parameters ?? [])]) {
    const p = declared.$ref ? doc.components.parameters[declared.$ref.split('/').pop()] : declared;
    byKey.set(`${p.in}:${p.name}`, p);
  }
  return [...byKey.values()];
}

/** Why an operation gets no interface (a body that is not JSON, a cookie), or null when it gets one. */
export function unsupported(doc, item, op) {
  const request = op.requestBody?.content;
  if (request && !jsonOf(request)) return `request body ${Object.keys(request).join(', ')}`;
  for (const code of successCodes(op)) {
    const content = op.responses[code].content;
    if (content && !jsonOf(content)) return `answer ${Object.keys(content).join(', ')}`;
  }
  if (parametersOf(doc, item, op).some((p) => p.in === 'cookie')) return 'cookie parameter';
  return null;
}

function bindable(type) {
  const inner = type.match(/^List<(\w+)>$/)?.[1] ?? type;
  return BINDABLE.has(inner);
}

/** The answer: its Kotlin type, the status to declare and whether only a ResponseEntity can express it. */
function answerOf(model, op, hint) {
  const codes = successCodes(op);
  const withBody = codes.find((c) => op.responses[c].content);
  const json = withBody ? jsonOf(op.responses[withBody].content) : null;
  const type = json ? model.typeOf(json.schema, `${hint}Response`) : 'Unit';
  const headers = codes.some((c) => op.responses[c].headers);
  const code = withBody ?? codes[0] ?? '200';
  return { type, status: STATUS[code] ?? 'OK', entity: headers || codes.length > 1 };
}

function scalarParams(model, params, where, hint) {
  return params
    .filter((p) => p.in === where)
    .map((p) => ({
      name: p.name,
      required: !!p.required,
      type: model.typeOf(p.schema ?? { type: 'string' }, `${hint}${pascal(where)}`),
    }));
}

/**
 * One operation as the server sees it: `{operationId, method, interfaceName, verb, path, route, pathParams,
 * queryParams, headerParams, body, answer}`; [prefix] is the part of the contract path the service does not declare
 * (libs/web adds `/v1`). A query or header parameter Spring cannot bind from text sets `problem`.
 */
export function describeEndpoint(model, doc, { verb, path, item, prefix }) {
  const op = item[verb.toLowerCase()];
  const hint = pascal(op.operationId);
  const params = parametersOf(doc, item, op);
  const pathParams = [...path.matchAll(/\{([^}]+)\}/g)].map(([, name]) => {
    const declared = params.find((p) => p.in === 'path' && p.name === name);
    return { name, type: model.typeOf(declared?.schema ?? { type: 'string' }, `${hint}Path`) };
  });
  const queryParams = scalarParams(model, params, 'query', hint);
  const headerParams = scalarParams(model, params, 'header', hint);
  const json = jsonOf(op.requestBody?.content);
  const body = json
    ? { type: model.typeOf(json.schema, `${hint}Request`), required: !!op.requestBody.required }
    : null;
  const unbindable = [...queryParams, ...headerParams].find((p) => !bindable(p.type));
  return {
    operationId: op.operationId,
    method: operationNames(op.operationId).method,
    interfaceName: `${hint}Endpoint`,
    verb,
    path,
    route: path.slice(prefix.length) || '/',
    pathParams,
    queryParams,
    headerParams,
    body,
    answer: answerOf(model, op, hint),
    problem: unbindable ? `${unbindable.name} is a ${unbindable.type}, not a text value` : null,
  };
}

function dateFormat(type) {
  if (type === 'LocalDate' || type === 'List<LocalDate>')
    return '@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) ';
  return '';
}

function optionalParam(annotation, p) {
  const arg = p.required ? `"${p.name}"` : `"${p.name}", required = false`;
  const type = p.required ? p.type : `${p.type}?`;
  return `@${annotation}(${arg}) ${dateFormat(p.type)}${identifier(p.name)}: ${type}`;
}

/** The parameters of an endpoint method, each with its binding annotation: path, body, query, header. */
export function serverParams(op) {
  const params = op.pathParams.map(
    (p) => `@PathVariable("${p.name}") ${dateFormat(p.type)}${identifier(p.name)}: ${p.type}`,
  );
  if (op.body)
    params.push(
      op.body.required
        ? `@RequestBody request: ${op.body.type}`
        : `@RequestBody(required = false) request: ${op.body.type}?`,
    );
  params.push(...op.queryParams.map((q) => optionalParam('RequestParam', q)));
  params.push(...op.headerParams.map((h) => optionalParam('RequestHeader', h)));
  return params;
}

/** `PackHeader`, `ResponseEntity<PackHeader>`, `ResponseEntity<Void>` or nothing (Unit). */
export function returnType(answer) {
  if (answer.entity) return `ResponseEntity<${answer.type === 'Unit' ? 'Void' : answer.type}>`;
  return answer.type === 'Unit' ? null : answer.type;
}

function annotationsOf(op) {
  const lines = [];
  const params = serverParams(op);
  if (params.length > 5)
    lines.push('@Suppress("LongParameterList") // the contract has this many parameters');
  lines.push(`@${MAPPINGS[op.verb]}("${op.route}")`);
  if (!op.answer.entity && op.answer.status !== 'OK')
    lines.push(`@ResponseStatus(HttpStatus.${op.answer.status})`);
  return lines;
}

/** The text of one endpoint interface. */
export function endpointText(op, service) {
  const params = serverParams(op);
  const result = returnType(op.answer);
  const tail = result ? `): ${result}` : ')';
  // ktlint_official: an annotated parameter goes on its own line, and every parameter here is annotated
  const signature =
    params.length === 0
      ? [`    fun ${op.method}(${tail}`]
      : [`    fun ${op.method}(`, ...params.map((p) => `        ${p},`), `    ${tail}`];
  return [
    `/** \`${op.verb} ${op.path}\` of ${service} (\`${op.operationId}\`). */`,
    `interface ${op.interfaceName} {`,
    ...annotationsOf(op).map((a) => `    ${a}`),
    ...signature,
    '}',
  ];
}

/** The imports an endpoints file needs: the mapping annotations, the status and entity types and [typeImports]. */
export function serverImports(ops, typeImports) {
  const used = new Set(typeImports);
  for (const op of ops) {
    used.add(`${WEB}.${MAPPINGS[op.verb]}`);
    const text = [...serverParams(op), returnType(op.answer) ?? '', ...annotationsOf(op)].join(' ');
    for (const name of [
      'PathVariable',
      'RequestBody',
      'RequestParam',
      'RequestHeader',
      'ResponseStatus',
    ])
      if (text.includes(`@${name}(`) || text.includes(`@${name} `)) used.add(`${WEB}.${name}`);
    if (text.includes('HttpStatus.')) used.add('org.springframework.http.HttpStatus');
    if (text.includes('ResponseEntity<')) used.add('org.springframework.http.ResponseEntity');
    if (text.includes('@DateTimeFormat'))
      used.add('org.springframework.format.annotation.DateTimeFormat');
  }
  return sortImports([...used]);
}

/** KDoc lines naming the operations left out and why. */
function skippedLines(skipped) {
  if (!skipped.length) return [];
  return [
    '// Not generated (implement these by hand):',
    ...skipped.map((s) => `//   ${s.verb} ${s.path} (${s.operationId}): ${s.reason}`),
    '',
  ];
}

/**
 * The endpoints file of one contract: one interface per operation, sorted by operationId.
 * @param {{ service: string, pkg: string, operations: object[], skipped: object[], typeImports: string[] }} server
 */
export function renderServer(server, header) {
  const { service, pkg, operations } = server;
  const lines = [header, `package ${pkg}`, ''];
  lines.push(...serverImports(operations, server.typeImports).map((i) => `import ${i}`), '');
  lines.push(...skippedLines(server.skipped));
  operations.forEach((op, i) => {
    if (i > 0) lines.push('');
    lines.push(...endpointText(op, service));
  });
  lines.push('');
  return lines.join('\n');
}
