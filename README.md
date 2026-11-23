# tax-filler

Guided tax-return application for Bulgarian individuals, with an accountant mode.
Design, task list and assumptions live in the design document linked from `CLAUDE.md`.

## What runs where

| Part                                                        | Where it runs                                                    |
| ----------------------------------------------------------- | ---------------------------------------------------------------- |
| Infrastructure (PostgreSQL, Redis, NATS, S3 store, Mailpit) | Docker Engine inside the Ubuntu WSL 2 VM                         |
| Kotlin services, BFF, client                                | On the host during development; in containers for the full stack |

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

| Command                        | What it does                                      |
| ------------------------------ | ------------------------------------------------- |
| `pnpm infra:up` / `infra:down` | Start / stop infrastructure, keeping data         |
| `pnpm infra:reset`             | Stop and delete all local data                    |
| `pnpm infra:status`            | List containers                                   |
| `pnpm lint`                    | ESLint and Prettier check                         |
| `pnpm test`                    | TypeScript, Kotlin and Python tests               |
| `pnpm check:secrets`           | Refuse staged changes that look like real secrets |

## Local addresses

| Service              | Address                                              | Development login                                                  |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------------------ |
| PostgreSQL           | `localhost:5432`                                     | role `<service>_svc`, database `<service>`, password `dev-service` |
| Redis                | `localhost:6379`                                     | password `dev-redis`                                               |
| NATS                 | `localhost:4222`, monitor `localhost:8222`           | none                                                               |
| S3 store (SeaweedFS) | `http://localhost:8333`                              | `dev-s3-access` / `dev-s3-secret`, buckets `documents`, `returns`  |
| Mailpit              | SMTP `localhost:1025`, inbox `http://localhost:8025` | none                                                               |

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

| Image                            | Dockerfile                                                                | Port |
| -------------------------------- | ------------------------------------------------------------------------- | ---- |
| `taxfiller/identity-service:dev` | `services/identity-service/Dockerfile`                                    | 8081 |
| `taxfiller/tax-engine:dev`       | `services/tax-engine/Dockerfile`                                          | 8083 |
| `taxfiller/filing-service:dev`   | `services/filing-service/Dockerfile`                                      | 8084 |
| `taxfiller/bff:dev`              | `apps/bff/Dockerfile`                                                     | 8080 |
| `taxfiller/client:dev`           | `apps/client/Dockerfile` (nginx config: `infra/docker/client-nginx.conf`) | 8080 |

Build inside the VM (all, or the named ones; `--push` also pushes to `localhost:5000` if a registry answers):

```bash
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/docker-build-all.sh | bash -s -- [--push] [name ...]"
```

The client's API address is a build argument: `EXPO_PUBLIC_BFF_URL` (default empty = same origin).
`scripts/docker-smoke.sh` runs all five images on ports 18080-18090 and checks their health.

## Kubernetes (k3s in the VM)

A single-node k3s cluster runs inside the Ubuntu WSL 2 VM next to the Docker Compose
infrastructure (which keeps its own ports; cluster data stores are ClusterIP only).

| Part                              | Choice                                                                                                                                                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| k3s                               | `v1.34.13+k3s1`, Traefik disabled, systemd service, kubeconfig at `~/.kube/config` of user `dev`                                                                                                                                 |
| Registry                          | Docker container `taxfiller-registry` (`registry:2`) on `localhost:5000`; k3s pulls through `/etc/rancher/k3s/registries.yaml`                                                                                                   |
| Ingress                           | ingress-nginx `controller-v1.14.5`, Service type LoadBalancer (k3s ServiceLB on VM ports 80 and 443)                                                                                                                             |
| Certificates                      | cert-manager `v1.20.5`; chain self-signed issuer, CA `taxfiller-local-ca`, issuer `taxfiller-ca`, certificate `taxfiller.localhost` (secret `taxfiller-tls`)                                                                     |
| Data (namespace `taxfiller-data`) | PostgreSQL 16, Redis 7, NATS 2.10 (JetStream), SeaweedFS 4.53 (S3, buckets `documents` and `returns`), Mailpit, all StatefulSets with local-path volumes and a default-deny NetworkPolicy that admits only namespace `taxfiller` |

