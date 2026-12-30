---
name: deploy
description: Rules and commands for deploying tax-filler — k3s in the Linux VM, generated overlays, Argo CD, images and releases from GitHub Actions, secrets. Use when changing anything under deploy/, a Dockerfile, a workflow that builds or releases images, or when an environment does not start.
---

# deploy

**Stack:** k3s (single node, in the Linux VM), Kustomize, Argo CD reading a Gitea inside the cluster, ingress-nginx, Kong,
cert-manager with a local CA. Reference: [README.md](README.md). Step by step: [runbook](../docs/operations/runbook.md).

## Who may do what

- A local session or a scheduled run commits only. It never pushes to GitHub, never runs `pnpm git:sync` (runbook 2.1) and
  never starts `promote`, merges a release for prod, edits `k8s/releases/prod.json` or presses Sync for prod. The owner does.
- Only `images.yml`, `release.yml`, `promote.yml` and `registry-cleanup.yml` may write to GHCR or git; a script test fails when
  another workflow asks for it. No workflow reaches a cluster.
- Images are not signed (owner, 2026-12-29): leave the repository variable `SIGN_IMAGES` unset.

## Where a change goes

| Change                                         | Edit                                                                        | Then                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| A service's Deployment, config or probes       | `k8s/base/apps/<service>/`                                                  | `pnpm k8s:gen`, `pnpm k8s:render`, `pnpm stack:gen`                         |
| Replicas, hosts, quotas, flags per environment | `ENVS` in `scripts/k8s-gen-overlays.mjs`                                    | `pnpm k8s:gen`, `pnpm k8s:render`                                           |
| `local-vm` only                                | `k8s/overlays/local-vm` (written by hand, not generated)                    | `pnpm k8s:render`                                                           |
| Which service may call which                   | [contracts/service-calls.yaml](../contracts/service-calls.yaml)             | `pnpm k8s:gen` (network policies)                                           |
| Who may publish or read an event               | [contracts/asyncapi/events.yaml](../contracts/asyncapi/events.yaml)         | `pnpm k8s:gen` (NATS users), `pnpm contracts:check`                         |
| A new secret                                   | the example files in `scripts/k8s-gen-overlays.mjs`, and local-vm's by hand | `pnpm k8s:gen`; `vm-k8s-env-secrets.sh <env>` must run before the next sync |

Never edit by hand: `k8s/overlays/{dev,staging,prod}`, `k8s/releases/*.json`, `k8s/base/data/nats/nats.conf`,
`k8s/base/apps/policies/service-calls.yaml`, `platform/kyverno/policies/`.

## How a build reaches an environment

1. The owner pushes `main`. After a green `ci`, `images.yml` pushes the changed images to GHCR and commits `releases/dev.json`.
2. A tag `v1.4.0` opens the pull request for staging; `promote.yml` opens the one for prod with the same digests.
3. Argo CD applies what its Gitea holds. Until it reads GitHub, commits arrive there only through `pnpm git:sync`.

Until the first green run there is no release file, and every environment uses `localhost:5000/taxfiller/<name>:dev`, built in the
VM with `pnpm vm docker-build-all.sh --push [name ...]`. Roll back by reverting the release commit (runbook 13.4).

## Rules for manifests

- Every service has its own image (non-root), Deployment and entry in the container stack, with one port everywhere;
  `scripts/service-setup.test.mjs` fails otherwise. A service with data has its own database login.
- Requests on every container and a memory limit; non-root, read-only root file system, all capabilities dropped.
- No secret in git. Keys live in git-ignored `*.env` files; never print them. Losing a field-encryption key loses the data.
- New images and tools need an ARM build and a pinned version. Take host paths from `scripts/lib/linux-host.mjs` or `$REPO`.
- The VM has 15 GB: local-vm and prod do not fit together. Run `pnpm k8s:budget` before `pnpm k8s:unpark <env>`.

## Checks

`pnpm k8s:gen` leaves no diff, `pnpm k8s:render` passes, then `pnpm lint`. On a running cluster: `pnpm k8s:check` and
`pnpm k8s:smoke`.

## Written but not installed

Monitoring, Kyverno, CloudNativePG, Sealed Secrets, Renovate, Argo Rollouts, GlitchTip, Umami, Uptime Kuma, the GHCR pull Secret,
the GitHub runner and the commit statuses. Installing them is the owner's step; the README of each folder under
[platform](README.md#layout) has the script.
