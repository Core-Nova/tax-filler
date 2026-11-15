// Fails when staged changes contain something that looks like a real secret.
// Development defaults are allowed only if they start with "dev-".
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
    re: /(?:pass(?:word)?|secret|token|api[_-]?key|private[_-]?key)["']?\s*(?::-|[:=])\s*(["']?)(?!dev-|-|\$\{|<|change-?me|example|null|true|false|password\b|\s|["'])([^\s"',;}]{8,})/i,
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

export function findSecrets(text) {
  const hits = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const rule of rules) {
      const m = rule.re.exec(line);
      if (m && (!rule.accept || rule.accept(m, line)))
        hits.push({ line: i + 1, rule: rule.name, text: line.trim().slice(0, 80) });
    }
  });
  return hits;
}

function stagedAdditions() {
  // the checker's own test file contains fake secrets on purpose
  const args = ['diff', '--cached', '--unified=0', '--no-color', '--', '.'];
  args.push(':(exclude)scripts/check-secrets.test.mjs');
  const diff = execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return diff
    .split('\n')
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .map((l) => l.slice(1))
    .join('\n');
}

const isMain = process.argv[1]?.endsWith('check-secrets.mjs');
if (isMain) {
  const text = process.argv.includes('--stdin') ? readFileSync(0, 'utf8') : stagedAdditions();
  const hits = findSecrets(text);
  if (hits.length > 0) {
    console.error('Possible secrets in the change:');
    for (const h of hits) console.error(`  [${h.rule}] ${h.text}`);
    console.error('\nUse a dev- prefixed development value, or keep it in .env.local.');
    process.exit(1);
  }
  console.log('no secrets found');
}
