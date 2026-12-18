// F02: OpenAPI schemas to Kotlin data classes, for the typed service clients (scripts/contract-clients.mjs).
// One class per object schema the called operations reach; everything else becomes a Kotlin type in place:
//   string → String (date → LocalDate, date-time → Instant, uuid → UUID; an enum stays a String, so a value added to an
//   open list does not break a reader), integer → Int (int64 → Long), number → BigDecimal (money is decimal),
//   boolean → Boolean, array → List, a map (`additionalProperties`) → Map<String, V>, a free object → Map<String, Any?>,
//   oneOf/anyOf of one type and null → that type nullable, any other oneOf/anyOf → Any.
// A property is non-null only when it is required and its schema does not allow null; the others are `T? = null`.

const KEYWORDS = new Set(
  'as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while'.split(
    ' ',
  ),
);

const IMPORTS = {
  LocalDate: 'java.time.LocalDate',
  Instant: 'java.time.Instant',
  UUID: 'java.util.UUID',
  BigDecimal: 'java.math.BigDecimal',
};

/** `get-deadlines`, `get_deadlines`, `getDeadlines` → `GetDeadlines`. */
export function pascal(text) {
  return String(text)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
}

/** A Kotlin identifier for a JSON name: as is when it can be one, camel case otherwise, keywords in backticks. */
export function identifier(name) {
  const plain = /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)
    ? name
    : pascal(name).replace(/^./, (c) => c.toLowerCase());
  const safe = /^[0-9]/.test(plain) ? `n${plain}` : plain;
  return KEYWORDS.has(safe) ? `\`${safe}\`` : safe;
}

function refName(ref) {
  if (!ref.startsWith('#/components/schemas/')) throw new Error(`unsupported $ref ${ref}`);
  return ref.slice('#/components/schemas/'.length);
}

function typeList(schema) {
  if (Array.isArray(schema.type)) return schema.type;
  return schema.type ? [schema.type] : [];
}

/** True when the schema itself allows null (`type: [x, null]`, `nullable`, or a oneOf/anyOf with a null branch). */
function allowsNull(doc, schema) {
  if (!schema) return true;
  if (schema.$ref) return allowsNull(doc, doc.components.schemas[refName(schema.$ref)]);
  if (schema.nullable === true || typeList(schema).includes('null')) return true;
  const branches = schema.oneOf ?? schema.anyOf;
  return (
    Array.isArray(branches) && branches.some((b) => typeList(b).includes('null') && !b.properties)
  );
}

function isObjectSchema(schema, doc) {
  if (schema.allOf) return !doc || Object.keys(flatten(doc, schema).properties).length > 0;
  const types = typeList(schema).filter((t) => t !== 'null');
  return (types.includes('object') || (!types.length && schema.properties)) && !!schema.properties;
}

/** The properties and required names of an object schema, allOf parts merged in order (later parts win). */
export function flatten(doc, schema) {
  if (schema.$ref) return flatten(doc, doc.components.schemas[refName(schema.$ref)]);
  const properties = {};
  const required = new Set();
  for (const part of schema.allOf ?? []) {
    const inner = flatten(doc, part);
    Object.assign(properties, inner.properties);
    inner.required.forEach((r) => required.add(r));
  }
  Object.assign(properties, schema.properties ?? {});
  (schema.required ?? []).forEach((r) => required.add(r));
  return { properties, required };
}

function scalarType(schema) {
  const type = typeList(schema).find((t) => t !== 'null');
  if (type === 'integer') return schema.format === 'int64' ? 'Long' : 'Int';
  if (type === 'number') return 'BigDecimal';
  if (type === 'boolean') return 'Boolean';
  if (type !== 'string') return null;
  if (schema.format === 'date') return 'LocalDate';
  if (schema.format === 'date-time') return 'Instant';
  if (schema.format === 'uuid') return 'UUID';
  if (schema.format === 'binary') return 'ByteArray';
  return 'String';
}

/**
 * Collects the classes of one contract. `typeOf(schema, hint)` returns the Kotlin type of a schema (without `?`) and
 * registers the classes it needs; `classes` maps a class name to `{ name, source, schema }`.
 */
export class KotlinModel {
  constructor(doc, contractFile) {
    this.doc = doc;
    this.contractFile = contractFile;
    this.classes = new Map();
    this.imports = new Set();
  }

