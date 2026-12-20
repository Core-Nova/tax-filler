// Loads the gateway's declarative configuration in a real Kong (OP16): `kong config parse` with the image and the KONG_*
// settings of deploy/k8s/base/apps/kong/deployment.yaml, on the base kong.yml and every generated overlay copy. The offline
// checks (kong-config.test.mjs) cannot see what Kong's own schema and router refuse, such as a look-ahead in a route path
// (finding 1 of the December 2026 chaos drills). Runs in the Docker Engine of the Linux host (scripts/lib/linux-host.mjs);
// skipped with the reason when that host, its Docker or the pinned image is not there (the image is not pulled here).
// Runs in `pnpm gateway:check` (and so in `pnpm lint`).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { linuxScript, linuxSync, repoPath } from './lib/linux-host.mjs';

const K8S = new URL('../deploy/k8s/', import.meta.url);
export const FILES = [
  'base/apps/kong/kong.yml',
  'overlays/dev/apps/kong.yml',
  'overlays/staging/apps/kong.yml',
  'overlays/prod/apps/kong.yml',
];

/** The Kong container of the deployment: its image and the KONG_* settings that have a plain value. */
export function kongContainer(
  text = readFileSync(new URL('base/apps/kong/deployment.yaml', K8S), 'utf8'),
) {
  const container = parse(text).spec.template.spec.containers.find((c) => c.name === 'kong');
  const env = container.env.filter(
    (e) => e.name.startsWith('KONG_') && typeof e.value === 'string',
  );
  return { image: container.image, env: env.map((e) => `${e.name}=${e.value}`) };
}

const quote = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;

/**
 * The bash script for the Linux host (run through stdin, so no command-line quoting by wsl): the deploy/k8s folder
 * read-only at /k8s, no network, one `kong config parse` per file, stopping at the first error.
 */
export function parseScript(image, env, files = FILES) {
  const loop = 'for f in "$@"; do echo "== $f"; kong config parse "/k8s/$f" || exit 1; done';
  const args = [
    'docker run --rm --network=none',
    `-v ${quote(`${repoPath()}/deploy/k8s:/k8s:ro`)}`,
    ...env.map((e) => `-e ${quote(e)}`),
    `--entrypoint sh ${quote(image)} -c ${quote(loop)} parse`,
    ...files.map(quote),
  ];
  return `set -euo pipefail\n${args.join(' ')}\n`;
}

/** Why the check cannot run here, or null when the Linux host's Docker has the image. */
export function unavailable(image, run = linuxSync) {
  const docker = run(['docker', 'version', '--format', '{{.Server.Version}}'], {
    encoding: 'utf8',
  });
  if (docker.error || docker.status !== 0) {
    return 'no Linux host with a running Docker Engine is reachable (scripts/lib/linux-host.mjs, pnpm vm vm-check.sh)';
  }
  const present = run(['docker', 'image', 'inspect', image], { encoding: 'utf8' });
  if (present.status !== 0)
    return `the image ${image} is not in the Linux host's Docker: docker pull ${image} there`;
  return null;
}

const { image, env } = kongContainer();
const reason = process.env.KONG_PARSE_SKIP ? 'KONG_PARSE_SKIP is set' : unavailable(image);

test('the deployment and docker compose pin the same Kong image', () => {
  const compose = parse(readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8'));
  assert.match(image, /^kong:\d+\.\d+\.\d+$/);
  assert.equal(compose.services.kong.image, image);
});

test(
  `kong config parse accepts kong.yml and every overlay copy (${image})`,
  { skip: reason ?? false },
  () => {
    const res = linuxScript(parseScript(image, env), { encoding: 'utf8', maxBuffer: 1 << 24 });
    const output = `${res.stdout ?? ''}${res.stderr ?? ''}`;
    assert.equal(res.status, 0, output.split('\n').slice(-25).join('\n'));
    assert.equal(output.match(/^parse successful$/gm)?.length, FILES.length, output);
  },
);

test('the container script mounts the repository read-only and takes the host path from linux-host.mjs', () => {
  const script = parseScript('kong:0.0.0', ['KONG_DATABASE=off'], ["it's.yml"]);
  assert.ok(script.startsWith('set -euo pipefail\n'));
  assert.ok(script.includes(` -v '${repoPath()}/deploy/k8s:/k8s:ro' `));
  assert.ok(script.includes(" -e 'KONG_DATABASE=off' "));
  assert.ok(script.includes('--network=none'));
  assert.ok(script.trimEnd().endsWith(` parse 'it'\\''s.yml'`));
  assert.deepEqual(kongContainer().env.slice(0, 1), ['KONG_DATABASE=off']);
});

const answer = (status) => () => ({ status });
const noSpawn = () => ({ error: new Error('ENOENT'), status: null });
/** A Linux host whose Docker answers but has no image: the first call (docker version) passes, the next fails. */
const dockerWithoutImage = () => {
  let calls = 0;
  return () => ({ status: calls++ === 0 ? 0 : 1 });
};

test('unavailable() names the missing piece and is null when Docker has the image', () => {
  assert.match(unavailable('kong:1.0.0', noSpawn), /no Linux host/);
  assert.match(unavailable('kong:1.0.0', answer(1)), /no Linux host/);
  assert.match(unavailable('kong:1.0.0', dockerWithoutImage()), /docker pull kong:1\.0\.0/);
  assert.equal(unavailable('kong:1.0.0', answer(0)), null);
});
