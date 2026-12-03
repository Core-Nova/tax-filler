// Reads the HTTP endpoints of Spring controllers from Kotlin source text, with what each declares about access:
// `@Requires(...)`, `@DecidedInService(...)` or `@NoPermission(...)` (libs/security authz). Used by the contract
// check (scripts/check-contracts.mjs) to compare the controllers with `x-permission` in contracts/openapi.
//
// A small scanner, not a Kotlin parser. What it understands:
// - comments (line, nested block), string literals (plain, raw, `${...}` templates) and char literals are masked
//   before keywords are looked for, so an annotation in a KDoc or a string is ignored;
// - a controller is served under `/v1` (libs/web `ApiVersionConfigurer`) unless it carries `@Unversioned`;
// - a class annotated `@RestController` or `@Controller` opens a controller; its own `@RequestMapping` path is the
//   prefix of every method in it; any other class declaration (`class`, `data class`, `enum class`, not `::class`)
//   ends it;
// - a `fun` preceded by `@GetMapping`, `@PostMapping`, `@PutMapping`, `@DeleteMapping`, `@PatchMapping` or
//   `@RequestMapping(method = [RequestMethod.X])` is an endpoint; annotations may be qualified or span lines.
// Limits (reported as problems, never guessed): paths and permission keys must be string literals, not constants;
// a `@RequestMapping` on a method needs `method = [...]`. Not understood: a controller nested inside another class
// after a non-controller class declaration in the same body, functional routing (`RouterFunction`), endpoints
// added by frameworks (actuator, Spring Authorization Server, Spring Security form login).

const VERBS = {
  GetMapping: 'GET',
  PostMapping: 'POST',
  PutMapping: 'PUT',
  DeleteMapping: 'DELETE',
  PatchMapping: 'PATCH',
};
const CONTROLLERS = new Set(['RestController', 'Controller']);
/** The prefix libs/web puts in front of every controller not marked `@Unversioned` (PV14). */
export const API_PREFIX = '/v1';
const ACCESS = { Requires: 'requires', DecidedInService: 'decided', NoPermission: 'none' };
const TOKEN = /@(?:[A-Za-z]+:)?([A-Za-z_][\w.]*)|(::\s*)?\bclass\b|\bfun\b/g;

/** One step in code: comments are blanked in both copies, strings and chars start their own state. */
function stepCode(src, i, out) {
  const two = src.slice(i, i + 2);
  if (two === '//') return blankUntil(src, i, out, src.indexOf('\n', i), 0);
  if (two === '/*') return blankBlockComment(src, i, out);
  if (src.startsWith('"""', i)) {
    out.stack.push({ kind: 'raw' });
    return i + 3;
  }
  if (src[i] === '"') {
    out.stack.push({ kind: 'str' });
    return i + 1;
  }
  if (src[i] === "'") return blankChar(src, i, out);
  const top = out.stack[out.stack.length - 1];
  if (top.kind === 'tmpl' && src[i] === '{') top.depth += 1;
  if (top.kind === 'tmpl' && src[i] === '}') {
    if (top.depth === 0) out.stack.pop();
    else top.depth -= 1;
  }
  return i + 1;
}

/** One step inside a string literal: contents are blanked in the skeleton; `${` opens a template expression. */
function stepString(src, i, out, raw) {
  if (src.startsWith('${', i)) {
    out.stack.push({ kind: 'tmpl', depth: 0 });
    return i + 2;
  }
  if (raw && src.startsWith('"""', i)) {
    out.stack.pop();
    return i + 3;
  }
  if (!raw && src[i] === '"') {
    out.stack.pop();
    return i + 1;
  }
  const width = !raw && src[i] === '\\' ? 2 : 1;
  for (let k = i; k < i + width && k < src.length; k += 1) {
    if (src[k] !== '\n') out.skel[k] = ' ';
  }
  return i + width;
}

/** Blanks [from, to) in both copies (keeping newlines); `to` < 0 means the end of the text. */
function blankUntil(src, from, out, to, extra) {
  const end = to < 0 ? src.length : to + extra;
  for (let k = from; k < end; k += 1) {
    if (src[k] === '\n') continue;
    out.code[k] = ' ';
    out.skel[k] = ' ';
  }
  return end;
}