  /** Kotlin type of [schema]; [hint] names an inline object class. */
  typeOf(schema, hint) {
    if (!schema || schema === true) return 'Any';
    if (schema.$ref) return this.refType(refName(schema.$ref));
    const branches = schema.oneOf ?? schema.anyOf;
    if (branches) return this.branchType(branches, hint);
    if (isObjectSchema(schema, this.doc)) return this.register(hint, schema, hint);
    if (schema.allOf) return this.allOfType(schema, hint);
    const types = typeList(schema).filter((t) => t !== 'null');
    if (types.includes('array')) return `List<${this.typeOf(schema.items, `${hint}Item`)}>`;
    if (types.includes('object') || (!types.length && schema.additionalProperties))
      return this.mapType(schema, hint);
    const scalar = scalarType(schema);
    if (scalar) {
      if (IMPORTS[scalar]) this.imports.add(IMPORTS[scalar]);
      return scalar;
    }
    return 'Any';
  }

  refType(name) {
    const target = this.doc.components.schemas[name];
    if (!target) throw new Error(`${this.contractFile}: no schema ${name}`);
    return isObjectSchema(target, this.doc)
      ? this.register(pascal(name), target, name)
      : this.typeOf(target, pascal(name));
  }

  /** An allOf that adds no properties (a map or free object wrapped for a description): its one part, else a free map. */
  allOfType(schema, hint) {
    return schema.allOf.length === 1 ? this.typeOf(schema.allOf[0], hint) : 'Map<String, Any?>';
  }

  branchType(branches, hint) {
    const real = branches.filter((b) => !(typeList(b).length === 1 && typeList(b)[0] === 'null'));
    return real.length === 1 ? this.typeOf(real[0], hint) : 'Any';
  }

  mapType(schema, hint) {
    const extra = schema.additionalProperties;
    if (extra && typeof extra === 'object')
      return `Map<String, ${this.nullable(extra, `${hint}Value`)}>`;
    return 'Map<String, Any?>';
  }

  /** The type of a value that may be null in the contract. */
  nullable(schema, hint) {
    const type = this.typeOf(schema, hint);
    return allowsNull(this.doc, schema) || type === 'Any' ? `${type}?` : type;
  }

  register(name, schema, sourceName) {
    const existing = this.classes.get(name);
    if (existing) {
      if (existing.schema !== schema)
        throw new Error(`${this.contractFile}: two schemas would be the class ${name}`);
      return name;
    }
    const entry = { name, schema, source: sourceName, contract: this.contractFile, properties: [] };
    this.classes.set(name, entry);
    const { properties, required } = flatten(this.doc, schema);
    for (const [json, prop] of Object.entries(properties)) {
      const hint = `${name}${pascal(json)}`;
      const type = this.typeOf(prop, hint);
      const optional = !required.has(json) || allowsNull(this.doc, prop) || type === 'Any';
      entry.properties.push({
        json,
        kotlin: identifier(json),
        type,
        optional,
        required: required.has(json),
      });
    }
    return name;
  }
}

/** The text of one data class file. */
export function renderClass(entry, pkg, header) {
  const imports = new Set(['com.fasterxml.jackson.annotation.JsonIgnoreProperties']);
  const needs = entry.properties.map((p) => p.type).join(' ');
  for (const [simple, full] of Object.entries(IMPORTS))
    if (new RegExp(`\\b${simple}\\b`).test(needs)) imports.add(full);
  const renamed = entry.properties.some((p) => p.kotlin.replaceAll('`', '') !== p.json);
  if (renamed) imports.add('com.fasterxml.jackson.annotation.JsonProperty');
  const lines = [
    header,
    `package ${pkg}`,
    '',
    ...sortImports([...imports]).map((i) => `import ${i}`),
    '',
  ];
  const from = entry.source === entry.name ? `\`${entry.source}\`` : `\`${entry.source}\` (inline)`;
  lines.push(
    `/** ${from} of contracts/openapi/${entry.contract}: a shape the service answers or accepts. */`,
  );
  lines.push('@JsonIgnoreProperties(ignoreUnknown = true)', `data class ${entry.name}(`);
  for (const p of entry.properties) {
    const annotation =
      p.kotlin.replaceAll('`', '') !== p.json ? `@param:JsonProperty("${p.json}") ` : '';
    const type = p.optional ? `${p.type}?` : p.type;
    const fallback = p.optional && !p.required ? ' = null' : '';
    lines.push(`    ${annotation}val ${p.kotlin}: ${type}${fallback},`);
  }
  lines.push(')', '');
  return lines.join('\n');
}

/** ktlint's import order (ktlint_official): everything else, then java, javax, kotlin; each group sorted. */
export function sortImports(imports) {
  return [...imports].sort(
    (a, b) => importGroup(a) - importGroup(b) || (a < b ? -1 : a > b ? 1 : 0),
  );
}

function importGroup(name) {
  if (name.startsWith('java.')) return 1;
  if (name.startsWith('javax.')) return 2;
  return name.startsWith('kotlin.') ? 3 : 0;
}
