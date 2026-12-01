# Scripts

Helper scripts, run from the repository root on macOS, Linux or Windows. Scripts named `vm-*.sh` and
`docker-build-all.sh` run on the Linux host that holds k3s (WSL 2 on Windows, an OrbStack or Lima machine on macOS,
the machine itself on Linux): `pnpm vm <name>.sh [args]`. The target comes from `TAXFILLER_LINUX`, see
`lib/linux-host.mjs` and the root README, section "The Linux host".

| Script                          | What it does                                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lib/linux-host.mjs`            | `pnpm vm <script.sh>` and `pnpm vm --where`: runs a script or command on the Linux host; shared by every `k8s-*.mjs` script, the cluster smoke tests and the e2e cluster set-up                  |
| `setup-check.mjs`               | `pnpm setup:check` (`-- --k8s` adds the Kubernetes tools): checks Node, pnpm, git, JDK 21, uv, Docker and Tesseract and prints the install command for this system                               |
| `dev-stack.mjs`                 | `pnpm dev:stack`: builds the Kotlin services once, then runs every service, the BFF and the web app in one terminal (`--only`, `--no-build`, `--e2e`)                                            |
| `authz-gen.mjs`                 | `pnpm authz:gen` / `pnpm authz:check`: Kotlin, TypeScript and Python code from `contracts/permissions/catalogue.yaml`; the check is part of `pnpm lint`                                          |
| `ci-affected.mjs`               | `pnpm ci:affected`: the jobs CI runs for a set of changed files, from the real dependency graphs (README, "Continuous integration")                                                              |
| `ci-affected.test.mjs`          | Node tests for `ci-affected.mjs` and a check of `.github/workflows/ci.yml` (`pnpm ci:test`)                                                                                                      |
| `check-code-shape.py`           | Python code-shape check (functions over 120 lines, nested defs) against `services/document-service/code-shape-baseline.txt`; `pnpm lint:python` runs it                                          |
| `check-contracts.mjs`           | `pnpm contracts:check`: offline parse of every OpenAPI and AsyncAPI file (unique keys, one paths/components block, local $refs resolve) and the endpoint permission matrix; part of `pnpm lint`  |
| `check-contracts.test.mjs`      | Node tests for `check-contracts.mjs`                                                                                                                                                             |
| `contract-permissions.mjs`      | The endpoint permission matrix for `check-contracts.mjs`: `x-permission` against the catalogue and the Kotlin controllers; writes `contracts/permissions/endpoints.md` (`pnpm contracts:matrix`) |
| `contract-permissions.test.mjs` | Node tests for `contract-permissions.mjs` and `kotlin-endpoints.mjs` (run by `pnpm contracts:check`)                                                                                             |
| `kotlin-endpoints.mjs`          | Scanner that reads Spring controller endpoints and their `@Requires` / `@DecidedInService` / `@NoPermission` from Kotlin source                                                                  |
| `check-docs.mjs`                | `pnpm docs:check`: every README and SKILL is linked from `docs/README.md`, no broken relative links                                                                                              |
| `check-docs.test.mjs`           | Node tests for `check-docs.mjs`                                                                                                                                                                  |
| `check-secrets.mjs`             | `pnpm check:secrets`: refuses staged changes that look like real secrets                                                                                                                         |
| `check-secrets.test.mjs`        | Node tests for `check-secrets.mjs`                                                                                                                                                               |
| `docker-build-all.sh`           | Builds the container images (services, BFF, client, admin, document-service) in the VM, optionally pushes to `localhost:5000`                                                                    |
| `docker-smoke.sh`               | Runs the five images on alternate ports in the VM and checks their health                                                                                                                        |
| `infra.mjs`                     | `pnpm infra:up/down/reset/status/test`: local infrastructure through Docker Engine in the VM                                                                                                     |
| `k8s-check.mjs`                 | `pnpm k8s:check`: runs `vm-k8s-check.sh`, then checks port 443 from Windows                                                                                                                      |
| `k8s-down.mjs`                  | `pnpm k8s:down`: stops the apps in the cluster (`--data`, `--uninstall` for more)                                                                                                                |
| `k8s-up.mjs`                    | `pnpm k8s:up`: installs k3s, builds, deploys and checks everything end to end                                                                                                                    |
| `run.mjs`                       | Launcher for non-Node toolchains: `gradle`, `python-test`, `python-lint`, `python-shape`                                                                                                         |
| `smoke-bff.mjs`                 | Live sign-in through the BFF against the real identity-service                                                                                                                                   |
| `cluster-access.mjs`            | Helpers of the smoke scripts that target the cluster: trust the local CA, `kubectl port-forward` through the VM (Mailpit, services)                                                              |
| `smoke-cluster.mjs`             | `pnpm k8s:smoke`: live sign-in over HTTPS against the k3s cluster                                                                                                                                |
| `smoke-documents.mjs`           | Live check of the documents chain: upload, scan, proposal, confirm (`BFF_URL=https://taxfiller.localhost` runs it against the cluster)                                                           |
| `smoke-erasure.mjs`             | Live check of account deletion across services (`ERASURE_TARGET=cluster` runs it against the k3s cluster)                                                                                        |
| `smoke-identity.mjs`            | Live check of a running identity-service: register, read the mail, verify                                                                                                                        |
| `vm-check.sh`                   | Checks the tools inside the VM                                                                                                                                                                   |
| `vm-gradle-wrapper.sh`          | Generates the Gradle wrapper with a Gradle container                                                                                                                                             |
| `vm-k8s-apps-check.sh`          | Verifies the applications in the cluster                                                                                                                                                         |
| `vm-k8s-apps.sh`                | Applies the local-vm overlay and waits for the app rollouts (`--restart` after a rebuild)                                                                                                        |
| `vm-k8s-check.sh`               | Checks the k3s cluster inside the VM                                                                                                                                                             |
| `vm-k8s-data.sh`                | Applies the data stores and waits for the bucket Job                                                                                                                                             |
| `vm-k8s-diag.sh`                | Prints the state, events and logs of pods that are not Ready                                                                                                                                     |
| `vm-k8s-install.sh`             | Installs the single-node k3s foundation in the VM                                                                                                                                                |
| `vm-k8s-render-apps.sh`         | Lists risky object kinds per app kustomization (what `k8s:down` deletes)                                                                                                                         |
| `vm-k8s-uninstall.sh`           | Removes k3s and the local registry container                                                                                                                                                     |

Index of every document: [docs/README.md](../docs/README.md).