/** Blanks a block comment, which nests in Kotlin. */
function blankBlockComment(src, start, out) {
  let depth = 0;
  let i = start;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    depth += two === '/*' ? 1 : two === '*/' ? -1 : 0;
    i += two === '/*' || two === '*/' ? 2 : 1;
    if (depth === 0) break;
  }
  return blankUntil(src, start, out, i, 0);
}

/** Blanks a char literal ('a', '\'', 'A') in the skeleton. */
function blankChar(src, start, out) {
  let i = start + 1;
  while (i < src.length && src[i] !== "'" && src[i] !== '\n') i += src[i] === '\\' ? 2 : 1;
  for (let k = start; k <= i && k < src.length; k += 1) out.skel[k] = ' ';
  return i + 1;
}

/**
 * Two copies of the source with the same offsets: `code` without comments, `skel` also without string contents
 * (the quotes stay), so keywords and brackets are looked for in `skel` and literal values read from `code`.
 */
export function maskKotlin(src) {
  const out = { code: src.split(''), skel: src.split(''), stack: [{ kind: 'code' }] };
  let i = 0;
  while (i < src.length) {
    const kind = out.stack[out.stack.length - 1].kind;
    i =
      kind === 'str' || kind === 'raw'
        ? stepString(src, i, out, kind === 'raw')
        : stepCode(src, i, out);
  }
  return { code: out.code.join(''), skel: out.skel.join('') };
}

/** Index just after the `)` that closes the `(` at `open`, read on the skeleton. */
function closeParen(skel, open) {
  let depth = 0;
  for (let i = open; i < skel.length; i += 1) {
    if (skel[i] === '(') depth += 1;
    if (skel[i] === ')') depth -= 1;
    if (depth === 0) return i + 1;
  }
  return skel.length;
}

/** Top-level arguments of an annotation's argument text (between the parentheses), split on commas. */
export function splitArgs(text, skel) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < skel.length; i += 1) {
    if ('([{'.includes(skel[i])) depth += 1;
    if (')]}'.includes(skel[i])) depth -= 1;
    if (skel[i] === ',' && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from));
  return parts.map((p) => p.trim()).filter((p) => p !== '');
}

/** The string literals of one argument value, or null when the value is not made of string literals only. */
export function literals(value) {
  const found = [...value.matchAll(/"((?:[^"\\$]|\\.)*)"/g)].map((m) => m[1]);
  const rest = value.replace(/"((?:[^"\\$]|\\.)*)"/g, '').replace(/[[\],\s]/g, '');
  return rest === '' || rest === 'arrayOf()' || /^arrayOf\(+\)+$/.test(rest) ? found : null;
}

/** Positional arguments and named arguments of an annotation. */
function readArgs(annotation) {
  const positional = [];
  const named = {};
  for (const arg of annotation.args) {
    const m = /^([A-Za-z_]\w*)\s*=\s*([\s\S]*)$/.exec(arg);
    if (m) named[m[1]] = m[2];
    else positional.push(arg);
  }
  return { positional, named };
}

/** The values an annotation lists in its positional arguments or in one of `names`; null when one is not a literal. */
function listed(annotation, names) {
  const { positional, named } = readArgs(annotation);
  const values = [
    ...positional,
    ...names.filter((n) => named[n] !== undefined).map((n) => named[n]),
  ];
  const parsed = values.map(literals);
  return parsed.includes(null) ? null : parsed.flat();
}

/** HTTP method of a mapping annotation; null when it is not one, '?' when it cannot be told. */
function verbOf(annotation) {
  if (VERBS[annotation.name]) return VERBS[annotation.name];
  if (annotation.name !== 'RequestMapping') return null;
  const methods = [...annotation.args.join(',').matchAll(/RequestMethod\.([A-Z]+)/g)].map(
    (m) => m[1],
  );
  return methods.length === 1 ? methods[0] : '?';
}

/** Normal form of a path for matching: one leading slash, no trailing slash, every `{variable}` as `{}`. */
export function normalizePath(path) {
  const joined = `/${path}`.replace(/\/{2,}/g, '/').replace(/\{[^}]*\}/g, '{}');
  return joined.length > 1 ? joined.replace(/\/$/, '') : joined;
}

