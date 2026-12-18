# Local infrastructure

Configuration for the Docker Compose stack in `docker-compose.yml` (PostgreSQL, Redis, NATS, SeaweedFS,
Mailpit), which runs in Docker Engine inside the Ubuntu WSL 2 VM. Never Docker Desktop.

| Path                                    | What it holds                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `docker/client-nginx.conf`              | nginx config of the `taxfiller/client` image                                                     |
| `docker/client-security-headers.conf`   | CSP and other security headers of the web build (P02), checked by `scripts/web-headers.test.mjs` |
| `postgres/init/01-service-databases.sh` | Creates one database and one login role per service on first start                               |
| `mock-oidc/config.json`                 | Config of the optional `mock-oidc` container (profile `mock-oidc`), a stand-in for Google (GS13) |
| `otel-collector/config.yaml`            | Config of the optional OpenTelemetry Collector (profile `tracing`, with Jaeger; C20)             |
| `seaweedfs/s3.json`                     | S3 identities for the local object store                                                         |

Start with `pnpm infra:up`, check with `pnpm infra:test`; addresses and development logins are in the
[repository README](../README.md). Index of every document: [docs/README.md](../docs/README.md).
