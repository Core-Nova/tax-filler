// Documentation check (docs/engineering/code-guidelines.md, section 5). Fails when
//   1. a README.md or SKILL.md anywhere in the repository is not linked directly from docs/README.md, or
//   2. a relative markdown link in any of those documents (or in docs/README.md) points to a missing file,
//   3. a folder under apps/, services/, libs/, packages/ or jurisdictions/ has no type in
//      docs/engineering/service-types.yaml, an entry there points to a missing folder, or its type is unknown (CE02).
// Usage: node scripts/check-docs.mjs      (pnpm docs:check)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRS = new Set([
  'node_modules',
  '.venv',
  'build',
  '.gradle',
  '.expo',
  'playwright-report',
  'test-results',
  'site-packages',
  '.git',
  '.claude',
  'dist',
  '.pytest_cache',
]);
const DOC_NAMES = new Set(['README.md', 'SKILL.md']);
const INDEX = join('docs', 'README.md');
const TYPES_FILE = 'docs/engineering/service-types.yaml';
const TYPED_PARENTS = ['apps', 'services', 'libs', 'packages', 'jurisdictions'];

/** Collects README.md and SKILL.md files below dir into found, as root-relative paths. */
function collectDocs(root, dir, found) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectDocs(root, full, found);
    else if (DOC_NAMES.has(entry)) found.push(relative(root, full).split(sep).join('/'));
  }
}

/** Finds every README.md and SKILL.md under root, as root-relative paths with `/` separators. */
export function findDocs(root) {
  const found = [];
  collectDocs(root, root, found);
  return found.sort();
}

/** Relative link targets of a markdown text, without anchors; code blocks and spans are ignored. */
export function linkTargets(markdown) {
  const text = markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const targets = [];
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1].split('#')[0];
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    targets.push(decodeURI(target));
  }
  return targets;
}

/** Reads service-types.yaml: the list under `types:` and the `folder: type` lines under `folders:`. */
export function parseTypes(text) {
  const types = [];
  const folders = new Map();
  let section = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '').replace(/^#.*$/, '');
    if (!line.trim()) continue;
    if (/^\S/.test(line)) {
      section = line.trim().replace(/:$/, '');
      continue;
    }
    const item = line.trim();
    if (section === 'types' && item.startsWith('- ')) types.push(item.slice(2).trim());
    else if (section === 'folders') {
      const at = item.indexOf(': ');
      if (at > 0) folders.set(item.slice(0, at).trim(), item.slice(at + 2).trim());
    }
  }
  return { types, folders };
}

/** Lists the typed folders that exist under root, as `parent/name`. */
function typedFolders(root) {
  const actual = new Set();
  for (const parent of TYPED_PARENTS) {
    const dir = join(root, parent);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir)) {
      if (!SKIP_DIRS.has(entry) && statSync(join(dir, entry)).isDirectory()) {
        actual.add(`${parent}/${entry}`);
      }
    }
  }
  return actual;
}

/** Problems with the folder types: untyped folders, entries without a folder, unknown types. */
export function checkTypes(root) {
  const file = join(root, TYPES_FILE);
  if (!existsSync(file)) return [`${TYPES_FILE} does not exist`];
  const { types, folders } = parseTypes(readFileSync(file, 'utf8'));
  const problems = [];
  const actual = typedFolders(root);
  actual.add('scripts'); // one entry for the whole scripts/ folder
  for (const folder of [...actual].sort()) {
    if (!folders.has(folder) && existsSync(join(root, folder))) {
      problems.push(`${folder} has no type in ${TYPES_FILE}`);
    }
  }
  for (const [folder, type] of folders) {
    if (!actual.has(folder) || !existsSync(join(root, folder))) {
      problems.push(`${TYPES_FILE}: ${folder} is not a folder`);
    }
    if (!types.includes(type)) problems.push(`${TYPES_FILE}: ${folder} has unknown type "${type}"`);
  }
  return problems;
}

/** Checks the repository at root and returns a list of problems (empty when all is well). */
export function checkDocs(root) {
  const problems = [];
  const indexPath = join(root, INDEX);
  if (!existsSync(indexPath)) return [`${INDEX} does not exist`];

  const docs = findDocs(root);
  const linked = new Set(
    linkTargets(readFileSync(indexPath, 'utf8')).map((t) =>
      relative(root, resolve(dirname(indexPath), t))
        .split(sep)
        .join('/'),
    ),
  );

  for (const doc of docs) {
    if (doc !== 'docs/README.md' && !linked.has(doc)) {
      problems.push(`${doc} is not linked from docs/README.md`);
    }
  }
  for (const doc of new Set([...docs, 'docs/README.md'])) {
    const file = join(root, doc);
    for (const target of linkTargets(readFileSync(file, 'utf8'))) {
      if (!existsSync(resolve(dirname(file), target))) {
        problems.push(`${doc}: broken link to ${target}`);
      }
    }
  }
  problems.push(...checkTypes(root));
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = checkDocs(root);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error(`docs:check failed: ${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log(`docs:check ok: ${findDocs(root).length} documents linked from docs/README.md`);
}
