import { readFileSync } from 'node:fs';
import https from 'node:https';
import type { TLSSocket } from 'node:tls';
import { expect, test } from '@playwright/test';
import { APP_URL, IS_CLUSTER, LOCAL_CA_FILE } from './env';

test.skip(!IS_CLUSTER, 'TLS only exists in cluster mode');

test('the cluster certificate verifies against deploy/k8s/local-ca.crt', async () => {
  test.skip(test.info().project.name !== 'desktop', 'one check is enough');
  const ca = readFileSync(LOCAL_CA_FILE);
  const url = new URL(APP_URL);

  // Node's strict verification (rejectUnauthorized defaults to true) with only the local CA as
  // trust anchor: what NODE_EXTRA_CA_CERTS would do, without re-executing Node.
  const result = await new Promise<{
    status: number;
    authorized: boolean;
    error: unknown;
    altNames: string | undefined;
  }>((resolve, reject) => {
    const req = https.request(
      { host: url.hostname, port: url.port || 443, path: '/', method: 'GET', ca },
      (res) => {
        const socket = res.socket as TLSSocket;
        resolve({
          status: res.statusCode ?? 0,
          authorized: socket.authorized,
          error: socket.authorizationError,
          altNames: socket.getPeerCertificate().subjectaltname,
        });
        res.resume();
      },
    );
    req.on('error', reject);
    req.end();
  });

  // Node reports "no authorization error" as null (not undefined) once the chain verifies
  expect(result.error ?? null).toBeNull();
  expect(result.authorized).toBe(true);
  expect(result.status).toBe(200);
  expect(result.altNames).toContain(`DNS:${url.hostname}`);
});