/** What the pending annotations of one `fun` declare about access. */
function accessOf(pending) {
  const declared = pending.filter((a) => ACCESS[a.name]);
  if (declared.length === 0) return { kind: 'missing', permissions: [] };
  if (declared.length > 1) return { kind: 'conflict', permissions: [] };
  const [annotation] = declared;
  const kind = ACCESS[annotation.name];
  if (kind === 'none') return { kind, permissions: [] };
  const permissions = listed(annotation, ['value']);
  return permissions === null ? { kind: 'unreadable', permissions: [] } : { kind, permissions };
}

/** Endpoint records for one `fun` with a mapping annotation in a controller. */
function endpointsOf(pending, controller, where) {
  const mapping = pending.find((a) => verbOf(a) !== null);
  if (!mapping) return [];
  const paths = listed(
    { args: readArgs(mapping).positional.slice(0, 1).concat(pathArgs(mapping)) },
    [],
  );
  const method = verbOf(mapping);
  const access = accessOf(pending);
  const own0 = controller.prefixes.length > 0 ? controller.prefixes : [''];
  const prefixes = controller.versioned ? own0.map((p) => `${API_PREFIX}/${p}`) : own0;
  if (paths === null)
    return [{ ...where, method, path: null, access, problem: 'path is not a string literal' }];
  const own = paths.length > 0 ? paths : [''];
  return prefixes.flatMap((prefix) =>
    own.map((p) => ({ ...where, method, path: normalizePath(`${prefix}/${p}`), access })),
  );
}

/** The `value =` or `path =` argument of a mapping annotation, as a list of one (or none). */
function pathArgs(mapping) {
  const { named } = readArgs(mapping);
  return ['value', 'path'].filter((n) => named[n] !== undefined).map((n) => named[n]);
}

/** Reads one annotation at the match: its simple name and the raw argument texts. */
function readAnnotation(masked, match) {
  const name = match[1].split('.').pop();
  let end = match.index + match[0].length;
  while (/\s/.test(masked.skel[end] ?? '') && masked.skel[end] !== '\n') end += 1;
  if (masked.skel[end] !== '(') return { name, args: [], end: match.index + match[0].length };
  const close = closeParen(masked.skel, end);
  const args = splitArgs(
    masked.code.slice(end + 1, close - 1),
    masked.skel.slice(end + 1, close - 1),
  );
  return { name, args, end: close };
}

/** Line number (1-based) of an offset. */
function lineAt(text, offset) {
  return text.slice(0, offset).split('\n').length;
}

/** A class token: opens a controller (with its `@RequestMapping` prefixes) or ends the current one. */
function controllerOf(pending) {
  if (!pending.some((a) => CONTROLLERS.has(a.name))) return null;
  const mapping = pending.find((a) => a.name === 'RequestMapping');
  const versioned = !pending.some((a) => a.name === 'Unversioned');
  if (!mapping) return { prefixes: [], versioned };
  const prefixes = listed(
    { args: readArgs(mapping).positional.slice(0, 1).concat(pathArgs(mapping)) },
    [],
  );
  return { prefixes: prefixes ?? ['?'], versioned };
}

/**
 * Every endpoint in one Kotlin file: `{file, line, method, path, access: {kind, permissions}}`, `path` normalised
 * (see normalizePath). `access.kind` is `requires`, `decided`, `none`, `missing` (nothing declared), `conflict`
 * (more than one declared) or `unreadable` (a key that is not a string literal); `problem` is set when the path
 * itself could not be read.
 */
export function kotlinEndpoints(src, file = '') {
  const masked = maskKotlin(src);
  const found = [];
  let pending = [];
  let controller = null;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(masked.skel); m !== null; m = TOKEN.exec(masked.skel)) {
    if (m[1]) {
      const annotation = readAnnotation(masked, m);
      pending.push(annotation);
      TOKEN.lastIndex = annotation.end;
      continue;
    }
    if (m[2] !== undefined) continue;
    if (m[0] === 'class') controller = controllerOf(pending);
    else if (controller)
      found.push(...endpointsOf(pending, controller, { file, line: lineAt(src, m.index) }));
    pending = [];
  }
  return found;
}
