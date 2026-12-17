import { downstreamFetch } from './downstream.js';
import type { BuildInfo } from '../models/version.js';

/** Where one service answers `GET /version`. */
export interface VersionTarget {
  name: string;
  baseUrl: string;
}

/** Reads the public `/version` of a service (no token). An interface so tests can fake it. */
export interface VersionClient {
  fetch(target: VersionTarget): Promise<BuildInfo | undefined>;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** Calls `/version` over HTTP; anything but a well-formed 200 is `undefined` (the service counts as unreachable). */
export class HttpVersionClient implements VersionClient {
  constructor(private timeoutMs = 4000) {}

  async fetch(target: VersionTarget): Promise<BuildInfo | undefined> {
    try {
      const res = await downstreamFetch(
        new URL('/version', target.baseUrl),
        { headers: { accept: 'application/json' } },
        { timeoutMs: this.timeoutMs, retry: false },
      );
      if (res.status !== 200) return undefined;
      const body = (await res.json()) as Record<string, unknown>;
      const version = text(body.version);
      const commit = text(body.commit);
      const builtAt = text(body.builtAt);
      if (!version || !commit || !builtAt) return undefined;
      return { service: text(body.service) ?? target.name, version, commit, builtAt };
    } catch {
      return undefined;
    }
  }
}
