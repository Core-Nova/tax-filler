import { z } from 'zod';
import { trustProxyOf, type TrustProxy } from './trustProxy.js';

const NO_PROXY: TrustProxy = { kind: 'none', hops: 0, ranges: [] };

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const Schema = z.object({
  PORT: z.coerce.number().int().default(8080),
  HOST: z.string().default('0.0.0.0'),
  /** Issuer of the tokens, as written in the token and seen by the browser. */
  IDENTITY_ISSUER: z.string().url().default('http://localhost:8081'),
  /** Where this process reaches identity-service; differs from the issuer inside containers. */
  IDENTITY_INTERNAL_URL: z.string().url().default('http://localhost:8081'),
  CLIENT_ID: z.string().default('taxfiller-bff'),
  CLIENT_SECRET: z.string().default('dev-bff-client-secret'),
  /** Comma-separated OAuth clients whose access tokens are taken as a bearer (G10: the phone app; see bearerPolicy.ts). */
  BEARER_CLIENT_IDS: z.string().default('taxfiller-mobile'),
  /** Public address of this BFF: used for the redirect back from sign-in. */
  PUBLIC_URL: z.string().url().default('http://localhost:8080'),
  /** Where the web app is served: users land here after signing in or out. */
  APP_URL: z.string().url().default('http://localhost:8082'),
  FILING_URL: z.string().url().default('http://localhost:8084'),
  DOCUMENT_URL: z.string().url().default('http://localhost:8085'),
  /** submission-service: prepared returns and their PDF. */
  SUBMISSION_URL: z.string().url().default('http://localhost:8089'),
  /** notification-service: the owner's own message log, for "Download my data". */
  NOTIFICATION_URL: z.string().url().default('http://localhost:8086'),
  /** audit-service: "who saw my data" (PV09). */
  AUDIT_URL: z.string().url().default('http://localhost:8090'),
  /** "Download my data": exports allowed per user in one window. */
  EXPORT_RATE_LIMIT: z.coerce.number().int().positive().default(3),
  EXPORT_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(3600),
  /** Firm workspace services (AX13): `/api/firm/v1` passes records to them and composes screens from them. */
  PRACTICE_URL: z.string().url().default('http://localhost:8091'),
  WORK_URL: z.string().url().default('http://localhost:8092'),
  CONVERSATION_URL: z.string().url().default('http://localhost:8093'),
  COMPLIANCE_URL: z.string().url().default('http://localhost:8094'),
  INSIGHTS_URL: z.string().url().default('http://localhost:8095'),
  BILLING_URL: z.string().url().default('http://localhost:8096'),
  ACCOUNTING_URL: z.string().url().default('http://localhost:8097'),
  /** TX15: ledger packages (a preview or an import) one firm member may send in one window; each is read by two services. */
  VAT_IMPORT_RATE_LIMIT: z.coerce.number().int().positive().default(30),
  VAT_IMPORT_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(600),
  /**
   * OP14: host names (comma separated) a payment's customer step (`actionUrl`, 3-D Secure) may point to. Empty (the
   * default) drops the address and the attempt's status is still shown. https only; http for localhost when
   * FLAGS_ENVIRONMENT is `dev`.
   */
  PAYMENT_ACTION_HOSTS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter((h) => h !== ''),
    ),
  /** Downstream calls (clients/downstream.ts): response-header (connect) deadline, deadline of one call with its retries. */
  DOWNSTREAM_CONNECT_TIMEOUT_MS: z.coerce.number().int().positive().default(1000),
  DOWNSTREAM_TIMEOUT_MS: z.coerce.number().int().positive().default(4000),
  /** Tries per call including the first; 1 turns retries off. Only idempotent calls are retried. */
  DOWNSTREAM_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(5).default(3),
  DOWNSTREAM_RETRY_BASE_MS: z.coerce.number().int().positive().default(100),
  DOWNSTREAM_RETRY_MAX_MS: z.coerce.number().int().positive().default(1000),
  /** A Retry-After above this is not waited for. */
  DOWNSTREAM_RETRY_AFTER_CAP_MS: z.coerce.number().int().positive().default(2000),
  /** Retries allowed per request sent to one service (a budget, so retries cannot amplify an outage). */
  DOWNSTREAM_RETRY_BUDGET_RATIO: z.coerce.number().min(0).max(1).default(0.1),
  /** Per-service deadline as `name=ms` pairs (filing, document, submission, identity, taxengine, ...); wins over a call's own. */
  DOWNSTREAM_SERVICE_TIMEOUTS_MS: z.string().default(''),
  /** Deadline of each call a composed firm screen makes; a slower part comes back in `partial`. */
  FIRM_SCREEN_TIMEOUT_MS: z.coerce.number().int().positive().default(2000),
  /**
   * NATS (JetStream) for the firm event stream and the portal access projection (AX13 slice B). Empty: no events and
   * no portal contacts (the portal answers 404).
   */
  NATS_URL: z.string().default('nats://localhost:4222'),
  /**
   * The BFF's NATS user and password (P06a; Secret nats-credentials, key NATS_PASSWORD_BFF). Empty: anonymous, as the
   * docker compose server allows; the cluster's server refuses anonymous clients.
   */
  NATS_USER: z.string().default(''),
  NATS_PASSWORD: z.string().default(''),
  /** How long a member's "may see this client" answer is kept for the event stream. */
  FIRM_EVENT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(60),
  /** tax-engine: the public `POST /v1/estimate` (no token) and `GET /v1/jurisdictions` (the caller's token). */
  TAX_ENGINE_URL: z.string().url().default('http://localhost:8083'),
  /** How long a person's list of open jurisdictions is kept (CY17); 0 turns the cache off. */
  JURISDICTIONS_TTL_SECONDS: z.coerce.number().int().min(0).max(600).default(30),
  /** Anonymous estimates allowed per client address in one window. */
  ESTIMATE_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  ESTIMATE_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  /** How long a desktop-to-phone hand-off code works (seconds); it also works once. */
  HANDOFF_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
  /** Hand-off codes a person may create or try in one window. */
  HANDOFF_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  HANDOFF_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  /** The client's approval-link page (AC07): calls per address and window over open, code and verify. */
  APPROVAL_LINK_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  APPROVAL_LINK_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(600),
  /**
   * Which proxies may name the client's address in `X-Forwarded-For` (`req.ip`, every per-address limit and the address
   * hashes): `false` (default), a hop count 1 to 5, or a comma-separated list of proxy addresses and CIDR ranges (the
   * client is the right-most address outside them). `true` takes the left-most address, which the client writes itself:
   * refused with `NODE_ENV=production`. The cluster sets the pod network (deploy/k8s/base/apps/bff/deployment.yaml).
   */
  TRUST_PROXY: z
    .string()
    .default('false')
    .transform((raw, ctx) => {
      const parsed = trustProxyOf(raw);
      if (!parsed)
        ctx.addIssue({ code: 'custom', message: 'false, a hop count 1-5 or addresses/CIDRs' });
      return parsed ?? NO_PROXY;
    }),
  /** `production` in the cluster: `TRUST_PROXY=true` is refused there. */
  NODE_ENV: z.string().default('development'),
  /** admin-service: the feature flag snapshot comes from here. */
  ADMIN_URL: z.string().url().default('http://localhost:8087'),
  /** Identity's admin API (users). Defaults to the identity address above. */
  IDENTITY_ADMIN_URL: z.string().url().optional(),
  /** OIDC client of the admin panel (separate from the taxpayer client, with its own cookie). */
  ADMIN_CLIENT_ID: z.string().default('taxfiller-admin'),
  ADMIN_CLIENT_SECRET: z.string().default('dev-admin-client-secret'),
  /** Where the admin web app is served. /api/admin answers only to this origin (else 404). */
  ADMIN_APP_ORIGIN: z.string().url().default('http://localhost:8088'),
  ADMIN_SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(15),
  ADMIN_SESSION_MAX_HOURS: z.coerce.number().int().positive().default(8),
  /** Client-credentials client the BFF uses to read the flag snapshot (scope flags:read). */
  FLAGS_CLIENT_ID: z.string().default('taxfiller-bff-service'),
  FLAGS_CLIENT_SECRET: z.string().default('dev-bff-service-secret'),
  /** A fixed service token with the scope flags:read; when set it replaces the client-credentials fetch. */
  FLAGS_SERVICE_TOKEN: z.string().min(1).optional(),
  FLAGS_ENVIRONMENT: z.string().default('dev'),
  /** Name of this environment on the admin System page (PV22); defaults to FLAGS_ENVIRONMENT. */
  VERSION_ENVIRONMENT: z.string().optional(),
  FLAGS_REFRESH_SECONDS: z.coerce.number().int().positive().default(30),
  /** Path of flags/registry.yaml when it is not at its place in the repository. */
  FLAGS_REGISTRY_PATH: z.string().optional(),
  REDIS_URL: z.string().default('redis://:dev-redis@localhost:6379'),
  AUDIENCE: z.string().default('taxfiller-api'),
  /** true behind TLS. false only for plain-http local development. */
  COOKIE_SECURE: bool,
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  SESSION_MAX_HOURS: z.coerce.number().int().positive().default(12),
  LOG_LEVEL: z.string().default('info'),
  /** This build, answered by `GET /version` and sent as the release of an error report; set by the image build or the deployment. */
  TAXFILLER_VERSION: z
    .string()
    .default('')
    .transform((v) => v || 'dev'),
  TAXFILLER_COMMIT: z
    .string()
    .default('')
    .transform((v) => v || 'unknown'),
  TAXFILLER_BUILT_AT: z
    .string()
    .default('')
    .transform((v) => v || 'unknown'),
  /** C20: the standard OpenTelemetry variables; traces start only with an endpoint (see telemetry.ts). */
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: z.string().optional(),
  OTEL_TRACES_SAMPLER_ARG: z.string().optional(),
  OTEL_SERVICE_NAME: z.string().optional(),
  /**
   * OP01: GlitchTip DSN for reports of unexpected errors. Empty (the default): no reporter is created and no network
   * call is made. Set, reports are still sent only while the flag `ops.error_reporting` is on. From a Secret only.
   */
  ERROR_TRACKING_DSN: z.string().default(''),
  /** Deadline of one report; a slower GlitchTip drops the report. */
  ERROR_TRACKING_TIMEOUT_MS: z.coerce.number().int().positive().default(2000),
  /** Reports per minute per process; the rest are dropped. */
  ERROR_TRACKING_MAX_PER_MINUTE: z.coerce.number().int().positive().default(30),
  /** Path of the shared redaction patterns (deploy/platform/monitoring/log-patterns.json) when not at its place. */
  ERROR_TRACKING_PATTERNS_PATH: z.string().optional(),
  /**
   * OP03: the self-hosted Umami that counts page views by route template (deploy/platform/umami). Empty URL or website
   * id (the default): `POST /api/analytics/view` sends nothing. Set, it still sends only while the flag
   * `ops.product_analytics` is on. The website id comes from a Secret.
   */
  UMAMI_URL: z.string().default(''),
  UMAMI_WEBSITE_ID: z.string().default(''),
  /** Deadline of one page view sent to Umami; a slower Umami drops it. */
  UMAMI_TIMEOUT_MS: z.coerce.number().int().positive().default(1500),
  /** Page views per session (signed in) or client address (signed out) in one window. */
  ANALYTICS_RATE_LIMIT: z.coerce.number().int().positive().default(60),
  ANALYTICS_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
});

export type Config = z.infer<typeof Schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = Schema.parse(env);
  if (config.TRUST_PROXY.kind === 'all' && config.NODE_ENV === 'production') {
    // the left-most X-Forwarded-For is whatever the client sent: every per-address limit would be the client's choice
    throw new Error(
      "TRUST_PROXY=true is refused with NODE_ENV=production: set a hop count or the proxies' CIDRs",
    );
  }
  return config;
}

/**
 * With TLS the cookie uses the `__Host-` prefix, which browsers accept only when it is Secure,
 * has path `/` and no Domain: it cannot be set or overwritten by a sibling subdomain.
 */
export function sessionCookieName(config: Config): string {
  return config.COOKIE_SECURE ? '__Host-tf_session' : 'tf_session';
}

/** The admin panel's own session cookie, so a taxpayer and an admin session never mix. */
export function adminCookieName(config: Config): string {
  return config.COOKIE_SECURE ? '__Host-tf_admin' : 'tf_admin';
}
