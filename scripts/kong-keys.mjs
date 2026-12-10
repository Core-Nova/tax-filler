// Writes the identity service's public signing keys into the gateway config (E02).
// Kong's jwt plugin needs the keys inline, so the JWKS is copied into the block between the
//   "# BEGIN jwt keys" and "# END jwt keys" markers of kong.yml, one jwt_secret per kid (RS256).
//
//   node scripts/kong-keys.mjs [--jwks-url <url> | --jwks-file <file>] [--file <kong.yml>] [--check]
//   pnpm gateway:keys            (defaults: http://localhost:8081/oauth2/jwks, deploy/k8s/base/apps/kong/kong.yml)
//
// --check only compares and exits 1 when the file differs from what the JWKS would produce.
import { createPublicKey } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FILE = path.resolve(here, '../deploy/k8s/base/apps/kong/kong.yml');
const BEGIN = '# BEGIN jwt keys';
const END = '# END jwt keys';

/** The RS256 keys of a JWKS as {kid, pem}; other key types and keys without a kid are ignored. */
export function rsaKeys(jwks) {
  return (jwks.keys ?? [])
    .filter((k) => k.kty === 'RSA' && k.kid && (!k.use || k.use === 'sig'))
    .map((k) => ({
      kid: k.kid,
      pem: createPublicKey({ key: k, format: 'jwk' })
        .export({ type: 'spki', format: 'pem' })
        .trim(),
    }));
}

/** The text that goes between the markers, indented like the markers. */
export function renderBlock(keys, indent = '    ') {
  if (keys.length === 0) return `${indent}jwt_secrets: []`;
  const lines = [`${indent}jwt_secrets:`];
  for (const { kid, pem } of keys) {
    lines.push(`${indent}  - key: ${JSON.stringify(kid)}`, `${indent}    algorithm: RS256`);
    lines.push(`${indent}    rsa_public_key: |`);
    lines.push(...pem.split('\n').map((l) => `${indent}      ${l}`));
  }
  return lines.join('\n');
}

/** kong.yml text with the key block replaced. Throws when the markers are missing. */
export function applyKeys(yml, jwks) {
  const lines = yml.split('\n');
  const b = lines.findIndex((l) => l.trim() === BEGIN);
  const e = lines.findIndex((l) => l.trim() === END);
  if (b < 0 || e < b) throw new Error(`markers "${BEGIN}" and "${END}" not found`);
  const indent = lines[b].match(/^\s*/)[0];
  return [...lines.slice(0, b + 1), renderBlock(rsaKeys(jwks), indent), ...lines.slice(e)].join(
    '\n',
  );
}

async function loadJwks(args) {
  const file = args['--jwks-file'];
  if (file) return JSON.parse(readFileSync(file, 'utf8'));
  const url = args['--jwks-url'] ?? 'http://localhost:8081/oauth2/jwks';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function main(argv) {
  const args = Object.fromEntries(
    argv
      .map((a, i) =>
        a.startsWith('--') ? [a, argv[i + 1]?.startsWith('--') ? true : (argv[i + 1] ?? true)] : [],
      )
      .filter((x) => x.length),
  );
  const file = args['--file'] ?? DEFAULT_FILE;
  const before = readFileSync(file, 'utf8');
  const after = applyKeys(before, await loadJwks(args));
  if (args['--check']) {
    if (before !== after) {
      console.error(`${file}: keys differ from the JWKS; run pnpm gateway:keys`);
      process.exit(1);
    }
    return;
  }
  writeFileSync(file, after);
  console.log(`${file}: ${rsaKeys(await loadJwks(args)).length} key(s) written`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
