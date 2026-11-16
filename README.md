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
