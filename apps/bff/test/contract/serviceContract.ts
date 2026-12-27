// Consumer side of the BFF -> service hops (Q02): what the BFF sends a service and what it is fed back, checked
// against that service's contract file (contracts/openapi/<service>.yaml). Builds on OpenApiContract (ajv over the
// document) and returns lists of issues, so a test can assert "none" and the checker itself can be tested.
import { escapePointer, OpenApiContract, type Json } from './openapi.js';

const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options'];
/** Headers every call carries that no contract has to list (transport, tracing, negotiation). */
const TRANSPORT_HEADERS = new Set([
  'authorization',
  'accept',
  'content-type',
  'content-length',
  'traceparent',
  'tracestate',
  'x-request-id',
]);

/** One operation of a contract file: the method in upper case and the path template as written in the file. */
export interface Declared {
  method: string;
  template: string;
}

/** A request as the capturing transport saw it: the URL, lower-case header names, the body text. */
export interface RecordedRequest {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: string | undefined;
}

interface Parameter {
  name: string;
  in: string;
  required: boolean;
  schemaPointer: string | undefined;
}

const isJson = (type: string) => type.includes('json');

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The path template as a regular expression; every `{name}` (also inside a segment: `{page}.png`) is a group. */
function templateRegex(template: string): RegExp {
  const pieces = template
    .split(/(\{[^}]+\})/)
    .map((piece) => (piece.startsWith('{') ? '([^/]+)' : escapeRe(piece)));
  return new RegExp(`^${pieces.join('')}$`);
}

const literalCount = (template: string) =>
  template.split('/').filter((part) => !part.includes('{')).length;

export class ServiceContract extends OpenApiContract {
  constructor(readonly file: string) {
    super(file);
  }

  private pathItems(): Record<string, Json> {
    return (this.doc.paths as Record<string, Json> | undefined) ?? {};
  }

  /** Every operation the file declares. */
  operations(): Declared[] {
    const found: Declared[] = [];
    for (const [template, item] of Object.entries(this.pathItems())) {
      for (const method of METHODS) {
        if (item[method]) found.push({ method: method.toUpperCase(), template });
      }
    }
    return found;
  }

  /** The declared operation a request goes to: the template with the most literal segments that matches. */
  find(method: string, pathname: string): Declared | undefined {
    let best: Declared | undefined;
    for (const template of Object.keys(this.pathItems())) {
      const item = this.pathItems()[template]!;
      if (!item[method.toLowerCase()] || !templateRegex(template).test(pathname)) continue;
      if (!best || literalCount(template) > literalCount(best.template)) {
        best = { method: method.toUpperCase(), template };
      }
    }
    return best;
  }

  /** The node a `$ref` (or a schema without one) stands for; references are followed up to ten hops. */
  deref(node: unknown): unknown {
    let current = node;
    for (let hops = 0; hops < 10; hops += 1) {
      const ref = (current as { $ref?: unknown } | undefined)?.$ref;
      if (typeof ref !== 'string' || !ref.startsWith('#/')) return current;
      current = this.at(ref.slice(1)).node;
    }
    throw new Error('reference loop');
  }

  private operationPointer(op: Declared) {
    return `/paths/${escapePointer(op.template)}/${op.method.toLowerCase()}`;
  }

  private parameters(op: Declared): Parameter[] {
    const result: Parameter[] = [];
    const base = this.operationPointer(op);
    const pathBase = `/paths/${escapePointer(op.template)}`;
    for (const owner of [pathBase, base]) {
      const list = (this.at(`${owner}/parameters`).node as unknown[] | undefined) ?? [];
      list.forEach((_, index) => {
        const resolved = this.at(`${owner}/parameters/${index}`);
        const node = resolved.node as Json;
        result.push({
          name: String(node.name),
          in: String(node.in),
          required: node.required === true,
          schemaPointer: node.schema ? this.at(`${resolved.pointer}/schema`).pointer : undefined,
        });
      });
    }
    return result;
  }

  private validateAt(pointer: string, value: unknown): string | undefined {
    const validate = this.ajv.compile({ $ref: `${this.id}#${pointer}` });
    return validate(value) ? undefined : this.ajv.errorsText(validate.errors);
  }

