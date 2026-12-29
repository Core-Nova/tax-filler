# ci-runner (Y05)

Gitea Actions and one `act_runner` in the WSL VM, so `.github/workflows/*.yml` run on the local Gitea unchanged
(`runs-on: ubuntu-latest`). Written and checked offline; **not installed**. The owner installs it
(`pnpm vm vm-ci-runner.sh install`, runbook section 8). Nothing here pushes, deploys or touches GitHub; CI only
reads, as `ci.yml` says.

| File                               | What                                                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `versions.env`                     | pins: act_runner version and checksum, Node, Temurin JDK, image tag                                       |
| `Dockerfile`                       | the job image behind `ubuntu-latest`: Node 22, JDK 21, Python 3, Tesseract, git, jq, Docker CLI, local CA |
| `config.yaml.tpl`                  | act_runner configuration (labels, one job at a time, caches, bound workspace, socket)                     |
| `act-runner.service.tpl`           | systemd unit of the runner (user `ci-runner`)                                                             |
| `../../scripts/vm-ci-runner.sh`    | install, build-image, register, status, rotate, hosts, prune, remove                                      |
| `../../scripts/ci-runner.test.mjs` | offline guard: the workflows only use what this runner is known to handle                                 |

## Decision: a user with rootless Docker in the VM, not a pod

