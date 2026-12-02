/** The answer of `GET /version` (contracts/openapi, PV22), as every service and the BFF give it. */
export interface BuildInfo {
  service: string;
  version: string;
  commit: string;
  builtAt: string;
}

/** One row of the admin System page: a service's build, or `unreachable` when it did not answer. */
export interface ServiceVersion {
  service: string;
  status: 'up' | 'unreachable';
  version: string;
  commit: string;
  builtAt: string;
  /** True when this service runs another build than the most common one. */
  drift: boolean;
}

export interface SystemVersions {
  environment: string;
  /** True when the reachable services do not all run the same version and commit. */
  drift: boolean;
  services: ServiceVersion[];
}