  private paramIssues(op: Declared, request: RecordedRequest): string[] {
    const issues: string[] = [];
    const params = this.parameters(op);
    const query = request.url.searchParams;
    const names = new Set(params.filter((p) => p.in === 'query').map((p) => p.name));
    for (const name of new Set(query.keys())) {
      if (!names.has(name)) issues.push(`query parameter "${name}" is not declared`);
    }
    for (const p of params) {
      if (p.in === 'query') issues.push(...this.queryIssues(p, query));
      if (p.in === 'header') issues.push(...this.headerIssues(p, request.headers));
    }
    issues.push(...this.undeclaredHeaders(params, request.headers));
    issues.push(...this.pathValueIssues(op, params, request.url.pathname));
    return issues;
  }

  private queryIssues(p: Parameter, query: URLSearchParams): string[] {
    const values = query.getAll(p.name);
    if (values.length === 0)
      return p.required ? [`required query parameter "${p.name}" is missing`] : [];
    if (!p.schemaPointer) return [];
    return values.flatMap((raw) => this.valueIssue(`query "${p.name}"`, p.schemaPointer!, raw));
  }

  private headerIssues(p: Parameter, headers: Record<string, string>): string[] {
    const sent = headers[p.name.toLowerCase()];
    if (sent === undefined) return p.required ? [`required header "${p.name}" is missing`] : [];
    return p.schemaPointer ? this.valueIssue(`header "${p.name}"`, p.schemaPointer, sent) : [];
  }

  /** A value that travelled as text, read as the schema's type before it is checked. */
  private valueIssue(what: string, pointer: string, raw: string): string[] {
    const schema = this.at(pointer).node as Json;
    let value: unknown = raw;
    if (schema.type === 'integer' || schema.type === 'number') value = Number(raw);
    if (schema.type === 'boolean') value = raw === 'true' ? true : raw === 'false' ? false : raw;
    const problem = this.validateAt(pointer, value);
    return problem ? [`${what} = ${JSON.stringify(raw)}: ${problem}`] : [];
  }

  /** A custom header the BFF sends that the operation does not list. */
  private undeclaredHeaders(params: Parameter[], headers: Record<string, string>): string[] {
    const declared = new Set(
      params.filter((p) => p.in === 'header').map((p) => p.name.toLowerCase()),
    );
    return Object.keys(headers)
      .filter((name) => !TRANSPORT_HEADERS.has(name) && !declared.has(name))
      .map((name) => `header "${name}" is not declared`);
  }

  private pathValueIssues(op: Declared, params: Parameter[], pathname: string): string[] {
    const names = [...op.template.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!);
    const found = templateRegex(op.template).exec(pathname);
    const issues: string[] = [];
    for (const [index, name] of names.entries()) {
      const param = params.find((p) => p.in === 'path' && p.name === name);
      if (!param?.schemaPointer || found?.[index + 1] === undefined) continue;
      issues.push(
        ...this.valueIssue(
          `path {${name}}`,
          param.schemaPointer,
          decodeURIComponent(found[index + 1]!),
        ),
      );
    }
    return issues;
  }

  private securityIssues(op: Declared, request: RecordedRequest): string[] {
    const own = this.at(`${this.operationPointer(op)}/security`).node as Json[] | undefined;
    const requirements = own ?? (this.doc.security as Json[] | undefined) ?? [];
    if (requirements.length === 0 || requirements.some((r) => Object.keys(r).length === 0))
      return [];
    const header = request.headers.authorization ?? '';
    return header.toLowerCase().startsWith('bearer ') ? [] : ['the operation needs a bearer token'];
  }

  private bodyIssues(op: Declared, request: RecordedRequest): string[] {
    const body = this.at(`${this.operationPointer(op)}/requestBody`);
    const declared = body.node as
      { required?: boolean; content?: Record<string, unknown> } | undefined;
    if (!declared) {
      return request.body === undefined ? [] : ['a body is sent but the operation declares none'];
    }
    if (request.body === undefined) {
      return declared.required ? ['the request body is required and missing'] : [];
    }
    const type = (request.headers['content-type'] ?? '').split(';')[0]!.trim();
    const content = Object.keys(declared.content ?? {});
    if (!content.includes(type))
      return [`content type "${type}" is not one of ${content.join(', ')}`];
    return this.schemaBodyIssues(body.pointer, type, request.body);
  }

