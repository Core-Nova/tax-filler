# Self-hosted runner in the cluster (S16)

One GitHub Actions runner inside k3s, for the jobs a GitHub-hosted runner cannot do because the environments are only
reachable on this machine: smoke, Playwright, k6 and ZAP against dev and staging after a deploy. Written and checked offline,
**not installed**. The owner installs it:
[runbook, section 15](../../../docs/operations/runbook.md#15-self-hosted-github-runner-in-the-cluster-s16).

A workflow asks for it with exactly `runs-on: taxfiller-vm` (the name of the scale set, not a list of labels).

| File                                        | What                                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------------------------- |
| `controller-values.yaml`                    | actions-runner-controller 0.15.1, watches `arc-runners` only                            |
| `runner-values.yaml`                        | the scale set: ephemeral pods, 0 to 1, no privileged container                          |
| `namespaces.yaml`, `quota.yaml`             | `arc-system` (controller, listener), `arc-runners` (jobs), both Pod Security restricted |
| `networkpolicy.yaml`                        | default deny, and what a runner may reach                                               |
| `mailpit-access/`                           | lets the runner into Mailpit of dev and of staging                                      |
| `job-started.sh`                            | hook that refuses a foreign job before its first step                                   |
| `loopback-forward.mjs`                      | forwards ports of 127.0.0.1; the sidecar does it for 443 to ingress-nginx               |
| `Dockerfile`                                | the runner image                                                                        |
| `arc-app.env.example`                       | template of the git-ignored `arc-app.env` (GitHub App)                                  |
| `../../../scripts/vm-k8s-actions-runner.sh` | `--image`, install, `--remove`                                                          |
| `../../../scripts/actions-runner.test.mjs`  | offline tests                                                                           |

## Two runners, two jobs

|                     | Gitea `act_runner` ([deploy/ci-runner](../../ci-runner/README.md), Y05) | this runner (S16)                            |
| ------------------- | ----------------------------------------------------------------------- | -------------------------------------------- |
| Serves              | the local Gitea                                                         | GitHub, `Core-Nova/tax-filler`               |
| Runs                | the whole CI (`ubuntu-latest`): builds, tests, scans                    | only e2e, k6 and ZAP against dev and staging |
| Where               | outside the cluster, a user with rootless Docker                        | a pod in `arc-runners`, a new one per job    |
| Containers in a job | yes (`docker compose`, `docker run`)                                    | no Docker at all                             |
| Use it when         | GitHub is not used or not reachable                                     | GitHub's CI has deployed to dev or staging   |

The decision of Y05 stands: a job that needs a container engine does not belong in the cluster, because that takes a
privileged container or the node's socket. This runner is in the cluster because its jobs need no engine; they need to
reach the ingress. Builds, unit tests and image pushes stay on GitHub-hosted runners. If GitHub's CI replaces Gitea's for
good, the Gitea runner need never be installed.

## Who can run a job here

1. The scale set is registered for this one repository, which is private.
2. GitHub: keep "Run workflows from fork pull requests" off (repository Settings, Actions, General; off by default for a private
   repository [verify]).
3. `job-started.sh` fails a job unless it is of `Core-Nova/tax-filler`, on `main` or a `v*` tag, started by `push`, `schedule`,
   `workflow_dispatch`, or by `workflow_run` after a run of this repository that was not a pull request.
4. The pod: user 1001, no capabilities, no service account token, deleted after the job.

If the repository becomes public, remove this runner first.

**Residual risk.** ingress-nginx serves all environments on one address and a NetworkPolicy cannot tell host names apart, so a
job could open the prod site like any browser on this machine. It has no credentials for it. The hook limits _who_ starts a
job, not _what_ a workflow on `main` does: "only e2e, k6 and ZAP" is a rule for reviewers of `.github/workflows`.

## What a job finds

- `https://dev.taxfiller.localhost` and `https://staging.taxfiller.localhost`, each with `admin.` and `s3.`. Browsers resolve
  `*.localhost` to 127.0.0.1 themselves, so the sidecar answers there. prod is left out on purpose.
- The local CA in `/etc/taxfiller/ca/local-ca.crt`, already in `NODE_EXTRA_CA_CERTS`. The tests and `load-k6.mjs` also read
  `deploy/k8s/local-ca.crt`, which is git-ignored: copy it there after the checkout.
- In the image: the GitHub runner, git, curl, jq, unzip, Playwright's browsers and Node, k6, ZAP, Java 17 (for ZAP),
  Python 3. pnpm and the repository's Node version come from the setup actions.

**Mail.** `packages/e2e/global-setup.ts` starts `kubectl port-forward` only when nothing answers on `localhost:18025`. So the
job forwards that port itself and needs no kubectl, no kubeconfig and **no RBAC**: `pods/portforward` would have opened a
tunnel to every pod of the namespace, PostgreSQL included. What it needs is one network rule per environment, from the runner
namespace to Mailpit's port 8025 (`mailpit-access/`); prod has none.

```yaml
runs-on: taxfiller-vm
env: { TARGET: dev } # or staging
steps:
  # checkout, pnpm/action-setup, setup-node, pnpm install --frozen-lockfile, then
  - run: cp /etc/taxfiller/ca/local-ca.crt deploy/k8s/local-ca.crt
  - name: Mailpit of the environment on localhost:18025
    run: |
      export FORWARDS="18025=mailpit.taxfiller-$TARGET-data.svc.cluster.local:8025"
      nohup node /etc/taxfiller/scripts/loopback-forward.mjs >/tmp/mailpit-forward.log 2>&1 &
      timeout 60 sh -c 'until node /etc/taxfiller/scripts/loopback-forward.mjs --check; do sleep 1; done'
  - run: E2E_TARGET=cluster E2E_ROLLOUT_URL="https://$TARGET.taxfiller.localhost" pnpm --filter @taxfiller/e2e exec playwright test
  - run: node scripts/load-k6.mjs smoke --base-url "https://$TARGET.taxfiller.localhost"
  - name: ZAP baseline
    run: |
      cat .zap/rules.tsv .zap/rules.web.tsv >/zap/wrk/rules.tsv
      zap-baseline.py -t "https://$TARGET.taxfiller.localhost/" -c rules.tsv -r web.html -J web.json -m 2 -T 10
```

**ZAP without Docker.** `scripts/vm-zap-baseline.sh` starts ZAP with Docker and accepts localhost targets only, so it cannot
run here. The image carries the same ZAP, copied from the same digest, with its Python client pinned; `zap-baseline.py` runs
natively and writes to `/zap/wrk`. Without `-I` it exits non-zero for every alert the rules files do not accept.

Not possible here: `services:`, `container:`, container actions, `docker`, `sudo`, `kubectl`. Do not set `SSL_CERT_FILE` for a
whole job: the runner reads it too and would lose GitHub's certificates (`load-k6.mjs` sets it for k6 only).

## Credentials

A GitHub App of the organisation, installed on this repository only, with Administration read and write (GitHub requires it to
register a repository's runners) and Metadata read. That right is broad, so the key stays in the Secret `arc-github-app`, which no
job pod mounts, and the App is not shared with the commit statuses (S21). A personal token would need the whole `repo` scope.

## Pins

- Charts: `ghcr.io/actions/actions-runner-controller-charts/*` 0.15.1. The SHA-256 values in the script are the layer digests
  in the manifests ghcr.io served on 2026-12-29. A mismatch, or an empty value, stops the installation.
- Image bases: digests in the `Dockerfile`, each for amd64 and arm64. A test compares Playwright with `pnpm-lock.yaml` and ZAP
  with `scripts/vm-zap-baseline.sh`.

**Upgrade.** GitHub stops sending jobs to a runner that is more than about 30 days behind the latest release [verify], and an
ephemeral runner does not update itself. Monthly: new runner tag and digest in the `Dockerfile`, raise the image tag in the
script and in `runner-values.yaml`, then `--image` and install again.

## Unverified

The image has not been built and the charts have not been rendered (that means downloading them). [verify] at the first
install: the image builds on both processors; user 1001 can run `run.sh` from the copied folder; `zap-baseline.py` works
outside its own image; the unprivileged-port sysctl is accepted; the network policies let the listener reach the API server
and the sidecar reach ingress-nginx.