```bash
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-install.sh | bash"
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-data.sh | bash"
node scripts/k8s-check.mjs
```

One command brings the whole stack up and checks it end to end (install, build and push images, data,
apps, data check, app check, a 65 s wait for the login rate limit, sign-in smoke test):

```bash
pnpm k8s:up                   # full run; prints the time per step and a summary table
pnpm k8s:up -- --skip-build   # reuse the images already in the registry
pnpm k8s:down                 # stops the apps only; data, secrets and certificate stay
pnpm k8s:down -- --data       # also deletes the data namespace and ALL its volumes (no prompt)
pnpm k8s:down -- --uninstall  # removes k3s and the registry (vm-k8s-uninstall.sh)
pnpm k8s:check                # the check script alone
pnpm k8s:smoke                # the sign-in smoke test alone
```

`k8s:up` stops at the first failing step and keeps the VM awake (a background `sleep` in the VM) while it
runs. `k8s:down` deletes only what the per-app kustomizations under `deploy/k8s/base/apps/` contain
(Deployments, Services, ConfigMaps, Ingress, Kong config, network policies); databases and stored
files are kept unless `--data` is given.

`vm-k8s-install.sh` and `vm-k8s-data.sh` are idempotent. `k8s-check.mjs` runs
`vm-k8s-check.sh` in the VM and then checks that Windows `localhost:443` is forwarded.
`vm-k8s-uninstall.sh` removes k3s and the registry container (Docker Compose is untouched).

Manifests: `deploy/k8s/base` (namespaces, issuers, data stores, apps) and `deploy/k8s/overlays/local-vm` (the overlay
that is applied). Development secrets come from `deploy/k8s/overlays/local-vm/secrets.env`
(git-ignored, created from `secrets.env.example` on first run) through a Kustomize `secretGenerator`.

### Environments and GitOps

Besides `overlays/local-vm` there are generated `dev`, `staging` and `prod` overlays (own namespaces
`taxfiller-<env>[-data]`, hosts `<env>.taxfiller.localhost`; prod is `prod.taxfiller.localhost` until
local-vm is retired), delivered by Argo CD from a Gitea that runs in the cluster:
`https://argocd.taxfiller.localhost`, `https://git.taxfiller.localhost`,
`https://headlamp.taxfiller.localhost`. `pnpm git:sync` pushes `main` to Gitea; `pnpm k8s:park <env>`,
`pnpm k8s:unpark <env>` and `pnpm k8s:mem` manage memory; `pnpm k8s:gen` and `pnpm k8s:render` regenerate
and validate the overlays. Details, credentials locations and URLs: [deploy/README.md](deploy/README.md).

### Applications

The five images plus Kong run in namespace `taxfiller`; `https://taxfiller.localhost` is the only
public address (ingress-nginx terminates TLS with `taxfiller-tls`).

```
browser -> ingress-nginx -+-> client (nginx, /)
                          +-> Kong 3.8.0 (DB-less) -+-> bff:8080        /api
                                                    +-> identity:8081   /oauth2 /login /logout /.well-known /userinfo /connect
bff -> identity (token, JWKS), filing-service -> tax-engine; tax-engine and filing -> identity (JWKS)
```

```bash
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/docker-build-all.sh | bash -s -- --push"
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-apps.sh | bash"            # add -s -- --restart after a rebuild
wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-apps-check.sh | bash"
node scripts/smoke-cluster.mjs      # full sign-in over HTTPS from Windows (wait a minute after the check script)
```

- One folder per service in `deploy/k8s/base/apps/<name>/` (Deployment, Service, ConfigMap), each
  applicable alone with `kubectl apply -k`; wired into `base/kustomization.yaml`. Images are
  `localhost:5000/taxfiller/<name>:dev` with `imagePullPolicy: Always`; use `vm-k8s-apps.sh --restart`
  to roll them after pushing a new build.