  private schemaBodyIssues(bodyPointer: string, type: string, text: string): string[] {
    const schemaNode = (this.at(`${bodyPointer}/content/${escapePointer(type)}`).node as Json)
      .schema;
    if (!schemaNode) return [];
    const pointer = this.at(`${bodyPointer}/content/${escapePointer(type)}/schema`).pointer;
    const value = isJson(type)
      ? (JSON.parse(text) as unknown)
      : Object.fromEntries(new URLSearchParams(text));
    const problem = this.validateAt(pointer, value);
    return problem ? [`request body: ${problem}`] : [];
  }

  /** What is wrong with a request, as plain sentences; empty when the contract allows it. */
  requestIssues(request: RecordedRequest): { operation: Declared | undefined; issues: string[] } {
    const operation = this.find(request.method, request.url.pathname);
    if (!operation) {
      return {
        operation,
        issues: [`${request.method} ${request.url.pathname} is not declared in ${this.file}`],
      };
    }
    const issues = [
      ...this.paramIssues(operation, request),
      ...this.securityIssues(operation, request),
      ...this.bodyIssues(operation, request),
    ];
    return { operation, issues };
  }

  /** The properties of a schema with its `allOf` parts and its first non-null `oneOf`/`anyOf` alternative folded in. */
  private flatten(node: unknown): Flat {
    const schema = (this.deref(node) ?? {}) as Json;
    const flat: Flat = {
      properties: { ...((schema.properties as Json | undefined) ?? {}) },
      required: new Set((schema.required as string[] | undefined) ?? []),
      open:
        schema.type === undefined &&
        schema.properties === undefined &&
        !schema.allOf &&
        !schema.oneOf &&
        !schema.anyOf,
    };
    const parts = [
      ...((schema.allOf as unknown[] | undefined) ?? []),
      ...((schema.oneOf ?? schema.anyOf)
        ? [this.firstObject((schema.oneOf ?? schema.anyOf) as unknown[])]
        : []),
    ];
    for (const part of parts) {
      const inner = this.flatten(part);
      Object.assign(flat.properties, inner.properties);
      for (const name of inner.required) flat.required.add(name);
      flat.open ||= inner.open;
    }
    return flat;
  }

  private firstObject(options: unknown[]): unknown {
    return options.find((o) => (this.deref(o) as Json | undefined)?.type !== 'null') ?? options[0];
  }

  /** `required`, `nullable`, `optional` or `undeclared` for `path` in the answer schema; `[]` as a segment is an array item. */
  propertyState(op: Declared, status: number, path: string[]): PropertyState {
    const pointers = this.schemaPointers(op, status) ?? [];
    let node: unknown = pointers[0] ? { $ref: `#${pointers[0]}` } : {};
    let state: PropertyState = 'required';
    for (const segment of path) {
      const schema = (this.deref(node) ?? {}) as Json;
      if (segment === '[]') {
        node = schema.items ?? {};
        continue;
      }
      const flat = this.flatten(node);
      if (!(segment in flat.properties)) return 'undeclared';
      if (!flat.required.has(segment) && state === 'required') state = 'optional';
      node = flat.properties[segment];
      const type = (this.deref(node) as Json | undefined)?.type;
      if (Array.isArray(type) && type.includes('null') && state === 'required') state = 'nullable';
    }
    return state;
  }

  /** Every schema `node` stands for at once: itself, its `allOf` parts and each `oneOf`/`anyOf` alternative. */
  private parts(node: unknown): Json[] {
    const schema = (this.deref(node) ?? {}) as Json;
    const more = [schema.allOf, schema.oneOf, schema.anyOf].flatMap((list) =>
      ((list as unknown[] | undefined) ?? []).flatMap((part) => this.parts(part)),
    );
    return [schema, ...more];
  }

