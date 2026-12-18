// Fails when staged changes contain something that looks like a real secret.
// Development defaults are allowed only if they start with "dev-".
// Test files may use obviously fake credentials, so the assignment rule is skipped there.
// Usage: node scripts/check-secrets.mjs            (checks `git diff --cached`)
//        node scripts/check-secrets.mjs --stdin    (checks text piped in; used by the test)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const rules = [
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'AWS access key id', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: 'Stripe live key', re: /\b[sr]k_live_[A-Za-z0-9]{16,}\b/ },
  {
    name: 'JSON web token',
    re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  },
  {
    name: 'password or secret assignment',
    // key = value where the key name suggests a secret and the value is not a dev default,
    // a variable reference or a placeholder
    // ":-" covers shell defaults such as ${REDIS_PASSWORD:-dev-redis}
    // "$NAME" is a variable reference (the NATS server config reads passwords as `$NATS_PASSWORD_<USER>`)
    re: /(?:pass(?:word)?|secret|token|api[_-]?key|private[_-]?key)["']?\s*(?::-|[:=])\s*(["']?)(?!dev-|-|\$\{|\$[A-Z][A-Z0-9_]+\b|\{vault:|<|change[-_]?me|example|null|true|false|password\b|\s|["'])([^\s"',;}]{8,})/i,
    // Fixtures in test files use fake values such as `token: 'access-mobile'`: skip this rule there
    skipInTests: true,
    // In program code an unquoted right-hand side is an expression (a call, a variable),
    // not a literal secret: `val token = newToken()`. Only quoted literals count there.
    accept: (m, line) =>
      m[1] !== '' ||
      !(
        /[()]|\b(?:val|var|const|let|return|fun|def)\b/.test(line) ||
        // a property read such as `body.csrfToken`
        /^[A-Za-z_$][\w$]*\.[A-Za-z_$]/.test(m[2])
      ),
  },
];

// Paths of test files, where fake credentials are expected.
const TEST_PATHS = [
  /(^|\/)tests?\//, // test/ and tests/ anywhere, including src/test/ in JVM projects
  /\.(test|spec)\.[^/]+$/, // app.test.ts, login.spec.js
  /Test\.kt$/, // IdentifiersTest.kt
  /(^|\/)test_[^/]*$/, // test_auth.py
];

export function isTestPath(path) {
  return TEST_PATHS.some((re) => re.test(path));
}

// Names of the rules that match one line. `file` decides whether test-only exemptions apply.
function matchedRules(line, file = '') {
  const names = [];
  const inTest = isTestPath(file);
  for (const rule of rules) {
    if (inTest && rule.skipInTests) continue;
    const m = rule.re.exec(line);
    if (m && (!rule.accept || rule.accept(m, line))) names.push(rule.name);
  }
  return names;
}

export function findSecrets(text) {
  const hits = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const name of matchedRules(line)) {
      hits.push({ line: i + 1, rule: name, text: line.trim().slice(0, 80) });
    }
  });
  return hits;
}

// Checks the added lines of a `git diff --unified=0` text, keeping the file each line came from.
// Line numbers are those of the new file, taken from the `@@ ... +start @@` hunk headers.
export function findSecretsInDiff(diffText) {
  const hits = [];
  let file = '';
  let newLine = 0;
  let inHunk = false;
  for (const raw of diffText.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      file = '';
      inHunk = false;
      continue;
    }
    if (raw.startsWith('@@')) {
      const m = /\+(\d+)/.exec(raw);
      newLine = m ? Number(m[1]) : 0;
      inHunk = true;
      continue;
    }
    if (!inHunk) {
      // file header: `+++ b/<path>`, or `+++ /dev/null` for a deleted file
      if (raw.startsWith('+++ ')) file = parseNewPath(raw.slice(4));
      continue;
    }
    if (raw.startsWith('+')) {
      const line = raw.slice(1);
      for (const name of matchedRules(line, file)) {
        hits.push({ file, line: newLine, rule: name, text: line.trim().slice(0, 80) });
      }
      newLine++;
    }
  }
  return hits;
}

function parseNewPath(p) {
  // git adds a trailing tab to names with spaces and quotes unusual names
  const path = p.replace(/\t$/, '').replace(/^"(.*)"$/, '$1');
  if (path === '/dev/null') return '';
  return path.replace(/^b\//, '');
}

function stagedDiff() {
  // the checker's own test file contains fake secrets on purpose
  const args = ['diff', '--cached', '--unified=0', '--no-color', '--', '.'];
  // the checker itself quotes example patterns in its comments
  args.push(':(exclude)scripts/check-secrets.test.mjs', ':(exclude)scripts/check-secrets.mjs');
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

const isMain = process.argv[1]?.endsWith('check-secrets.mjs');
if (isMain) {
  const hits = process.argv.includes('--stdin')
    ? findSecrets(readFileSync(0, 'utf8'))
    : findSecretsInDiff(stagedDiff());
  if (hits.length > 0) {
    console.error('Possible secrets in the change:');
    for (const h of hits) {
      const where = h.file ? `${h.file}:${h.line} ` : '';
      console.error(`  [${h.rule}] ${where}${h.text}`);
    }
    console.error('\nUse a dev- prefixed development value, or keep it in .env.local.');
    process.exit(1);
  }
  console.log('no secrets found');
}
