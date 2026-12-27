import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * One switch for the whole suite: E2E_TARGET=local (default, the dev stack on localhost ports)
 * or E2E_TARGET=cluster (the k3s cluster behind https://taxfiller.localhost). Every URL is
 * derived from it, so specs and helpers never hard-code an address.
 */
export type Target = 'local' | 'cluster';

const raw = process.env.E2E_TARGET ?? 'local';
if (raw !== 'local' && raw !== 'cluster') {
  throw new Error(`E2E_TARGET must be "local" or "cluster", got "${raw}"`);
}
export const TARGET: Target = raw;
export const IS_CLUSTER = TARGET === 'cluster';

// E2E_ROLLOUT_URL points a cluster run at another environment's host (the zero-downtime test, Y15).
const CLUSTER_ORIGIN =
  process.env.E2E_ROLLOUT_URL?.replace(/\/+$/, '') ?? 'https://taxfiller.localhost';

export const APP_URL = IS_CLUSTER ? CLUSTER_ORIGIN : 'http://localhost:8082';
/** The BFF/API base: a separate port locally, the same origin behind the cluster ingress. */
export const API_URL = IS_CLUSTER ? CLUSTER_ORIGIN : 'http://localhost:8080';
export const LOGIN_START_URL = `${API_URL}/api/v1/auth/login`;
/** Cluster Mailpit is reached through a `kubectl port-forward` started in globalSetup. */
export const MAILPIT_PORT = 18025;
export const MAILPIT_URL = IS_CLUSTER
  ? `http://localhost:${MAILPIT_PORT}`
  : 'http://localhost:8025';

/**
 * The admin panel (X20): `pnpm --filter @taxfiller/admin dev` on 8088 locally, `admin.<host>` in the cluster.
 * E2E_ADMIN_URL points a run at another admin origin.
 */
export const ADMIN_URL = (
  process.env.E2E_ADMIN_URL ??
  (IS_CLUSTER ? CLUSTER_ORIGIN.replace('://', '://admin.') : 'http://localhost:8088')
).replace(/\/+$/, '');

/** The mock OpenID provider that stands in for Google (container `mock-oidc`, infra/mock-oidc/config.json). */
export const GOOGLE_MOCK_URL = 'http://localhost:8189/google';

export const SESSION_COOKIE = IS_CLUSTER ? '__Host-tf_session' : 'tf_session';

/** Matches any URL on the app origin. */
export const APP_ORIGIN_RE = new RegExp(
  `^${APP_URL.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(/|$|\\?)`,
);

const here = path.dirname(fileURLToPath(import.meta.url));
export const LOCAL_CA_FILE = path.resolve(here, '../../../deploy/k8s/local-ca.crt');