A job runs `docker compose up` (the tests' PostgreSQL, NATS) and `docker run` (osv-scanner, gitleaks, Trivy), so the runner
needs a container engine. In the cluster that means Docker-in-Docker, which needs a privileged container, or the node's
socket, which is root on the node. The namespace `gitea` enforces Pod Security "restricted" and `tf-pod-security`
(Kyverno, Y11) refuses privileged and root, so a runner pod would need an exception to the very rules the cluster has.
Rejected. Chosen: the engine and the runner live outside the cluster, as one unprivileged user.

- User `ci-runner`: no kubeconfig, not in the `docker` group, no sudo. The k3s API, the registry on `localhost:5000`, the
  containers of `pnpm infra:up` and the VM's own Docker engine are not reachable with its rights. Prod secrets are in
  the cluster (and in git-ignored `deploy/**/*.env` files of the repository), and the user holds neither.
- Its own rootless Docker daemon: "root" in a job is the unprivileged `ci-runner` on the VM, mapped through
  `/etc/subuid`. A workflow that mounts the socket (the scan scripts do) controls that daemon and nothing more.
- Memory: the daemon and so every job container share one cgroup with `MemoryMax` (default 5G, `CI_MEMORY_MAX`), one
  job at a time (`capacity: 1`). The VM has about 15.8 GB; with dev, staging and prod up, run
  `pnpm k8s:park staging dev` first for a heavy run (`pnpm k8s:mem`).
- The registration token is fetched from the Gitea API (repository scope: the runner serves `taxfiller/tax-filler` only,
  not the instance) at install time, written to a 0600 file of the runner user, consumed by `act_runner register`
  and deleted. It is never printed, committed or kept as a Secret (the runner is not in the cluster; a Secret would
  put a credential where no consumer reads it). What stays is `~ci-runner/act/.runner` (mode 0600), the runner's own
  credential; `rotate` replaces it.
- Residual risk, accepted: a workflow of the owner's repository can ask the rootless daemon to bind-mount any path
  `ci-runner` can read, including the repository on drive C (`/mnt/c`) with the git-ignored `*.env` files, because
  WSL exposes drive C: to every user. Only the owner pushes to a private repository with registration closed; a pull
  request from a stranger cannot exist. If that changes, set `[automount] options = "metadata,umask=027"` in the VM's
  `/etc/wsl.conf` or keep the checkout on the VM's own disk.

The runner for GitHub (S16, label `taxfiller-vm`) is a pod in the cluster and does not contradict this: it runs only jobs that
need no container engine (e2e, k6, ZAP against dev and staging). Comparison:
[deploy/platform/actions-runner](../platform/actions-runner/README.md#two-runners-two-jobs).

## What the job image has, and where jobs differ from GitHub's runner

- Labels `ubuntu-latest` and `ubuntu-24.04` map to `taxfiller-ci-runner:<tag>`, built in the runner's own daemon
  (`force_pull: false`; the image is not in the local registry, which holds only what runs in the cluster).
- Node and Java sit in the runner tool cache layout, so `actions/setup-node` and `actions/setup-java` find them and do
  not download; a version they do not find is downloaded as on GitHub. pnpm (`pnpm/action-setup`, `packageManager`), uv
  (`astral-sh/setup-uv`) and Gradle (`gradlew`) come from the repository.
- Caches on the volume `taxfiller-ci-cache` mounted at `/ci-cache`: `GRADLE_USER_HOME`, the pnpm store, uv and npm.
  They survive between runs and are the real cache. `actions/cache` itself (setup-node `cache: pnpm`, setup-uv,
  setup-gradle) goes to the runner's cache server; where that server does not speak the protocol of the action's
  version, the action warns and carries on without a cache.
- The job container uses the host network of the rootless daemon, so `docker compose up` publishes ports the tests read
  on `localhost`. `docker_host: automount` mounts the daemon's socket as `/var/run/docker.sock`.
- The workspace is bound to the same path inside and outside (`bind_workdir`), so a step's `docker run -v "$PWD:/src"`
  mounts the real checkout. `vm-scan-image.sh` mounts the socket by its path on the daemon's side (`DOCKER_SOCK`, set by
  the runner configuration; unchanged default `/var/run/docker.sock` elsewhere).
- `git.taxfiller.localhost` resolves to the ingress Service address inside the job (127.0.0.1 is not the VM there); the
  local CA is in the image. `vm-ci-runner.sh hosts` refreshes the entry and the service does it at every start (WSL
  rewrites `/etc/hosts`).

## Workflow compatibility (ci.yml, security-nightly.yml)

Gitea Actions runs GitHub workflow syntax through `act`. Nothing in the two workflows was changed. Checked by hand against
the Gitea documentation and guarded by `scripts/ci-runner.test.mjs` (actions, `github.*` contexts, labels, no `services:`):

| Feature                                                                                                                  | On Gitea                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `on: pull_request, push, workflow_dispatch, schedule`                                                                    | supported                                                                                                                                                                                                                                                                   |
| `permissions:`                                                                                                           | ignored (harmless; the token is read-only anyway)                                                                                                                                                                                                                           |
| `concurrency` with `cancel-in-progress`                                                                                  | supported from Gitea 1.24; on an older Gitea runs are not cancelled, only queued (harmless) [verify]                                                                                                                                                                        |
| `strategy.matrix.include: ${{ fromJSON(needs...) }}` (dynamic)                                                           | needs a Gitea that expands matrices from `needs` outputs (1.22 or later) [verify at the first run]                                                                                                                                                                          |
| `github.base_ref`, `github.event.before`, `github.workspace`                                                             | provided                                                                                                                                                                                                                                                                    |
| `$GITHUB_OUTPUT`, `$GITHUB_EVENT_NAME`, `strategy.job-index`                                                             | supported                                                                                                                                                                                                                                                                   |
| `timeout-minutes`, `defaults.run.working-directory`, `if:`                                                               | supported                                                                                                                                                                                                                                                                   |
| `actions/checkout`, `setup-node`, `setup-java`, `pnpm/action-setup`, `astral-sh/setup-uv`, `gradle/actions/setup-gradle` | fetched from github.com (read-only, `DEFAULT_ACTIONS_URL`), run on the node in the image                                                                                                                                                                                    |
| `actions/upload-artifact@v4`                                                                                             | **gap**: v4 needs GitHub's artifact service and fails on Gitea. It is `if: failure()` with `if-no-files-found: ignore`: on Gitea the failure reports are not uploaded, the job's own result is unchanged; read the log. Not forked: `ci.yml` stays one file for both hosts. |
| `sudo apt-get install tesseract-ocr` (python job)                                                                        | works (root, `sudo` in the image); the package is already in the image                                                                                                                                                                                                      |
| job `services:` / `container:`                                                                                           | not used (the workflows start containers with `docker compose`)                                                                                                                                                                                                             |
| `if: ${{ ... }}` on `schedule` for nightly                                                                               | the cron runs on the Gitea server's clock                                                                                                                                                                                                                                   |

Triggers need commits in Gitea. Pushing to Gitea (`pnpm git:sync`) is off until the owner says otherwise, so no run
starts by itself; the first run is the owner's decision (runbook 8.3).

## Unverified

Written without installing. Open until the first run: act_runner 0.2.13 and its `.sha256` URL; the Gitea version in
`deployment.yaml` and its repository runner API (`install` falls back to the pod's CLI); `bind_workdir` plus
`automount` together; the Temurin and Node tool cache layout being picked up by `setup-*`; the rootless daemon's
host network reaching the ingress Service; `MemoryMax` on the user's `docker.service` taking effect under WSL.
`status` shows most of them; section 8.3 of the runbook lists the first-run checks.

### Rootless Docker on Ubuntu 24.04

The WSL kernel has no `apparmor_restrict_unprivileged_userns`, so it works there. On a native Ubuntu 24.04 host with that
sysctl at 1, rootlesskit needs an AppArmor profile (see Docker's "Rootless mode" page) before `install` can succeed.
