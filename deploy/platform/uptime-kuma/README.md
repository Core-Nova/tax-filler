# Uptime Kuma: status page and uptime checks (OP02)

Uptime Kuma 2 (image `docker.io/louislam/uptime-kuma:2.5.13-slim-rootless`, SQLite, one pod) checks the public health URLs of
every environment every 60 seconds and serves a public status page with coarse component names. **Written and validated
offline; not installed**: the owner runs the install script.

| File                                                     | What                                                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `namespace.yaml`, `pvc.yaml`, `deployment.yaml`, ...     | namespace `uptime-kuma` (Pod Security `restricted`), 1 Gi `local-path` volume, Deployment (Recreate), Service |
| `certificate.yaml`                                       | one certificate (issuer `taxfiller-ca`, like Headlamp) for both hosts                                         |
| `ingress/`                                               | applied **last** by the installer: the public host and the admin host (below)                                 |
| `monitors.json`                                          | the declarative list: environments, components, health paths, the status page                                 |
| `load-monitors.mjs`, `monitors-lib.mjs`                  | idempotent loader (Socket.IO API) and its pure helpers                                                        |
| `monitors.test.mjs`                                      | Node tests; also fail when the hosts drift from `scripts/k8s-gen-overlays.mjs`                                |
| `uptime-kuma-admin.env`                                  | git-ignored, made by the installer (login of the Uptime Kuma admin account, mode 600)                         |
| `scripts/vm-k8s-uptime.sh`, `scripts/vm-uptime-check.sh` | install (owner) and offline checks (shared with Renovate, OP06)                                               |

## Install

```bash
pnpm k8s:mem                          # the pod asks for 128 Mi (limit 384 Mi)
pnpm vm vm-uptime-check.sh            # offline: loader dry run, kustomize, kubeconform -strict, Kyverno CLI
pnpm vm vm-k8s-uptime.sh              # namespace, ConfigMap local-ca, workload, hostAliases, account, monitors, then the ingresses
pnpm vm vm-k8s-uptime.sh --monitors-only    # after editing monitors.json
```

What the installer does, in this order, and why:

1. Applies the namespace, creates the ConfigMap `local-ca` from `deploy/k8s/local-ca.crt` (kustomize cannot read outside its
   folder) and applies the workload. `NODE_EXTRA_CA_CERTS` points at that CA, so the checks verify TLS (`ignoreTls: false`).
2. Adds `hostAliases` to the Deployment: every monitored host points at the cluster IP of `ingress-nginx-controller`, because
   `*.taxfiller.localhost` does not resolve inside a pod. The checks therefore go through the real Ingress, TLS and Kong.
3. **Creates the Uptime Kuma admin account itself** through a port forward (`needSetup` / `setup`), with a generated
   password kept only in `uptime-kuma-admin.env`. A fresh Uptime Kuma lets the first visitor create the account, so nothing is exposed before this.
