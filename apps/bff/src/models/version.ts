import type { components } from '@taxfiller/api-types';

/** The answer of `GET /version` (contracts/openapi, PV22), as every service and the BFF give it. */
export type BuildInfo = components['schemas']['VersionInfo'];

/** The admin System page (`GET /api/admin/v1/system/versions`). */
export type SystemVersions = components['schemas']['SystemVersions'];

/** One row of the admin System page: a service's build, or `unreachable` when it did not answer. */
export type ServiceVersion = SystemVersions['services'][number];
