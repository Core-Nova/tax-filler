# tax-filler

Guided tax-return application for Bulgarian individuals, with an accountant mode.
Design, task list and assumptions live in the design document linked from `CLAUDE.md`.

## What runs where

| Part | Where it runs |
| --- | --- |
| Infrastructure (PostgreSQL, Redis, NATS, S3 store, Mailpit) | Docker Engine inside the Ubuntu WSL 2 VM |
| Kotlin services, BFF, client | On the host during development; in containers for the full stack |

Docker Desktop is not used on this machine. See `CLAUDE.md`, section Environment.

## First start

```bash
pnpm install
```

```bash
pnpm infra:up
```

```bash
pnpm infra:test
```

`infra:up` waits until every container is healthy and creates the buckets.
`infra:test` runs nine checks (databases, isolation between service roles, password
protection, buckets).

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm infra:up` / `infra:down` | Start / stop infrastructure, keeping data |
| `pnpm infra:reset` | Stop and delete all local data |
| `pnpm infra:status` | List containers |
| `pnpm lint` | ESLint and Prettier check |
| `pnpm test` | TypeScript, Kotlin and Python tests |
| `pnpm check:secrets` | Refuse staged changes that look like real secrets |

## Local addresses

| Service | Address | Development login |
| --- | --- | --- |
| PostgreSQL | `localhost:5432` | role `<service>_svc`, database `<service>`, password `dev-service` |
| Redis | `localhost:6379` | password `dev-redis` |
| NATS | `localhost:4222`, monitor `localhost:8222` | none |
| S3 store (SeaweedFS) | `http://localhost:8333` | `dev-s3-access` / `dev-s3-secret`, buckets `documents`, `returns` |
| Mailpit | SMTP `localhost:1025`, inbox `http://localhost:8025` | none |

All credentials above are development-only defaults. Override them in a git-ignored
`.env.local` (see `.env.example`).

## Layout

```
apps/client        React Native + Expo app (iOS, Android, web)
apps/bff           TypeScript backend-for-frontend
services/*         Kotlin services and the Python document service
libs/*             Shared Kotlin libraries
packages/*         Shared TypeScript packages
contracts/         OpenAPI and AsyncAPI contracts
infra/             Configuration for local infrastructure
scripts/           Helper scripts
skills/            Tax-law and design skills
```

## Container images

Each deployable builds into its own image; the build context is always the repository root,
so shared code (`libs/`, `buildSrc/`) is copied into the build stage of each service.

| Image | Dockerfile | Port |
| --- | --- | --- |
| `taxfiller/identity-service:dev` | `services/identity-service/Dockerfile` | 8081 |
| `taxfiller/tax-engine:dev` | `services/tax-engine/Dockerfile` | 8083 |
| `taxfiller/filing-service:dev` | `services/filing-service/Dockerfile` | 8084 |
| `taxfiller/bff:dev` | `apps/bff/Dockerfile` | 8080 |
| `taxfiller/client:dev` | `apps/client/Dockerfile` (nginx config: `infra/docker/client-nginx.conf`) | 8080 |

Build inside the VM (all, or the named ones; `--push` also pushes to `localhost:5000` if a registry answers):

```bash
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/docker-build-all.sh | bash -s -- [--push] [name ...]"
```

The client's API address is a build argument: `EXPO_PUBLIC_BFF_URL` (default empty = same origin).
`scripts/docker-smoke.sh` runs all five images on ports 18080-18090 and checks their health.

## Kubernetes (k3s in the VM)

A single-node k3s cluster runs inside the Ubuntu WSL 2 VM next to the Docker Compose
infrastructure (which keeps its own ports; cluster data stores are ClusterIP only).

| Part | Choice |
| --- | --- |
| k3s | `v1.34.13+k3s1`, Traefik disabled, systemd service, kubeconfig at `~/.kube/config` of user `dev` |
| Registry | Docker container `taxfiller-registry` (`registry:2`) on `localhost:5000`; k3s pulls through `/etc/rancher/k3s/registries.yaml` |
| Ingress | ingress-nginx `controller-v1.14.5`, Service type LoadBalancer (k3s ServiceLB on VM ports 80 and 443) |
| Certificates | cert-manager `v1.20.5`; chain self-signed issuer, CA `taxfiller-local-ca`, issuer `taxfiller-ca`, certificate `taxfiller.localhost` (secret `taxfiller-tls`) |
| Data (namespace `taxfiller-data`) | PostgreSQL 16, Redis 7, NATS 2.10 (JetStream), SeaweedFS 4.53 (S3, buckets `documents` and `returns`), Mailpit, all StatefulSets with local-path volumes and a default-deny NetworkPolicy that admits only namespace `taxfiller` |

```bash
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-install.sh | bash"
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-data.sh | bash"
node scripts/k8s-check.mjs
```

`vm-k8s-install.sh` and `vm-k8s-data.sh` are idempotent. `k8s-check.mjs` runs
`vm-k8s-check.sh` in the VM and then checks that Windows `localhost:443` is forwarded.
`vm-k8s-uninstall.sh` removes k3s and the registry container (Docker Compose is untouched).

Manifests: `deploy/k8s/base` (namespaces, issuers, data stores; per-service app manifests are
added later under `base/apps`, see its README) and `deploy/k8s/overlays/local-vm` (the overlay
that is applied). Development secrets come from `deploy/k8s/overlays/local-vm/secrets.env`
(git-ignored, created from `secrets.env.example` on first run) through a Kustomize `secretGenerator`.

Notes:

- Ports 80 and 443 are held by a small systemd service (`taxfiller-port-holder`) because ServiceLB
  only adds iptables rules and WSL forwards a port to Windows only when something listens on it.
- The CA certificate is exported to `deploy/k8s/local-ca.crt` (public part, git-ignored). Trusting
  it is a manual step: import it into the Windows "Trusted Root Certification Authorities" store
  if you want browsers to accept `https://taxfiller.localhost`. Nothing is installed automatically.
- Push images with `docker push localhost:5000/<name>:<tag>` inside the VM and reference them as
  `localhost:5000/<name>:<tag>` in manifests.

## End-to-end tests

Playwright journeys (sign-up and sign-in, employee, freelancer, back-and-change, validation) run
in a real Chromium against the **already running** local stack: web app on :8082, BFF :8080,
identity-service :8081, Mailpit :8025, plus tax-engine and filing-service. Each test registers a
fresh user, so tests are independent and need no clean-up.

```
pnpm --filter @taxfiller/e2e exec playwright install chromium   # once
pnpm e2e                                                        # mobile and desktop projects
```

The HTML report lands in `packages/e2e/playwright-report/` (git-ignored).