- Configuration is by environment variables in the ConfigMaps; no service code is changed. Token issuer
  everywhere is `https://taxfiller.localhost`; tax-engine and filing-service fetch signing keys from
  `http://identity-service.taxfiller.svc:8081/oauth2/jwks`; the BFF uses `IDENTITY_INTERNAL_URL` for
  back-channel calls. Cookies: `__Host-tf_session` (BFF) and `__Host-identity`, both Secure.
- Secrets: DB and Redis passwords come from `data-credentials`; the BFF client secret from
  `app-credentials`, generated by the overlay from `overlays/local-vm/app-secrets.env` (git-ignored,
  created from the `.example` on first run; development values only).
- Kong (`apps/kong/kong.yml`, ConfigMap): `/api` 300 requests per minute per IP, `/login` 5 per
  minute per IP (rate-limiting plugin, policy `redis`, password via Kong's env vault), `X-Request-Id`
  kept or generated and echoed (correlation-id plugin), `X-Forwarded-*` from ingress-nginx trusted.
  The login limit is also reached by running the check script: wait a minute before signing in again.
- Network policies (`apps/policies`): default deny ingress in `taxfiller`; allowed hops are
  ingress-nginx -> client and Kong; Kong -> bff and identity; bff -> identity and filing;
  filing -> tax-engine; bff, filing and tax-engine -> identity (JWKS). Egress is open.
- Pod hardening: non-root, no privilege escalation, all capabilities dropped, read-only root
  filesystem (emptyDir on `/tmp`), RuntimeDefault seccomp, `enableServiceLinks: false` (a Service named
  `kong` would otherwise inject `KONG_PORT`, which Kong reads as configuration).
- Mailpit is not exposed; `smoke-cluster.mjs` reaches it through `kubectl port-forward` run in the VM.
  Notes:

- Ports 80 and 443 are held by a small systemd service (`taxfiller-port-holder`) because ServiceLB
  only adds iptables rules and WSL forwards a port to Windows only when something listens on it.
- The CA certificate is exported to `deploy/k8s/local-ca.crt` (public part, git-ignored). Trusting
  it is a manual step: import it into the Windows "Trusted Root Certification Authorities" store
  if you want browsers to accept `https://taxfiller.localhost`. Nothing is installed automatically.
- Push images with `docker push localhost:5000/<name>:<tag>` inside the VM and reference them as
  `localhost:5000/taxfiller/<name>:dev` in manifests.

### Resource budget

Measured in the VM after `pnpm k8s:up -- --skip-build`, with the Docker Compose dev stack running
(the VM has 15.4 GiB). Memory in MiB.

| Pod (top 10 by memory)   | Namespace      | Memory |
| ------------------------ | -------------- | -----: |
| identity-service         | taxfiller      |    326 |
| filing-service           | taxfiller      |    260 |
| tax-engine               | taxfiller      |    203 |
| kong                     | taxfiller      |    183 |
| ingress-nginx-controller | ingress-nginx  |    152 |
| seaweedfs                | taxfiller-data |     94 |
| postgres                 | taxfiller-data |     76 |
| bff                      | taxfiller      |     62 |
| metrics-server           | kube-system    |     24 |
| cert-manager             | cert-manager   |     23 |

| Total                                     |               Memory |
| ----------------------------------------- | -------------------: |
| Cluster (`kubectl top nodes`, k3s node)   | 5171 (32% of the VM) |
| Pods, all namespaces (sum)                |                 1480 |
| Docker Compose stack (5 containers)       |                  353 |
| Registry container (`taxfiller-registry`) |                   26 |
| VM total (`free -m`)                      |                15797 |
| VM used / available (`free -m`)           |         3376 / 12420 |

Whole stack (cluster node + Compose + registry) is about 5550 MiB, roughly 35% of VM memory, so it is
under the 60% target and the VM has room. The node figure and `free` use different counters, so they do
not add up exactly.

## End-to-end tests

Playwright journeys (sign-up and sign-in, employee, freelancer, back-and-change, validation) run
in a real Chromium against the **already running** local stack: web app on :8082, BFF :8080,
identity-service :8081, Mailpit :8025, plus tax-engine and filing-service. Each test registers a
fresh user, so tests are independent and need no clean-up.

```
pnpm --filter @taxfiller/e2e exec playwright install chromium   # once
pnpm e2e                                                        # mobile and desktop projects
```

The same suite also runs against the k3s cluster at `https://taxfiller.localhost` (it must be up,
see `node scripts/k8s-check.mjs`). One switch, `E2E_TARGET=local` (default) or `cluster`, derives
every URL, the session cookie name (`tf_session` vs `__Host-tf_session`, Secure) and Mailpit.

```
pnpm --filter @taxfiller/e2e test:cluster
```

In cluster mode Playwright's `globalSetup` starts `kubectl port-forward svc/mailpit 18025:8025` in
the VM and stops it afterwards. The browser ignores certificate errors only because the CA is the
local one (Chromium cannot use `NODE_EXTRA_CA_CERTS`); `tls.spec.ts` verifies the chain against
`deploy/k8s/local-ca.crt` with Node. Kong allows 5 `/login` requests per minute per IP, so the
cluster run uses one worker and the sign-in fixture paces itself (and retries on 429), which makes a
run take several minutes; the cluster rate limit is not weakened.

The HTML report lands in `packages/e2e/playwright-report/` (git-ignored).

## Continuous integration

GitHub Actions, `.github/workflows/ci.yml`, on pull requests and pushes to `main` (it runs once the
repository is on GitHub; Gitea has no workflow yet). CI never deploys and needs no secrets: delivery is
GitOps (see `deploy/README.md`).

A `changes` job runs `scripts/ci-affected.mjs` on `git diff --name-only <base>...HEAD` and prints the jobs to
run as JSON; the other jobs fan out over it, so a change builds only what it can affect:

| Changed                                                                               | Runs                                                                                                                                         |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `services/<name>` (Kotlin)                                                            | `:services:<name>:check` (compile, ktlint, detekt, tests, `verifyModuleBoundaries`)                                                          |
| `libs/<x>`                                                                            | that lib and every project that depends on it, also through another lib (read from `project(...)` in the build files and `buildSrc` plugins) |
| `buildSrc/`, `gradle/`, `settings.gradle.kts`, `config/detekt/`, `tools/detekt-rules` | every Kotlin project                                                                                                                         |
| `apps/*`, `packages/*`                                                                | the package and its `workspace:*` dependents: eslint, prettier, `typecheck`, `test` (Playwright e2e is only type-checked)                    |
| root `package.json`, `pnpm-lock.yaml`, eslint, prettier or tsconfig config            | every TypeScript package                                                                                                                     |
| `services/document-service`                                                           | ruff, code shape, import-linter, pytest (uv, Tesseract)                                                                                      |
| `contracts/`                                                                          | contract lint, the tax-engine contract test, the client rule-pack test                                                                       |
| `flags/`                                                                              | `pnpm flags:check`, `libs/flags` and its dependents, `packages/flags` and the client                                                         |
| `scripts/`                                                                            | eslint and the script tests                                                                                                                  |
| any `*.md`, `docs/`                                                                   | `pnpm docs:check` (a docs-only change runs nothing else)                                                                                     |
| `docker-compose.yml`, `infra/`                                                        | every project whose tests use a container                                                                                                    |
| the workflow or `scripts/ci-affected*`                                                | everything                                                                                                                                   |

Projects whose tests need PostgreSQL, NATS, Redis, S3 or Mailpit get exactly those containers: the script
finds the ports and URLs in the project's tests and config (5432, 4222, 6379, 8333, 1025/8025) and the job
runs `docker compose up -d --wait <names>` from the repository's own `docker-compose.yml`, so the databases,
roles and development passwords are the local ones. Preview the plan locally:

```
pnpm ci:affected --base origin/main        # or --all, or file names; add nothing to a hand-kept list
pnpm ci:test                               # the script's tests
```

The one hand-kept table in the script is `CROSS_LINKS` (files that a test of another language reads, such as
`contracts/openapi/tax-engine.yaml`); a test fails when a link no longer matches the test that reads it.