4. Loads `monitors.json` and the status page with the same login (a throw-away `node:22.12.0-alpine` container with
   `socket.io-client`; nothing is added to the repository's dependencies).
5. Applies `ingress/`.

## Hosts

| Host                               | Serves                                                                                                               | Access                                                                                                                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status.taxfiller.localhost`       | only `/` (the status page, through its domain name list), `/status`, `/api/status-page`, `/assets`, `/upload`, icons | public, rate limited to 10 requests/s per IP                                                                                                                                           |
| `status-admin.taxfiller.localhost` | the full UI                                                                                                          | Uptime Kuma login, plus the admin panel's address allow list (`127.0.0.0/8`, `10.42.0.0/16`, `172.16.0.0/12`; narrow it together with `ADMIN_ALLOW` in `scripts/k8s-gen-overlays.mjs`) |

The dashboard, the setup page and the Socket.IO endpoint are not routed on the public host.

## The monitors

`monitors.json` lists **components** (health path, host prefix, public yes/no) and **environments** (host, name prefix,
enabled). Every environment gets every component: 4 x 5 = 20 HTTP monitors, GET, every 60 s, 2 retries, 30 s timeout, 200 to 299.

| Component         | URL                                               | What it proves                                                                                                                  | On the status page |
| ----------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Web application   | `https://<host>/healthz`                          | ingress, nginx of the client (`apps/client`)                                                                                    | yes                |
| Sign-in           | `https://<host>/.well-known/openid-configuration` | ingress, Kong, identity-service                                                                                                 | yes                |
| API               | `https://<host>/api/v1/health`                    | ingress, Kong, BFF                                                                                                              | yes                |
| API with database | `https://<host>/api/v1/health/deep`               | ingress, Kong, BFF, identity-service and its database (OP19; alert `TaxfillerDeepHealthFailing` reads the BFF's request series) | no                 |
| Admin panel       | `https://admin.<host>/healthz`                    | the admin host and its allow list (`apps/admin`)                                                                                | no                 |

Hosts: `prod.taxfiller.localhost`, `taxfiller.localhost` (local-vm), `staging.` and `dev.`; they are the hosts of `ENVS` in
`scripts/k8s-gen-overlays.mjs` plus local-vm, and `monitors.test.mjs` fails if they diverge. Monitors of **staging and dev
are created paused** (`enabled: false`: staging is parked at 0 replicas, dev is synced by hand); flip the flag and run
`--monitors-only` when an environment is in use. Prod has no name prefix (it is the one the status page shows); the others
are named `[local-vm] ...`, `[staging] ...`, `[dev] ...`. The loader matches by name, updates, pauses or resumes, and
**never deletes** (delete a monitor in the UI).

## The status page

Slug `taxfiller`, title "Tax Filler status", one group "Services" with exactly the public components of prod: Web
application, Sign-in, API. The page shows only monitor names and the up/down history. The monitors do not send their URL to the page (`sendUrl` stays off), so no host name,
address or certificate detail is published, and the checks send no cookie, token or body, so no personal data is involved.
Its domain name list holds `status.taxfiller.localhost`, which is what makes `/` show the page.

## Loading without the installer

```bash
node deploy/platform/uptime-kuma/load-monitors.mjs --dry-run       # the plan, no network
node deploy/platform/uptime-kuma/load-monitors.mjs --print-hosts   # the hosts for hostAliases
# against a reachable instance (credentials only from the environment; the file is git-ignored):
KUMA_URL=http://127.0.0.1:3001 KUMA_USER=... KUMA_PASSWORD=... KUMA_CLIENT_DIR=<folder with node_modules/socket.io-client> \
  node deploy/platform/uptime-kuma/load-monitors.mjs --sync
```

**Honest limits.** Uptime Kuma has no official declarative configuration, so the loader uses the Socket.IO events of its own
UI (`needSetup`, `setup`, `login`, `add`, `editMonitor`, `pauseMonitor`, `resumeMonitor`, `getStatusPage`, `addStatusPage`,
`saveStatusPage`). That API is internal and not versioned: the field set follows Uptime Kuma 2.x as remembered and is
**unverified against a running instance** (no install was done); a changed field name shows up as an error message from the
server at the first run, the image tag is pinned for that reason. If the loader fails, create the monitors by hand from the
table above (Add New Monitor, type HTTP(s), the URL, interval 60, retries 2, accepted codes 200-299) and the status page
from "The status page"; `--dry-run` prints the list. The JSON export of Uptime Kuma 1.x (Settings, Backup) is gone in 2.x.

## Notifications and alerts

Nothing receives notifications yet (no mail account or chat bot is set up, same as Alertmanager in `../monitoring`). Add a
notification channel in the UI when one exists. Uptime Kuma is **outside the cluster it watches only partly**: it runs in the
same k3s, so a node loss takes the status page down too; an external probe is not part of this item.

## Memory, disk, removal

Request 128 Mi, limit 384 Mi (Node heap capped at 200 MB), 1 Gi volume `uptime-kuma-data` on drive C:. Remove:
`kubectl delete -k deploy/platform/uptime-kuma/ingress; kubectl delete -k deploy/platform/uptime-kuma` (the namespace goes with
the volume; the admin login file stays until deleted).

## Kyverno

The image prefix `docker.io/louislam/uptime-kuma:` is in `deploy/platform/kyverno/policy-src/image-registries.yaml`
(`pnpm k8s:gen` writes `policies/`), and the namespace `uptime-kuma` is an Audit namespace of the generated policies
(`KYVERNO_EXTRA_AUDIT` in `scripts/k8s-gen-overlays.mjs`). `vm-uptime-check.sh` runs the Kyverno CLI on the rendered Deployment.