  /** The fields of `value` that no schema of `nodes` names, as dotted paths; an open object (a map, `{}`) names all. */
  private strangers(nodes: unknown[], value: unknown, at: string): string[] {
    const schemas = nodes.flatMap((node) => this.parts(node));
    if (Array.isArray(value)) {
      const items = schemas.flatMap((s) => (s.items ? [s.items] : []));
      return items.length === 0 ? [] : value.flatMap((v) => this.strangers(items, v, `${at}[]`));
    }
    if (typeof value !== 'object' || value === null) return [];
    const maps = schemas.flatMap((s) => (s.additionalProperties ? [s.additionalProperties] : []));
    const named = schemas.flatMap((s) => (s.properties ? [s.properties as Json] : []));
    if (named.length === 0 && maps.length === 0) return [];
    return Object.entries(value).flatMap(([name, inner]) => {
      const path = at ? `${at}.${name}` : name;
      const own = named.flatMap((p) => (name in p ? [p[name]] : []));
      if (own.length === 0 && maps.length === 0) return [path];
      const next = own.length > 0 ? own : maps.filter((m) => m !== true);
      return this.strangers(next, inner, path);
    });
  }

  /** The fields of an answer the contract does not name (`items[].data.kind`): the service never sends them. */
  undeclaredFields(op: Declared, status: number, body: unknown): string[] {
    const nodes = (this.schemaPointers(op, status) ?? []).map((p) => ({ $ref: `#${p}` }));
    return nodes.length === 0 ? [] : [...new Set(this.strangers(nodes, body, ''))];
  }

  /** Statuses an operation declares, `default` included. */
  declaredStatuses(op: Declared): string[] {
    const node = this.at(`${this.operationPointer(op)}/responses`).node as Json | undefined;
    return Object.keys(node ?? {});
  }

  private responsePointer(op: Declared, status: number): string | undefined {
    const listed = this.declaredStatuses(op);
    const key = listed.includes(String(status))
      ? String(status)
      : listed.includes('default')
        ? 'default'
        : undefined;
    return key ? this.at(`${this.operationPointer(op)}/responses/${key}`).pointer : undefined;
  }

  /** The JSON schema pointers of the answer's content types (several when the operation lists several). */
  schemaPointers(op: Declared, status: number): string[] | undefined {
    const pointer = this.responsePointer(op, status);
    if (!pointer) return undefined;
    const content = (this.at(pointer).node as { content?: Record<string, { schema?: unknown }> })
      .content;
    return Object.entries(content ?? {})
      .filter(([type, entry]) => isJson(type) && entry.schema)
      .map(([type]) => this.at(`${pointer}/content/${escapePointer(type)}/schema`).pointer);
  }

  /** The content types the contract lists for an answer. */
  contentTypes(op: Declared, status: number): string[] {
    const pointer = this.responsePointer(op, status);
    const content = pointer ? (this.at(pointer).node as { content?: Json }).content : undefined;
    return Object.keys(content ?? {});
  }

  /** What is wrong with an answer the BFF is fed: undeclared status, or a body no declared schema allows. */
  responseIssues(op: Declared, status: number, body: unknown): string[] {
    if (!this.responsePointer(op, status)) {
      return [`${op.method} ${op.template} does not declare status ${status}`];
    }
    const types = this.contentTypes(op, status);
    if (types.length === 0) {
      return body === undefined ? [] : [`status ${status} has no body in the contract`];
    }
    const pointers = this.schemaPointers(op, status) ?? [];
    if (pointers.length === 0) return [];
    const problems = pointers.map((pointer) => this.validateAt(pointer, body));
    return problems.some((p) => p === undefined) ? [] : [`status ${status} body: ${problems[0]}`];
  }
}

/** How the contract describes a property the BFF reads from an answer. */
export type PropertyState = 'required' | 'nullable' | 'optional' | 'undeclared';

interface Flat {
  properties: Record<string, unknown>;
  required: Set<string>;
  open: boolean;
}

const contracts = new Map<string, ServiceContract>();

/** One parsed contract per file for the whole test run; always read from disk at run time. */
export function contractFile(file: string): ServiceContract {
  let found = contracts.get(file);
  if (!found) {
    found = new ServiceContract(file);
    contracts.set(file, found);
  }
  return found;
}
