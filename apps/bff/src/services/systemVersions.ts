import type { Config } from '../config.js';
import type { VersionClient, VersionTarget } from '../clients/version.js';
import type { BuildInfo, ServiceVersion, SystemVersions } from '../models/version.js';

/** The BFF's own build, from the environment it was built or deployed with (never from the source). */
export function ownBuildInfo(
  config: Pick<Config, 'TAXFILLER_VERSION' | 'TAXFILLER_COMMIT' | 'TAXFILLER_BUILT_AT'>,
): BuildInfo {
  return {
    service: 'bff',
    version: config.TAXFILLER_VERSION,
    commit: config.TAXFILLER_COMMIT,
    builtAt: config.TAXFILLER_BUILT_AT,
  };
}

const buildKey = (b: { version: string; commit: string }) => `${b.version}@${b.commit}`;

/** The build most services run; the first one seen wins a tie, so the answer is stable. */
function commonBuild(builds: BuildInfo[]): string | undefined {
  const counts = new Map<string, number>();
  for (const b of builds) counts.set(buildKey(b), (counts.get(buildKey(b)) ?? 0) + 1);
  let best: string | undefined;
  for (const [key, n] of counts) if (best === undefined || n > (counts.get(best) ?? 0)) best = key;
  return best;
}

/** Collects `/version` from every service and flags the ones that run another build (PV22). */
export class SystemVersionsService {
  constructor(
    private client: VersionClient,
    private targets: VersionTarget[],
    private environment: string,
    private own: () => BuildInfo,
  ) {}

  async collect(): Promise<SystemVersions> {
    const answers = await Promise.all(
      this.targets.map(async (t) => ({ name: t.name, info: await this.client.fetch(t) })),
    );
    const rows: { name: string; info: BuildInfo | undefined }[] = [
      { name: 'bff', info: this.own() },
      ...answers,
    ];
    const common = commonBuild(rows.flatMap((r) => (r.info ? [r.info] : [])));
    const services = rows.map((r) => this.row(r.name, r.info, common));
    return { environment: this.environment, drift: services.some((s) => s.drift), services };
  }

  private row(
    name: string,
    info: BuildInfo | undefined,
    common: string | undefined,
  ): ServiceVersion {
    if (!info) {
      return {
        service: name,
        status: 'unreachable',
        version: '',
        commit: '',
        builtAt: '',
        drift: false,
      };
    }
    return {
      service: info.service || name,
      status: 'up',
      version: info.version,
      commit: info.commit,
      builtAt: info.builtAt,
      drift: buildKey(info) !== common,
    };
  }
}
