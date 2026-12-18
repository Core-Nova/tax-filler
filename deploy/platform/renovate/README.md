# Renovate: dependency updates (OP06)

Self-hosted Renovate (image `ghcr.io/renovatebot/renovate:45.43.2`) as a weekly CronJob in the namespace `renovate`. It reads
the rules from the repository's own `renovate.json` and opens pull requests in the local Gitea (`taxfiller/tax-filler`).
**Written and validated offline; not installed, never run.** No account and no token exists yet; nothing here creates one.

| File                                                   | What                                                                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `../../../renovate.json`                               | the rules: managers, grouping, schedule, limits (validated with `renovate-config-validator --strict`) |
| `cronjob.yaml`, `namespace.yaml`, `kustomization.yaml` | the runner; the CronJob is `suspend: true` until you enable it                                        |
| `renovate.env.example`                                 | placeholder of the git-ignored `renovate.env` (the token); the Secret is **not in git**               |
| `scripts/vm-k8s-renovate.sh`                           | install (owner): Secret from `renovate.env`, manifests, `--enable`, `--run-once`                      |
| `scripts/vm-uptime-check.sh`                           | offline checks (kustomize, kubeconform, Kyverno CLI), shared with Uptime Kuma (OP02)                  |

## What `renovate.json` does

- **Managers**: `npm` (pnpm workspaces and `pnpm-workspace.yaml`), `gradle` (version catalog `gradle/libs.versions.toml`, build
  files) and `gradle-wrapper`, `pep621` (document-service `pyproject.toml`, with `uv.lock`), `dockerfile`, `docker-compose`,
  `github-actions` (`.github/workflows`) and `kubernetes` (images in `deploy/platform`, `deploy/k8s/base`, `deploy/ci-runner`).
  Generated overlays and `localhost:5000/**` (our own images) are ignored.
- **Groups**: minor and patch updates are one pull request per ecosystem (npm, gradle, python, container images, GitHub
  Actions); the Gradle wrapper is its own. **Majors** are never grouped, get the label `major` and wait for approval on the
  Dependency Dashboard issue.
- **Schedule**: Monday before 07:00 (Europe/Sofia); the CronJob starts at 03:00 on Mondays. 2 pull requests per hour, 10 open
  at a time, packages must be 3 days old (`minimumReleaseAge`). **Lock file maintenance** on the first day of the month.
  **No automerge**, no platform automerge.
- **Not matched on purpose**: the chart versions and tool versions in `scripts/vm-*.sh` (Helm charts of monitoring, Loki,
  Tempo, Kyverno, ...) are pinned together with a SHA-256; a version bump alone would break the checksum, so those stay manual.
  No `helm-values` manager is enabled (no `values.yaml` under that name exists; the values files are named per chart).

## Bot account and token (you do this; nothing here does)

1. In Gitea (https://git.taxfiller.localhost, sign in as the admin of `deploy/platform/gitea/admin.env`), create a user
   `renovate-bot` (Site Administration, User Accounts; any e-mail on `taxfiller.localhost`, no personal address).
2. Add it as a **collaborator with write access** to `taxfiller/tax-filler` (repository Settings, Collaborators).
3. Sign in as `renovate-bot`, Settings, Applications, generate a token with the scopes `read:user`, `write:issue`,
   `write:repository` (and `read:organization` if Renovate cannot see the repository).
4. `cp deploy/platform/renovate/renovate.env.example deploy/platform/renovate/renovate.env`, put the token after
   `RENOVATE_TOKEN=` (the file is git-ignored). Optionally a scope-less GitHub token as `RENOVATE_GITHUB_COM_TOKEN`
   (only to lift the rate limit when release notes are fetched).

```bash
pnpm vm vm-uptime-check.sh                 # offline checks first
pnpm vm vm-k8s-renovate.sh                 # namespace, Secret `renovate`, CronJob (suspended)
pnpm vm vm-k8s-renovate.sh --run-once      # one Job now; follow its log (below)
pnpm vm vm-k8s-renovate.sh --enable        # un-suspend the weekly CronJob
```

## Run once by hand

`--run-once` creates a Job from the CronJob and follows its log. The repository's `schedule` stops Renovate from opening
branches outside Monday morning; for a first test, override it for that run only:
`kubectl -n renovate create job renovate-test --from=cronjob/renovate --dry-run=client -o yaml`, add the env var
`RENOVATE_FORCE='{"schedule":null}'` (and `RENOVATE_DRY_RUN=full` to only log what it would do), `kubectl apply -f -`.
Read it with `kubectl -n renovate logs job/<name>`.

**Precondition**: Gitea must hold the repository content including `renovate.json`. `pnpm git:sync` is off (owner decision,
runbook 2.1); until the owner syncs `main` to Gitea, Renovate finds no `renovate.json` and, with `requireConfig=required`,
skips the repository. Pull requests land on branches `renovate/*`; Argo CD follows `main` only, so they deploy nothing.

## Switching to GitHub

When the owner creates the GitHub monorepo: (1) install the Renovate GitHub App on it, or keep the CronJob and create a GitHub
bot token (fine-grained: contents, pull requests, issues, metadata) as `RENOVATE_TOKEN`; (2) in `cronjob.yaml` set
`RENOVATE_PLATFORM` to `github`, delete `RENOVATE_ENDPOINT`, set `RENOVATE_REPOSITORIES` to `<owner>/<repo>`; (3) allow the egress to
`api.github.com`; (4) `renovate.json` stays as it is (`github-actions` then matches a real `.github/workflows`; the platform
automerge switch stays off). With the GitHub App the CronJob can be deleted instead.

## Kyverno, memory

The image prefix `ghcr.io/renovatebot/renovate:` is in `deploy/platform/kyverno/policy-src/image-registries.yaml`, and
`renovate` is an Audit namespace of the generated policies (`pnpm k8s:gen`; `KYVERNO_EXTRA_AUDIT` in `scripts/k8s-gen-overlays.mjs`).
The Job asks for 512 Mi (limit 1.5 Gi) only while it runs (a few minutes a week); a 2 Gi `emptyDir` holds the clones and cache.
Unverified until the first run: that the Gradle and uv lock file updates work in this image (they may need
`binarySource: install` and more disk), and the Gitea token scopes.
