# tax-filler

Guided tax-return application for Bulgarian individuals (form 2001), with an accountant mode. One monorepo:
Kotlin services, a Python document scanner, a TypeScript BFF, an Expo client (phone and web) and an admin panel.
Design, task list and assumptions live in the design document linked from `CLAUDE.md`.

The repository runs on **macOS, Linux and Windows**. Pick one of three ways to run it:

| Way                           | What runs where                                                                                                             | Use it for                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **A. Local development**      | Data stores in Docker containers; every service, the BFF and the web app as normal processes on your machine                | Day-to-day work, unit and end-to-end tests                                     |
| **B. Containers**             | Everything in Docker containers: every service, the BFF, the web app, the admin panel and the data stores (`pnpm stack:up`) | Using the whole app without a build set-up, checking an image before deploying |
| **C. Local Kubernetes (k3s)** | The whole stack in a single-node k3s cluster on a Linux host, with HTTPS, Kong, Argo CD and Gitea                           | Testing deployment, GitOps and production-like set-ups                         |

Most people only need **A**. It needs Docker for the data stores and nothing else from the container world.

## Getting started

### 1. Install the tools

| Tool                | Version | macOS (Homebrew)                                          | Linux (Ubuntu/Debian)                                    | Windows                                         |
| ------------------- | ------- | --------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------- |
| Git                 | 2.x     | `xcode-select --install`                                  | `sudo apt install git`                                   | `winget install Git.Git`                        |
| Node.js             | 22+     | `brew install node@22`                                    | [nodejs.org](https://nodejs.org) or `nvm install 22`     | `winget install OpenJS.NodeJS.LTS`              |
| pnpm                | 12      | `corepack enable` (the version comes from `package.json`) | `corepack enable`                                        | `corepack enable`                               |
| JDK                 | 21      | `brew install --cask temurin@21`                          | `sudo apt install openjdk-21-jdk`                        | `winget install EclipseAdoptium.Temurin.21.JDK` |
| uv (Python 3.12)    | any     | `brew install uv`                                         | `curl -LsSf https://astral.sh/uv/install.sh \| sh`       | `winget install astral-sh.uv`                   |
| Docker with Compose | 24+     | `brew install lima`, then `pnpm vm:create` (see below)    | [Docker Engine](https://docs.docker.com/engine/install/) | Docker Engine inside WSL 2 (see below)          |
| Tesseract 5         | 5.x     | `brew install tesseract`                                  | `sudo apt install tesseract-ocr`                         | `winget install UB-Mannheim.TesseractOCR`       |

Gradle is not installed: `./gradlew` (macOS, Linux) or `.\gradlew.bat` (Windows) downloads it. Python is not installed
by hand either: `uv` fetches 3.12. Tesseract needs only the program: its Bulgarian, English and orientation data (16 MB, not
versioned) is fetched by `pnpm setup` or `pnpm ocr:data` into `services/document-service/tessdata`, from a pinned release and
checked by SHA-256. Without it every scan of a photo fails; the scanner and its tests use it.

**Windows:** Docker runs inside WSL 2, not Docker Desktop: `wsl --install -d Ubuntu-24.04`, then install Docker Engine in
that Ubuntu. `pnpm infra:*` and `pnpm stack:*` call `docker` through `wsl` (distribution in `TAXFILLER_LINUX`, default
`wsl:Ubuntu-24.04`). Details for the owner's machine are in `CLAUDE.md`, section Environment.

**Mac with Apple silicon:** `brew bundle` installs all of the above, `pnpm vm:create` makes the Linux VM that runs the containers
(Ubuntu 24.04 with Docker Engine, sized for a Mac with 36 GB). Steps, memory table and the alternatives:
[deploy/vm/README.md](deploy/vm/README.md). Every image and tool has an ARM build; the set-up has not been run on a real Mac yet.

### 2. Clone and set up

```bash
git clone https://github.com/Core-Nova/tax-filler.git
cd tax-filler
pnpm install
pnpm setup
```

`pnpm setup` does, in order:

1. `pnpm setup:check`: checks every tool above and prints the install command for your system if one is missing.
2. `pnpm infra:up`: starts PostgreSQL, Redis, NATS, the S3 store (SeaweedFS) and Mailpit in Docker, waits until each is
   healthy and creates the S3 buckets. The databases, one per service with its own role, are created by
   `infra/postgres` on first start.
3. `pnpm infra:test`: nine checks (databases, isolation between service roles, passwords, buckets).
4. `uv sync` in `services/document-service`: the Python environment.
5. Installs Chromium for the Playwright end-to-end tests.

Each step can also be run alone. Nothing needs a password or account: every credential is a development default from
`.env.example`; override any of them in a git-ignored `.env.local`.

### 3. Run everything (way A)

```bash
pnpm dev:stack
```

To use the app by hand (sign-up codes, uploads, accountant and firm), see
[docs/operations/local-use.md](docs/operations/local-use.md). This builds the Kotlin services once, then starts every service, the BFF and the web app in one terminal, each line
prefixed with its name. Open http://localhost:8082 when the web app says it is ready. Ctrl+C stops everything.
Options: `-- --only identity,tax-engine,filing,bff,web` (just these), `-- --no-build` (reuse the last build),
`-- --e2e` (raise identity's password-reset limit for repeated end-to-end runs and turn on the flags the e2e specs need: `identity.phone_number`, `notifications.sms` with the http text sink, `admin.email_templates`, `firm.work`, `firm.document_requests`). The JVMs get `mail.smtp.localhost=localhost` (no slow reverse lookup of the host name) and the BFF a 3 s connect timeout (`DOWNSTREAM_CONNECT_TIMEOUT_MS`) for the first call on a cold JVM; `gradle.properties` sizes Gradle (3 GB) and the Kotlin daemon (2 GB) for building all services.

**From a clean checkout to a smoke result in one command:** `pnpm stack:smoke` checks the tools (and says how to fix
what is missing), runs `pnpm install --frozen-lockfile` when `node_modules` is missing or older than the lock file,
`pnpm infra:up`, starts the stack as `dev:stack -- --e2e --logs`, waits for the BFF, identity, the web app (8082) and
every service's health, runs the `@smoke` suite and the log audit, and stops only what it started. Options:
`-- --keep` (leave the stack running), `--skip-install`, `--no-build`, `--timeout <seconds>`. It stops with exit 3 if
a stack port is already in use (another stack is running; it is left alone). Exit: the smoke result, 4 for a log-audit
finding, 2 for a missing tool, 5 if a service did not come up.

To work on one part, start the rest with `dev:stack --only …` and run that part by hand, with the command in its
README (table below).

### 4. Test

| What                         | Command                            | Needs                                                    |
| ---------------------------- | ---------------------------------- | -------------------------------------------------------- |
| Lint (TS, contracts, format) | `pnpm lint`                        | nothing running                                          |
| TypeScript tests             | `pnpm test:ts`                     | nothing running                                          |
| Kotlin tests (all)           | `pnpm test:kotlin`                 | `pnpm infra:up` (services test against PostgreSQL, NATS) |
| One Kotlin service or lib    | `./gradlew :services:<name>:check` | `pnpm infra:up`                                          |
| Python tests                 | `pnpm test:python`                 | Tesseract for the OCR tests                              |
| Python lint                  | `pnpm lint:python`                 | nothing running                                          |
| End-to-end (Playwright)      | `pnpm e2e`                         | the whole stack: `pnpm dev:stack -- --e2e`               |
| Everything except end-to-end | `pnpm lint`, then `pnpm test`      | `pnpm infra:up`                                          |
| What CI would run            | `pnpm ci:affected`                 | nothing running                                          |

On Windows write `.\gradlew.bat` for `./gradlew`.

### Troubleshooting

- **A port is taken** (5432, 6379, 4222, 8025, 8333 or 8080–8097): another PostgreSQL or app is running. Stop it, or
  move the container ports in `.env.local` (`POSTGRES_PORT=…`) and point the services at them.
- **`docker` not found or not running**: start the VM (`pnpm vm:start` on macOS) or the Docker service (Linux),
  then `pnpm setup:check`.
- **Start again from empty databases**: `pnpm infra:reset`, then `pnpm infra:up`.
- **The web app shows an old screen after new route files**: stop it and run it with `--clear` (see `apps/client`).
- **Permission denied on `./gradlew` or a script**: `chmod +x gradlew scripts/*.sh` (git keeps the executable bit; a
  copy made without git may lose it).

## The parts and their ports

| Part                                                            | Language         | Port | README                                                     |
| --------------------------------------------------------------- | ---------------- | ---- | ---------------------------------------------------------- |
| [BFF](apps/bff/README.md)                                       | TypeScript       | 8080 | API for the apps, sessions, calls the services             |
| [identity-service](services/identity-service/README.md)         | Kotlin           | 8081 | accounts, sign-in, tokens                                  |
| [web app / client](apps/client/README.md)                       | TypeScript, Expo | 8082 | the taxpayer and accountant app (web, iOS, Android)        |
| [tax-engine](services/tax-engine/README.md)                     | Kotlin           | 8083 | questions and tax rules per year (stateless)               |
| [filing-service](services/filing-service/README.md)             | Kotlin           | 8084 | tax cases, answers, details                                |
| [document-service](services/document-service/README.md)         | Python           | 8085 | upload and scan documents (API and worker)                 |
| [notification-service](services/notification-service/README.md) | Kotlin           | 8086 | emails                                                     |
| [admin-service](services/admin-service/README.md)               | Kotlin           | 8087 | feature flags and admin data                               |
| [admin panel](apps/admin/README.md)                             | TypeScript       | 8088 | staff web app                                              |
| [submission-service](services/submission-service/README.md)     | Kotlin           | 8089 | prepared return (PDF, XML) and submission                  |
| [audit-service](services/audit-service/README.md)               | Kotlin           | 8090 | who saw or changed what                                    |
| [practice-service](services/practice-service/README.md)         | Kotlin           | 8091 | firms, their clients, engagement letters                   |
| [work-service](services/work-service/README.md)                 | Kotlin           | 8092 | jobs, tasks, meetings and deadlines of a firm              |
| [conversation-service](services/conversation-service/README.md) | Kotlin           | 8093 | messages, comments and mail of a firm                      |
| [compliance-service](services/compliance-service/README.md)     | Kotlin           | 8094 | client due diligence of a firm                             |
| [insights-service](services/insights-service/README.md)         | Kotlin           | 8095 | read models: Today, reports, planner, search (AX12)        |
| [billing-service](services/billing-service/README.md)           | Kotlin           | 8096 | firm invoicing and payments (AX10)                         |
| [accounting-service](services/accounting-service/README.md)     | Kotlin           | 8097 | bookkeeping, payroll and corporate tax of a firm's clients |
| [api-gateway](services/api-gateway/README.md)                   | Kong (config)    | 8000 | the edge in Kubernetes; optional in ways A and B           |

Every service has the same four pieces, checked by `scripts/service-setup.test.mjs`: a Dockerfile in its folder, an entry in
the image build, a container in `docker-compose.apps.yml` and a Deployment in `deploy/k8s/base/apps`.

Shared code: `libs/` (Kotlin), `packages/` (TypeScript). Every folder's README is listed in [docs/README.md](docs/README.md).

## Everyday commands

| Command                        | What it does                                      |
| ------------------------------ | ------------------------------------------------- |
| `pnpm infra:up` / `infra:down` | Start / stop the data stores, keeping data        |
| `pnpm infra:reset`             | Stop and delete all local data                    |
| `pnpm infra:status`            | List containers                                   |
| `pnpm dev:stack`               | Run every service and the web app (way A)         |
| `pnpm stack:up` / `stack:down` | Run / stop everything as containers (way B)       |
| `pnpm mobile:dev`              | Expo for a real phone, pointed at this machine    |
| `pnpm mobile:web`              | Web app on the LAN address for a phone browser    |
| `pnpm setup:check`             | Check the installed tools                         |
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

Every service in `services/` has a `Dockerfile` in its folder, as do `apps/bff`, `apps/client` and `apps/admin` (image
`admin-web`); the scanner worker `document-worker-bg` is a target of document-service's. All images are named
`taxfiller/<name>:dev`, run without root and build for Intel, AMD and ARM.

**Way B.** Run all of them, with the data stores:

```bash
pnpm stack:up                  # builds the images that are missing, starts everything, waits until each is healthy
pnpm stack:up -- --e2e         # the same with every feature switched on, as dev:stack -- --e2e
pnpm stack:up -- --build bff   # after a change: build these images again (no name: all of them)
pnpm stack:status              # state per container; pnpm stack:logs -- <name> for its output
pnpm stack:down                # stops the applications, keeps the data stores and all data
```

The app is on <http://localhost:8082>, the admin panel on <http://localhost:8088>. Also `-- --gateway` (Kong on 8000) and
`-- --scan` (malware scan of uploads with ClamAV). It uses the ports and the databases of way A, so run one of the two.
The containers are described in `docker-compose.apps.yml`, which `pnpm stack:gen` writes from the cluster manifests, so a new
setting is made once, in `deploy/k8s/base/apps`.

Only build (all images, or the named ones; `--push` also pushes to the cluster's registry `localhost:5000`):

```bash
pnpm vm docker-build-all.sh [--push] [name ...]
```

The client's API address is a build argument: `EXPO_PUBLIC_BFF_URL` (default empty = same origin).

## Kubernetes (way C: k3s on the Linux host)

A single-node k3s cluster runs on the Linux host next to the Docker Compose infrastructure (which keeps its own ports;
cluster data stores are ClusterIP only).

### The Linux host

k3s needs Linux with systemd. Every Kubernetes command (`pnpm k8s:*`, `pnpm vm <script>`) runs its shell scripts there
through `scripts/lib/linux-host.mjs`, chosen by `TAXFILLER_LINUX`:

| Your machine | Linux host                                     | `TAXFILLER_LINUX` (default first) | Create it once                                                             |
| ------------ | ---------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------- |
| Linux        | this machine                                   | `local`                           | nothing                                                                    |
| Windows      | WSL 2 distribution                             | `wsl:Ubuntu-24.04`                | `wsl --install -d Ubuntu-24.04`, enable systemd, `pnpm vm vm-provision.sh` |
| macOS        | [Lima](https://lima-vm.io) virtual machine     | `lima:taxfiller`                  | `brew install lima`, `pnpm vm:create`                                      |
| macOS        | or an [OrbStack](https://orbstack.dev) machine | `orb:taxfiller`                   | the same with `TAXFILLER_LINUX=orb:taxfiller` set                          |

The repository must be visible inside the Linux host at a path the helper knows: WSL sees `C:\…` as `/mnt/c/…`;
Lima gets this repository, writable, at the same path (nothing else of your files), OrbStack your home folder. `pnpm vm --where`
prints the target and path; `pnpm setup:check -- --k8s` checks that it answers. The cluster's ports 80 and 443 reach your
`localhost` through the port forwarding of WSL, Lima or OrbStack. Sizes and details: [deploy/vm/README.md](deploy/vm/README.md).
**The macOS set-up is written from the tools' documentation and not yet tried on a Mac**; the Windows set-up is in daily use.

Kubernetes extras on your machine: `kubectl` (for `pnpm k8s:render`); `kubeconform` is used from the Linux host when not
installed locally.

| Part                              | Choice                                                                                                                                                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| k3s                               | `v1.34.13+k3s1`, Traefik disabled, systemd service, kubeconfig at `~/.kube/config` of user `dev`                                                                                                                                 |
| Registry                          | Docker container `taxfiller-registry` (`registry:2`) on `localhost:5000`; k3s pulls through `/etc/rancher/k3s/registries.yaml`                                                                                                   |
| Ingress                           | ingress-nginx `controller-v1.14.5`, Service type LoadBalancer (k3s ServiceLB on VM ports 80 and 443)                                                                                                                             |
| Certificates                      | cert-manager `v1.20.5`; chain self-signed issuer, CA `taxfiller-local-ca`, issuer `taxfiller-ca`, certificate `taxfiller.localhost` (secret `taxfiller-tls`)                                                                     |
| Data (namespace `taxfiller-data`) | PostgreSQL 16, Redis 7, NATS 2.10 (JetStream), SeaweedFS 4.53 (S3, buckets `documents` and `returns`), Mailpit, all StatefulSets with local-path volumes and a default-deny NetworkPolicy that admits only namespace `taxfiller` |

```bash
pnpm vm vm-k8s-install.sh
pnpm vm vm-k8s-data.sh
pnpm k8s:check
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

`k8s:up` stops at the first failing step and, on WSL, keeps the VM awake (a background `sleep` in the VM) while it
runs. `k8s:down` deletes only what the per-app kustomizations under `deploy/k8s/base/apps/` contain
(Deployments, Services, ConfigMaps, Ingress, Kong config, network policies); databases and stored
files are kept unless `--data` is given.

`vm-k8s-install.sh` and `vm-k8s-data.sh` are idempotent. `k8s-check.mjs` runs
`vm-k8s-check.sh` on the Linux host and then checks that `localhost:443` on your machine is forwarded.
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

All images plus Kong run in namespace `taxfiller`; `https://taxfiller.localhost` is the only
public address (ingress-nginx terminates TLS with `taxfiller-tls`).

```
browser -> ingress-nginx -+-> client (nginx, /)
                          +-> Kong 3.8.0 (DB-less) -+-> bff:8080        /api
                                                    +-> identity:8081   /oauth2 /login /logout /.well-known /userinfo /connect
bff -> identity (token, JWKS), filing-service -> tax-engine; tax-engine and filing -> identity (JWKS)
```

```bash
pnpm vm docker-build-all.sh --push
pnpm vm vm-k8s-apps.sh              # add --restart after a rebuild
pnpm vm vm-k8s-apps-check.sh
pnpm k8s:smoke                      # full sign-in over HTTPS from your machine (wait a minute after the check script)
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
- Mailpit is not exposed; `smoke-cluster.mjs` reaches it through `kubectl port-forward` run on the Linux host.
  Notes:

- Ports 80 and 443 are held by a small systemd service (`taxfiller-port-holder`) because ServiceLB
  only adds iptables rules and WSL, Lima or OrbStack forwards a port only when something listens on it.
- The CA certificate is exported to `deploy/k8s/local-ca.crt` (public part, git-ignored). Trusting
  it is a manual step if you want browsers to accept `https://taxfiller.localhost`: on Windows import it into
  "Trusted Root Certification Authorities"; on macOS
  `sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain deploy/k8s/local-ca.crt`;
  on Ubuntu copy it to `/usr/local/share/ca-certificates/` and run `sudo update-ca-certificates`. Nothing is
  installed automatically.
- Push images with `docker push localhost:5000/<name>:<tag>` on the Linux host and reference them as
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

#### Budget for several environments (S20)

`pnpm k8s:budget` adds up memory requests and limits times replicas (HPA `minReplicas` where there is an HPA) of every
Deployment and StatefulSet in the rendered manifests of local-vm, dev, staging and prod, plus the platform, and
prints which combinations of environments fit in the VM. It needs no cluster: it renders with `kubectl kustomize`
(here or, if kubectl is missing, on the Linux host); local-vm is rendered from `deploy/k8s/base`, because its
overlay only adds Secrets from git-ignored files and flag patches. VM memory: `--vm-gb 22` or `TAXFILLER_VM_GB`
(default 15). "Fits" means the requests, which match the measurement above (local-vm about 4.6 GiB used against
4.9 GiB requested); limits are the worst case and are shown beside them.

```bash
pnpm k8s:budget                  # 15 GiB
pnpm k8s:budget -- --vm-gb 22    # after raising the VM
pnpm k8s:budget -- -v            # every workload
```

Platform = Gitea and Headlamp (rendered, about 0.2 GiB) and Argo CD (0.7 GiB estimate: the upstream manifest sets no
requests); system = k3s, ingress-nginx, cert-manager, the registry and the operating system (2 GiB estimate from the
table above). Change the estimates with `TAXFILLER_ARGOCD_MIB` and `TAXFILLER_SYSTEM_MIB` once measured.

| Environment                   | Requests (GiB) | Limits (GiB) |
| ----------------------------- | -------------: | -----------: |
| local-vm, dev or staging each |            4.9 |         13.9 |
| prod (2 replicas)             |            8.3 |         23.5 |
| platform + system             |            2.9 |          3.4 |

| Running together (with platform and system) | 15 GiB (now) | 22 GiB |
| ------------------------------------------- | :----------: | :----: |
| any one environment                         |     fits     |  fits  |
| two of local-vm, dev, staging               |     fits     |  fits  |
| prod + any one other (16.1 GiB)             |    **no**    |  fits  |
| local-vm + dev + staging (17.7 GiB)         |    **no**    |  fits  |
| three with prod (21.0 GiB)                  |    **no**    |  fits  |
| all four (25.9 GiB)                         |    **no**    | **no** |

This is why prod plus local-vm at once restarted pods and dropped the Kubernetes API on 21 December. `pnpm k8s:unpark`
checks the budget before it starts anything (see [deploy/README.md](deploy/README.md#memory-park-unpark-measure-budget)).

## End-to-end tests

Playwright journeys (sign-up and sign-in, employee, freelancer, back-and-change, validation) run
in a real Chromium against the **already running** local stack (`pnpm dev:stack -- --e2e`): web app on :8082,
BFF :8080, identity-service :8081, Mailpit :8025, plus tax-engine and filing-service. Each test registers a
fresh user, so tests are independent and need no clean-up.

```
pnpm --filter @taxfiller/e2e exec playwright install chromium   # once
pnpm e2e                                                        # mobile and desktop projects
```

The same suite also runs against the k3s cluster at `https://taxfiller.localhost` (it must be up,
see `pnpm k8s:check`). One switch, `E2E_TARGET=local` (default), `stack` (the containers of `pnpm stack:up`) or `cluster`, derives
every URL, the session cookie name (`tf_session` vs `__Host-tf_session`, Secure) and Mailpit.

```
pnpm --filter @taxfiller/e2e test:cluster
```

In cluster mode Playwright's `globalSetup` starts `kubectl port-forward svc/mailpit 18025:8025` on
the Linux host and stops it afterwards. The browser ignores certificate errors only because the CA is the
local one (Chromium cannot use `NODE_EXTRA_CA_CERTS`); `tls.spec.ts` verifies the chain against
`deploy/k8s/local-ca.crt` with Node. Kong allows 5 `/login` requests per minute per IP, so the
cluster run uses one worker and the sign-in fixture paces itself (and retries on 429), which makes a
run take several minutes; the cluster rate limit is not weakened.

The HTML report lands in `packages/e2e/playwright-report/` (git-ignored).

## Continuous integration

GitHub Actions, `.github/workflows/ci.yml`, on pull requests and pushes to `main`. It only reads and needs no
secrets. Four more workflows deliver, on GitHub only: `images.yml` pushes the changed images to GHCR after a green run on
`main` and commits which build dev runs, `release.yml` and `promote.yml` open the pull requests for staging and prod, and
`registry-cleanup.yml` removes old builds. None of them touches a cluster: deployment is GitOps (`deploy/README.md`;
[scripts/README.md](scripts/README.md), section "CI delivery"; runbook, section 13). After a bot commit your next push
needs a pull first.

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

One entry point, `pnpm lint` (CE10), runs every linter and repository check (inventory: [docs/engineering/coding-excellence.md](docs/engineering/coding-excellence.md), section 5): a missing tool is skipped with one line, `--strict` makes it a failure for tools CI has, `--reports` writes SARIF to `build/reports/sarif/`. Each check has a path filter in `scripts/lib/lint-checks.mjs`; `ci-affected` prints the ids of the repository checks whose files changed (`lint` in its JSON) and the CI job `lint` runs exactly those with `--strict --reports`, then uploads the SARIF as a workflow artifact (never to code scanning). The other checks stay in the jobs above (`kotlin`, `ts`, `python`, `shell`, `filelint`, `semgrep`, `flags`, `docs`).

A `budget` job (MB09) runs the `budget:startup` script of every affected workspace package that defines one (today the client's web start-up size budget and, in the same job, its Android Hermes bundle budget, `apps/client/startup-budget.json`); `ci-affected` derives it from the package scripts like `typecheck` and `test`, so no package is named in the workflow.

An `e2e` job (S04) runs the `@smoke` Playwright subset (`pnpm --filter @taxfiller/e2e smoke`) when `ci-affected` prints `e2e: true`: the selection holds the e2e package, the client or the BFF (also through the packages they use), any Kotlin service (also through the libs it uses) or document-service; it is derived from the same graphs, nothing is listed in the workflow. The job brings up the containers of `docker-compose.yml`, builds the web app with `expo export`, starts every service, the BFF and the scanner from the checkout with `node scripts/dev-stack.mjs --e2e --skip web --ready-file ...` (it writes the file once all their ports listen), serves the export on :8082 with `scripts/serve-web-export.mjs`, uploads the Playwright report as the artifact `playwright-report` (and the service logs on failure) and always runs `docker compose down`. The Kotlin tests use the compose PostgreSQL, NATS and the others on localhost (no Testcontainers, see the `needs` column above), so the `kotlin` job's `docker compose up` is all they need on an ubuntu runner. The full suite (`pnpm e2e`: admin panel, flags, staff accounts) stays a local run.

Accepted scan findings: Trivy's YAML ignore format in the reviewed `.trivyignore.yaml` at the repository root (`id`, `paths`/`purls`, `statement`, `expired_at` at most 90 days ahead; a test enforces it), read by `scripts/scan.mjs` for both scanners and passed to Trivy by `scripts/vm-scan-image.sh`; package-wide acceptances (no advisory id, so not expressible in that format) stay in `config/security/scan-allowlist.yaml`. The scans fail on HIGH and CRITICAL with a fix. The dependency scan is the existing `scan-deps` job (osv-scanner over the lock files); a second `trivy fs` job over the same files would find the same advisories, so there is none.

Three scan jobs (P03) run beside them: `scan-deps` (osv-scanner over `pnpm-lock.yaml`, `uv.lock` and Gradle lock files, when a manifest changed), `scan-images` (Trivy, one entry per affected image, from the `images` output) and `scan-secrets` (gitleaks over the pull request, or the whole history on `main`). They fail on HIGH or CRITICAL findings with a fix that are not on the allowlist with an expiry date; a nightly workflow repeats everything. Policy, allowlist and local commands (`pnpm scan:deps`, `scan:secrets`, `scan:image <name>`): [docs/security/scanning.md](docs/security/scanning.md).

The one hand-kept table in the script is `CROSS_LINKS` (files that a test of another language reads, such as
`contracts/openapi/tax-engine.yaml`); a test fails when a link no longer matches the test that reads it.
