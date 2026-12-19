# GlitchTip: error tracking (OP01)

GlitchTip 7 (image `docker.io/glitchtip/glitchtip:7.0.1`, Sentry-compatible) with its own PostgreSQL (`postgres:17.6-alpine`)
collects reports of unexpected errors. **Written and validated offline; not installed**: the owner runs the install script.
Why GlitchTip, what is sent and how it is scrubbed: [ADR 0005](../../../docs/adr/0005-error-tracking.md). Operation:
[runbook 6.7](../../../docs/operations/runbook.md#67-error-tracking-glitchtip-op01).

| File                                                           | What                                                                                                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `namespace.yaml`, `pvc.yaml`                                   | namespace `glitchtip` (Pod Security `restricted`), volumes `glitchtip-postgres` (2 Gi) and `glitchtip-uploads` (1 Gi)                       |
| `postgres.yaml`                                                | PostgreSQL 17, one pod (Recreate), role and database `glitchtip`, password from the Secret                                                  |
| `glitchtip.yaml`                                               | GlitchTip all-in-one (web and task worker in one pod, `GLITCHTIP_EMBED_WORKER`), Service `glitchtip` port 80                                |
| `certificate.yaml`                                             | certificate for `errors.taxfiller.localhost` (issuer `taxfiller-ca`)                                                                        |
| `networkpolicy.yaml`                                           | ingress denied by default; PostgreSQL only from GlitchTip; GlitchTip only from ingress-nginx, BFF, document-service and Kotlin service pods |
| `ingress/`                                                     | applied **last** by the installer: `errors.taxfiller.localhost` with the admin allow list                                                   |
| `glitchtip.env.example`                                        | template of the git-ignored `glitchtip.env` (made by the installer, mode 600): Django secret, database and admin password                   |
| `scripts/vm-k8s-glitchtip.sh`, `scripts/vm-glitchtip-check.sh` | install (owner) and offline checks                                                                                                          |

## Choices

- **Own PostgreSQL**, not the CloudNativePG cluster of Y09: that cluster holds the tax data of prod, lives in
  `taxfiller-prod-data` under Argo CD and is not installed. Error reports stay apart from tax data (own credentials, own
  volume) and go away with this namespace. No other platform PostgreSQL exists (Gitea and Uptime Kuma use SQLite).
- **No Valkey/Redis**: GlitchTip runs its task queue, cache and sessions on PostgreSQL when `VALKEY_URL` is empty (documented
  for 6.x and later). One pod fewer.
- **All-in-one** instead of separate web and worker Deployments: the documented low-memory mode, and it avoids a worker
  command that could not be checked against a running 7.x image. Split it when the event volume needs it.
- **Closed**: `ENABLE_USER_REGISTRATION=False`, `ENABLE_ORGANIZATION_CREATION=False`; the only account is made by the
  installer with `manage.py createsuperuser`. The UI is behind the admin panel's address allow list (`ADMIN_ALLOW` in
  `scripts/k8s-gen-overlays.mjs`, the same list as `status-admin.taxfiller.localhost`; narrow them together).
- **Retention 30 days** (`GLITCHTIP_MAX_EVENT_LIFE_DAYS`). Mail goes to the pod log (`consolemail://`) until a mail account exists.
- Sizes for one VM: GlitchTip 256 Mi requested (limit 768 Mi), PostgreSQL 96 Mi (limit 256 Mi).

## Install

```bash
pnpm k8s:mem                          # about 350 Mi requested in all
pnpm vm vm-glitchtip-check.sh         # offline: kustomize, kubeconform -strict, secret checks, Kyverno CLI
pnpm vm vm-k8s-glitchtip.sh           # env file, Secret, workload, account, then the Ingress
```

Then, in the UI (https://errors.taxfiller.localhost, login in `glitchtip.env`): create the organisation and a project `bff`
(platform Node), copy its DSN and **replace the host** with the in-cluster Service: `http://<key>@glitchtip.glitchtip.svc/<id>`
(the public host does not resolve in pods and is behind the allow list). Wiring into the BFF: runbook 6.7.

**Kotlin services (OP01c): one project `services` (platform Java) for all of them, not one per service.** Every event
carries the `service` tag (and `logger`), so the issue list filters per service, and the stack frames keep issues of
different services apart anyway. One project means one DSN, one Secret key and one `ERROR_TRACKING_DSN` value for the
overlay generator to hand to every service, instead of a dozen projects, keys and Secret entries to create and rotate for
an install with one operator; flooding is held at the source (30 events a minute per process). Split a service into its
own project only if it needs its own alert rule or retention. The BFF keeps its own project (another platform and sender).
The DSN goes into the optional key `KOTLIN_ERROR_TRACKING_DSN` of the Secret `app-credentials`. With `errorTracking: true` the generator
hands it to every deployed Kotlin service (derived from the build graph: those that depend on libs/web) as `ERROR_TRACKING_DSN`, with
`ERROR_TRACKING_ENVIRONMENT`, the pod label `taxfiller.io/error-reports` (which `networkpolicy.yaml` here admits) and, for services whose
flag client is switched by a `*_FLAGS_ENABLED` variable, that variable set to `ops.error_reporting`. notification-service's egress policy
allows this namespace; the others have open egress. audit-service and admin-service are not deployed yet, identity-service's
`config.schema.yaml` still lacks the two keys (ADR 0005 "Owner steps").

**The app (OP01b)**: a project of platform JavaScript; its public DSN (no password) goes into the build as `EXPO_PUBLIC_ERROR_TRACKING_DSN`,
not into a Secret. It needs a public ingest Ingress (CORS, rate limit; not written), source maps and a consent purpose with notice
texts: ADR 0005.

**document-service (OP01d): its own project `document-service` (platform Python)**, not the Kotlin `services` project (another
platform and sender). Its DSN goes into the optional key `DOCUMENT_ERROR_TRACKING_DSN` of the Secret `app-credentials`
(`app-secrets.env` of the environment). Before setting `errorTracking: true` run `pnpm k8s:render:error-tracking` (checks the
generated patches on the built manifests of every environment, in a temporary folder). With `errorTracking: true` for the environment in `scripts/k8s-gen-overlays.mjs`
the generator hands it to the Deployments `document-service` and `document-worker-<cc>` as `ERROR_TRACKING_DSN`, with
`ERROR_TRACKING_ENVIRONMENT` set to the environment's name. `networkpolicy.yaml` admits the API pods (`app: document-service`)
and the scan worker pods (label `taxfiller.io/scan-country`); the workers' egress policy `document-worker-egress` allows TCP 8000
to this namespace. The same DSN host rule applies (the in-cluster Service, not the public host).

**Unverified against a running 7.0.1 image** (no install was done), check at the first install: the image's user id (5000 is
assumed), that it starts with a read-only root file system (only `/tmp` and `/code/uploads` are writable; if it fails, find the
path in the pod log and add an `emptyDir`, do not turn the setting off), `createsuperuser --noinput` with the
`DJANGO_SUPERUSER_*` variables, and that a superuser may create an organisation while creation is closed.

## Kyverno

The image prefix `docker.io/glitchtip/glitchtip:` is in `deploy/platform/kyverno/policy-src/image-registries.yaml` (`postgres:` was
already there); the namespace `glitchtip` is an Audit namespace of the generated policies (`KYVERNO_EXTRA_AUDIT` in
`scripts/k8s-gen-overlays.mjs`).

## Removal

`kubectl delete -k deploy/platform/glitchtip/ingress; kubectl delete -k deploy/platform/glitchtip` (the volumes go with the
namespace; `glitchtip.env` stays until deleted). Turn `ops.error_reporting` off first.
