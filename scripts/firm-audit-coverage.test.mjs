// AF04: every audit entry of a firm service names the firm as well as the member. The decision records
// (`audit.decision.v1`) take `firmId` from the decided resource (`Resource.firm`) and `subject` / `actor` from the
// token, so this test inspects each firm service's audit inputs in the source:
//   - every `Resource(...)` a firm service builds names the firm (`firm =`), or is a workspace resource of the personal
//     tier (`workspace =`), never neither;
//   - every `ResourceOwnerLoader` of a firm service answers `firmOfMissing`, so the refusal of a record that does not
//     exist (decided before any record is loaded) names the caller's active firm too;
//   - document-service's firm files (Python) build every `Resource(...)` with `firm=`.
// Firm services are found, not listed: a Kotlin service whose main sources keep the access projection
// (`AccessProjection(`). The runtime side is in practice-service's FirmAuditTest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function filesUnder(dir, suffix) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path, suffix));
    else if (name.endsWith(suffix)) out.push(path);
  }
  return out;
}

/** Source without comments (line and block), so a KDoc mentioning `Resource(` does not count. */
function code(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** The argument text of every call to [name] (balanced parentheses), e.g. `Resource(` but not `OwnedResource(`. */
export function callsOf(text, name) {
  const calls = [];
  const pattern = new RegExp(`(^|[^A-Za-z0-9_.])${name}\\(`, 'g');
  let match;
  while ((match = pattern.exec(text)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === '(') depth += 1;
      else if (text[i] === ')') depth -= 1;
      i += 1;
    }
    calls.push(text.slice(start, i - 1));
  }
  return calls;
}

export function firmServices(root = ROOT) {
  const services = join(root, 'services');
  return readdirSync(services)
    .filter((name) => existsSync(join(services, name, 'src', 'main', 'kotlin')))
    .filter((name) =>
      filesUnder(join(services, name, 'src', 'main', 'kotlin'), '.kt').some((f) =>
        code(readFileSync(f, 'utf8')).includes('AccessProjection('),
      ),
    )
    .sort();
}

test('the firm services are found from their sources', () => {
  const found = firmServices();
  for (const name of [
    'practice-service',
    'work-service',
    'conversation-service',
    'compliance-service',
    'billing-service',
  ]) {
    assert.ok(found.includes(name), `${name} keeps the access projection but was not found`);
  }
});

/** The `Resource(...)` calls of [file] that name neither a firm nor a workspace. */
function withoutFirm(file) {
  return callsOf(code(readFileSync(file, 'utf8')), 'Resource')
    .filter((args) => !/\bfirm\s*=/.test(args) && !/\bworkspace\s*=/.test(args))
    .map((args) => `${relative(ROOT, file)}: Resource(${args.replace(/\s+/g, ' ').slice(0, 80)})`);
}

test('every resource a firm service decides on names the firm (or is a personal workspace)', () => {
  const missing = firmServices().flatMap((service) =>
    filesUnder(join(ROOT, 'services', service, 'src', 'main', 'kotlin'), '.kt').flatMap(
      withoutFirm,
    ),
  );
  assert.deepEqual(missing, [], 'decision records of these resources would carry no firmId');
});

test('every record loader of a firm service names the firm of a record it did not find', () => {
  const missing = [];
  for (const service of firmServices()) {
    for (const file of filesUnder(
      join(ROOT, 'services', service, 'src', 'main', 'kotlin'),
      '.kt',
    )) {
      const text = code(readFileSync(file, 'utf8'));
      if (
        /\)\s*:\s*ResourceOwnerLoader\s*\{/.test(text) &&
        !/override fun firmOfMissing\(/.test(text)
      ) {
        missing.push(relative(ROOT, file));
      }
    }
  }
  assert.deepEqual(
    missing,
    [],
    'these loaders leave the firm out of the refusal of a missing record',
  );
});

test("document-service's firm files decide on resources that name the firm", () => {
  const dir = join(ROOT, 'services', 'document-service', 'src', 'docscan', 'firm');
  const files = filesUnder(dir, '.py');
  assert.ok(files.length > 0, 'no firm files module found');
  const missing = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8').replace(/#.*$/gm, '');
    for (const args of callsOf(text, 'Resource')) {
      if (!/\bfirm\s*=/.test(args))
        missing.push(`${relative(ROOT, file)}: Resource(${args.slice(0, 80)})`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the call finder reads nested calls and skips longer names', () => {
  const calls = callsOf('val r = OwnedResource(Resource(a, f(b), firm = c))', 'Resource');
  assert.deepEqual(calls, ['a, f(b), firm = c']);
});
