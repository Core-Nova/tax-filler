import type { FastifyInstance } from 'fastify';
import type { ClientFlagService } from './services/flags.js';
import { problem } from './routes/problem.js';

const PLATFORMS = new Set(['ios', 'android', 'web']);
const SEMVER = /^(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:[-+].*)?$/;
/** Needed before anyone can update: liveness, flags and the version answer never get a 426. */
const EXEMPT = new Set(['/api/v1/health', '/api/v1/flags', '/api/v1/version']);

type Version = [number, number, number];

/** Major, minor and patch of a semantic version; null when the text is not one (pre-release and build parts are ignored). */
export function parseVersion(text: string): Version | null {
  const m = SEMVER.exec(text.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Negative when a is older than b, 0 when equal, positive when newer. */
export function compareVersions(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** The flag that holds the minimum version of a platform. */
export function minVersionFlag(platform: string): string {
  return `client.min_version_${platform}`;
}

function header(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Answers 426 `client_update_required` when `X-Client-Version` is older than the minimum of
 * `X-Client-Platform` (flags `client.min_version_<platform>`). A request without the version
 * header, with a version that is not semantic or with an unknown platform passes: the web app
 * served with the BFF, older tools and probes keep working. Health, flags and version are exempt.
 */
export function registerClientVersionCheck(app: FastifyInstance, flags: ClientFlagService): void {
  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0] ?? '';
    if (EXEMPT.has(path) || !path.startsWith('/api/v1/')) return;
    const sent = header(req.headers['x-client-version']);
    const platform = header(req.headers['x-client-platform'])?.toLowerCase();
    const version = sent === undefined ? null : parseVersion(sent);
    if (!version || !platform || !PLATFORMS.has(platform)) return;
    const minimum = await flags.variant(minVersionFlag(platform));
    const required = minimum === null ? null : parseVersion(minimum);
    if (!required || compareVersions(version, required) >= 0) return;
    return problem(req, reply, 426, 'client_update_required', 'Update the app to continue');
  });
}
