// The access logs of the gateway and of the two web servers name the path only. The query of an address carries sign-in
// codes, the codes and tokens of links sent by e-mail and what a person typed into a search; the Referer repeats it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const WHOLE_ADDRESS = /\$(request|request_uri|args|query_string|http_referer|is_args|arg_\w+)\b/;

const deployed = parse(read('deploy/k8s/base/apps/kong/deployment.yaml'));
const deployedEnv = Object.fromEntries(
  deployed.spec.template.spec.containers
    .find((c) => c.name === 'kong')
    .env.map((e) => [e.name, e.value]),
);
// compose writes a dollar sign as two
const composeEnv = Object.fromEntries(
  Object.entries(parse(read('docker-compose.yml')).services.kong.environment).map(([k, v]) => [
    k,
    String(v).replaceAll('$$', '$'),
  ]),
);

for (const [where, env] of [
  ['the cluster', deployedEnv],
  ['docker compose', composeEnv],
]) {
  test(`Kong in ${where} logs the path without the query`, () => {
    assert.equal(env.KONG_PROXY_ACCESS_LOG, '/dev/stdout path_only');
    const format = env.KONG_NGINX_HTTP_LOG_FORMAT ?? '';
    assert.match(format, /^path_only '.*\$request_method \$uri .*'$/);
    assert.doesNotMatch(format, WHOLE_ADDRESS);
  });
}

for (const file of ['infra/docker/client-nginx.conf', 'apps/admin/nginx.conf']) {
  test(`${file} logs the path without the query`, () => {
    const conf = read(file);
    assert.match(conf, /^map \$request_uri \$request_path \{ .*\[\^\?\]\*.* \}$/m);
    const format = /^log_format path_only '(.*)';$/m.exec(conf)?.[1] ?? '';
    assert.match(format, /\$request_method \$request_path /);
    assert.doesNotMatch(format, WHOLE_ADDRESS);
    const logs = [...conf.matchAll(/access_log ([^;]+);/g)].map((m) => m[1]);
    assert.deepEqual(new Set(logs), new Set(['off', '/var/log/nginx/access.log path_only']));
  });
}
