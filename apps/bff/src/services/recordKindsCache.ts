import type { FirmService } from '../models/records.js';
import type { ServedKinds } from './workflows.js';

/** Asks one service for its record kinds with the member's token (`GET /v1/record-kinds`). */
export type AskKinds = (service: FirmService, token: string) => Promise<ServedKinds>;

/**
 * Each service's record kinds for a short while (AF52): they change only with a release and are the same for every
 * firm, so the Workflows page does not ask on every visit. Only answers are kept; a service that did not answer is
 * asked again next time. Services are asked in parallel.
 */
export class RecordKindsCache {
  private readonly entries = new Map<FirmService, { at: number; kinds: ServedKinds }>();

  constructor(
    private readonly ask: AskKinds,
    private readonly ttlMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  async kinds(service: FirmService, token: string): Promise<ServedKinds> {
    const kept = this.entries.get(service);
    if (kept && this.now() - kept.at < this.ttlMs) return kept.kinds;
    const kinds = await this.ask(service, token).catch(() => null);
    if (kinds) this.entries.set(service, { at: this.now(), kinds });
    return kinds;
  }

  /** What every one of [services] answered, by service (`null` for one that did not). */
  async all(
    services: readonly FirmService[],
    token: string,
  ): Promise<Map<FirmService, ServedKinds>> {
    const answers = await Promise.all(services.map((s) => this.kinds(s, token)));
    return new Map(services.map((s, i) => [s, answers[i] ?? null]));
  }
}
