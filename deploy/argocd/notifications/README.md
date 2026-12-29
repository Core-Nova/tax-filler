# Argo CD notifications: GitHub commit statuses (S21)

After each sync, Argo CD marks the synced commit on GitHub with the status `argocd/<application>`, for example
`argocd/taxfiller-dev-apps`: success (synced and healthy) or failure. `.github/workflows/environment-tests.yml` waits for
`argocd/taxfiller-<env>-apps`, so the name is a contract. Written and checked offline, **not installed and off**:
`deploy/argocd/install` still leaves the notifications controller out.

| File                                              | What                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| `controller.yaml`                                 | the notifications controller of the installed Argo CD version, copied      |
| `config.yaml`                                     | GitHub service, two templates, two triggers                                |
| `notifications.env.example`                       | template of the git-ignored `notifications.env` (GitHub App)               |
| `../apps/applicationset.yaml`                     | the subscription: annotations on all six Applications, no effect while off |
| `../../../scripts/vm-k8s-argocd-notifications.sh` | turns it on, `--remove` turns it off                                       |
| `../../../scripts/argocd-notifications.test.mjs`  | offline tests                                                              |

Steps: [runbook, section 16](../../../docs/operations/runbook.md#16-deploy-status-on-github-commits-s21).

## Before it is useful

**Argo CD reads the local Gitea, not GitHub.** A status is attached to the SHA Argo CD synced, so GitHub must have a commit
with that same SHA. One of the two must be true:

1. **GitHub is the source.** `repoURL` in `../apps/applicationset.yaml` and `sourceRepos` in `../apps/appproject.yaml` become
   `https://github.com/Core-Nova/tax-filler.git`, with a read-only deploy key or App as the repository credential. The SHA is
   then right by construction.
2. **Gitea holds identical commits.** `main` on both sides must be the same history, moved by fast-forward only. This includes
   the release commits made on GitHub: they have to come to Gitea as they are. A rebase, squash or cherry-pick on the way gives
   another SHA.

Without either, GitHub answers 422 for the unknown commit. The controller treats every 422 as "too many statuses for this
commit" and goes on **without an error**, so nothing appears and nothing alarms. Check with `git ls-remote` (runbook).

**Which commit is marked.** The head of `main` at the moment of the sync:

- When CI builds an image from commit A and then commits the new digest as B, the status is on B, not on A.
- When C lands before Argo CD has looked (it looks every 3 minutes), the status is on C, although B changed the release file. Whoever
  waits for a status on B must also accept one on a later commit of `main`.
- An environment whose manifests a commit does not change is not synced and gets no status for it.

## Choices

- The repository in the status is fixed in `config.yaml`; the address Argo CD knows (Gitea) means nothing to GitHub.
- "Success" waits for healthy, not only synced. A paused canary is not healthy yet, and a parked environment has nothing to test.
- One message per sync, not per commit: a repeated sync of the same commit replaces an earlier failure. GitHub allows 1000
  statuses per commit and name.
- A sync that fails before it has a revision (for example, the repository cannot be read) marks nothing; it shows in Argo CD only.
- dev syncs by hand and prod in its evening window, so their status appears after that sync, not soon after the push.
- The link in the status opens `argocd.taxfiller.localhost` and works on this machine only.
- GitHub App with Commit statuses read and write and Metadata read, on this repository only. Not the App of the runner (S16).

## Unverified

[verify] at the first use: the App id from the Secret is accepted as text, and the status appears on the commit. The behaviour
on 422 was read in the source of argoproj/notifications-engine (`master`), not tested with v3.6.1.
