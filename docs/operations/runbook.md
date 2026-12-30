# Runbook (Y17)

How to start, stop, deploy, roll back, restore, rotate secrets and read alerts. Commands are run from the repository
root, on Windows in PowerShell unless noted. `pnpm vm <script>.sh` runs a script on the Linux host (the WSL VM
`Ubuntu-24.04`; on macOS and Linux the machine itself, see `scripts/lib/linux-host.mjs`). Docker Desktop is not used
anywhere: containers run with Docker Engine inside the VM.

Statements marked **unverified** could not be confirmed from the repository (no run, no file that says so).
No secret value appears here; where a value is needed it is read from a git-ignored file or a Kubernetes Secret.

Related: [Backup and restore](backup-restore.md) · [deploy/README.md](../../deploy/README.md) ·
[scripts/README.md](../../scripts/README.md) · [Scanning](../security/scanning.md).

## 1. Start and stop

### 1.1 Local development (containers plus services)

1. Keep the VM alive for the whole session (it shuts down about a minute after the last WSL command ends, taking
   containers and k3s with it). In a second terminal, left open:

   ```powershell
   wsl -d Ubuntu-24.04 -- sleep infinity
   ```

2. Check the machine, then start the containers (PostgreSQL, Redis, NATS, Mailpit, S3):

   ```powershell
   pnpm vm vm-check.sh
   pnpm infra:up
   pnpm infra:status
   ```

3. Start every service, the BFF and the web app in one terminal (web on http://localhost:8082):

   ```powershell
   pnpm dev:stack
   pnpm dev:stack -- --only identity,tax-engine,filing,bff,web   # only these
   pnpm dev:stack -- --no-build                                  # reuse the last Gradle build
   pnpm dev:stack -- --logs                                      # also one log file per service in .dev-logs
   ```

   Do not set `CI=1` for the web app: Expo then stops watching files and serves the old bundle. After adding route
   files restart it with `--clear`.

4. Stop: Ctrl+C in the `dev:stack` terminal, then `pnpm infra:down`. `pnpm infra:reset` also deletes the data volumes
   (take a backup first: section 4).

### 1.2 Kubernetes (k3s in the VM)

Environments: `local-vm` (namespaces `taxfiller`, `taxfiller-data`, host `taxfiller.localhost`), `dev`, `staging`, `prod`
(`taxfiller-<env>`, `taxfiller-<env>-data`, hosts `<env>.taxfiller.localhost`; prod is `prod.taxfiller.localhost`).

1. Keep the VM alive (step 1 of 1.1). `pnpm k8s:up` does this itself while it runs, but not afterwards.
2. First install, or full bring-up of local-vm (k3s, cert-manager, ingress, build and push images, data, apps, checks,
   smoke test; stops at the first failing step):

   ```powershell
   pnpm k8s:up
   pnpm k8s:up -- --skip-build      # without rebuilding the images
   ```

3. Save memory by parking environments you do not need (every Deployment and StatefulSet of the environment goes to 0;
   volumes and data stay; old replica counts are kept in the annotation `taxfiller.io/parked-replicas`):

   ```powershell
   pnpm k8s:mem                      # memory and CPU per namespace; -- -v lists pods
   pnpm k8s:park staging             # dev | staging | prod | local-vm
   pnpm k8s:unpark staging           # data first, then apps
   ```

   The VM has 15 GB: run `pnpm k8s:mem` before unparking several environments. Staging and dev have no Secrets until you
   run `pnpm vm vm-k8s-env-secrets.sh <env>` (section 5), so their pods cannot start before that. A parked environment
   whose Argo CD Applications re-sync after a new commit may get fresh resources at 1 replica: park again.

4. Stop the apps of local-vm (data is kept), or more:

   ```powershell
   pnpm k8s:down                     # app workloads only
   pnpm k8s:down -- --data           # DANGER: also deletes the data namespace WITH ALL VOLUMES, no confirmation
   pnpm k8s:down -- --uninstall      # DANGER: removes k3s and the registry
   ```

   Take a backup before `--data` or `--uninstall` (section 4). `pnpm k8s:up` brings everything back; after `--data` the
   databases start empty.

5. After a Windows or VM restart the containers and k3s come back only if systemd starts them: run `pnpm k8s:check`
   and, if pods are not Ready, `pnpm vm vm-k8s-diag.sh` (state, events and logs of pods that are not Ready). Whether k3s
   and the registry container (`localhost:5000`) always come back by themselves after a reboot is **unverified**.

6. Owner-run installs of platform pieces (none runs by itself): `vm-k8s-uptime.sh` (6.5), `vm-k8s-renovate.sh` (6.6), `vm-k8s-cnpg.sh`
   (7.2), `vm-k8s-rollouts.sh` for canary releases with automatic rollback (OP05, section 11; off by default), and
   `vm-k8s-glitchtip.sh` for error tracking (OP01, 6.7; the BFF reports nothing until the DSN and the flag are set).

### 1.3 Check health

```powershell
pnpm k8s:check                      # nodes, workloads, ingress, certificates; then port 443 from Windows
pnpm k8s:smoke                      # live sign-in over HTTPS against the cluster
pnpm vm vm-k8s-apps-check.sh        # applications, /api/v1/health through ingress and Kong, network policies
pnpm vm vm-k8s-diag.sh              # why a pod is not Ready
pnpm k8s:mem                        # memory and CPU
```

Interactive views:

- Headlamp: https://headlamp.taxfiller.localhost. Token, read only: `wsl -d Ubuntu-24.04 -- kubectl -n headlamp create token headlamp-view`
  (`headlamp-admin` is cluster-admin: use only when you must change something).
- k9s in the VM: `wsl -d Ubuntu-24.04 -- k9s`.
- Argo CD: https://argocd.taxfiller.localhost (user `admin`, password in the git-ignored `deploy/argocd/admin.env`).
- With curl on Windows: `curl --ssl-no-revoke --cacert deploy/k8s/local-ca.crt https://taxfiller.localhost/api/v1/health`.

Health endpoints of the Kotlin services: `/actuator/health/liveness` and `/actuator/health/readiness` (the probes in
`deploy/k8s/base/apps/*/deployment.yaml`).

## 2. Deploy

### 2.1 Sync to Gitea is off (owner decision)

`pnpm git:sync` (pushes `main` to the cluster's Gitea) is **off until the owner says otherwise**. Never run it and never push
to GitHub or Gitea. What this means in practice:

- Argo CD deploys only what is on Gitea `main`. Nothing new reaches `prod`, `staging` or `dev` while sync is off: those
  environments run whatever Gitea `main` held the last time sync was on.
- Commits stay local. A change is visible in the cluster only through `local-vm`, which is applied by hand from the
  working tree (2.2).
- The repository on GitHub is `Core-Nova/tax-filler`; only the owner pushes to it, with GitHub Desktop (section 13). When
  `git:sync` is switched on again, changes flow as in 2.3.

### 2.2 local-vm (by hand)

1. Build and push images (in the VM; tags `dev`, `sha-<12 chars of the commit>`, and `<RELEASE_VERSION>` when that
   variable is set). The build copies the working tree, so uncommitted changes are included:

   ```powershell
   pnpm vm docker-build-all.sh --push                       # every image
   pnpm vm docker-build-all.sh --push identity-service bff  # only these
   ```

   Names: see the header of `scripts/docker-build-all.sh`. `--push` pushes to `localhost:5000` only if the registry answers.

2. Apply the overlay and wait for the rollouts. The script creates missing keys in the git-ignored `secrets.env` and
   `app-secrets.env` (random values), re-applies the Secrets, applies `deploy/k8s/overlays/local-vm`, re-runs the database
   init and waits:

   ```powershell
   pnpm vm vm-k8s-apps.sh               # first time or manifest change
   pnpm vm vm-k8s-apps.sh --restart     # after a rebuild: re-pulls the :dev images (rollout restart)
   ```

3. Verify: `pnpm k8s:check`, then `pnpm k8s:smoke`.

### 2.3 prod, staging, dev (GitOps through Argo CD; only when git:sync is on)

1. Edit `deploy/k8s/base` or the table in `scripts/k8s-gen-overlays.mjs` (overlays under `overlays/{dev,staging,prod}` are
   generated: never edit them).
2. Generate and validate:

   ```powershell
   pnpm k8s:gen
   pnpm k8s:render        # kubectl kustomize of every overlay, scan for missed values, kubeconform
   ```

3. Commit locally. Run the checks CI would run: `pnpm lint`, `pnpm test`, `pnpm ci:affected`.
4. New Secret keys first: if the release needs new keys, run `pnpm vm vm-k8s-env-secrets.sh <env>` before Argo CD syncs,
   else identity, the BFF and notification-service stop at `CreateContainerConfigError`.
5. Images: GitHub Actions builds them and writes the digests of each environment to `deploy/k8s/releases/<env>.json`
   (section 13). Without such a file an environment uses the `:dev` images of the VM's registry (2.2 step 1).
6. Only with the owner's go-ahead: `pnpm git:sync`. Argo CD watches branch `main` of
   `http://gitea-http.gitea.svc:3000/taxfiller/tax-filler.git` and syncs within 3 minutes.
7. Watch: `wsl -d Ubuntu-24.04 -- kubectl -n argocd get applications`, or the Argo CD UI.

Per environment:

| env      | Argo CD behaviour                                           | Notes                                                                                                       |
| -------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| prod     | automatic sync and self-heal; apps prune, data never prunes | 2 replicas, HPA 2 to 3, PodDisruptionBudget, digests from `releases/prod.json` if present                   |
| staging  | automatic, parked at 0 replicas                             | `pnpm k8s:unpark staging` after `vm-k8s-env-secrets.sh staging`                                             |
| dev      | manual sync (UI, or patch the Application)                  | run `vm-k8s-env-secrets.sh dev` first; a failed sync is not retried until the next commit or a hard refresh |
| local-vm | not managed by Argo CD                                      | 2.2                                                                                                         |

Hard refresh of a stuck Application:
`wsl -d Ubuntu-24.04 -- kubectl -n argocd annotate app taxfiller-dev-apps argocd.argoproj.io/refresh=hard --overwrite`.
Application names are `taxfiller-<env>-apps` and `taxfiller-<env>-data`. Sync waves inside an Application: namespace,
quota, identity and tax-engine, filing and submission, BFF and client, Kong, ingress, HPA and PDB.

### 2.4 Zero-downtime check of a rollout (Y15)

`pnpm rollout:test [namespace]` restarts every Deployment of the namespace one by one while a synthetic user keeps answering
questions, and reports every failed request. `kubectl rollout restart` is not reverted by Argo CD (checked on staging, selfHeal on).
Details, options and results: [docs/testing/zero-downtime.md](../testing/zero-downtime.md). Every application container has a
5 s `preStop` sleep and every Spring service drains for up to 20 s on SIGTERM; keep both when adding a service.

## 3. Roll back

Decide first what went wrong: bad code or manifests (3.1, 3.2), a bad rule pack (3.3), a bad migration (3.4), bad data (section 4).

### 3.1 prod, staging, dev (Argo CD)

Argo CD only deploys what is in git, and prod has automatic sync with self-heal: a manual rollback to an older revision
would be undone at the next sync. So roll back in git.

1. Preferred, when git sync is on: revert the commit locally (`git revert <sha>`; never rewrite history), run
   `pnpm k8s:gen` and `pnpm k8s:render`, commit, and sync with the owner's go-ahead (2.3). For images, revert the merge
   commit of the release (section 13.4).
2. Emergency, in the UI or CLI: Argo CD, Application `taxfiller-prod-apps`, History and Rollback. Rollback needs automatic sync
   switched off for that Application first (Argo CD refuses a rollback while auto-sync is on); switch it back on after the
   revert has reached git. Exact CLI and UI steps for this installation: **unverified** (the repository has no recorded
   rollback rehearsal and does not mention an `argocd` CLI).
3. Check: `pnpm k8s:check`; and for prod `wsl -d Ubuntu-24.04 -- kubectl -n taxfiller-prod get pods`.

### 3.2 local-vm (kubectl)

```powershell
wsl -d Ubuntu-24.04 -- kubectl -n taxfiller rollout history deployment/<name>
wsl -d Ubuntu-24.04 -- kubectl -n taxfiller rollout undo deployment/<name>
wsl -d Ubuntu-24.04 -- kubectl -n taxfiller rollout status deployment/<name>
```

Caveat: the manifests use the moving tag `localhost:5000/taxfiller/<name>:dev`. `rollout undo` returns to the previous
ReplicaSet, which names the same tag, so it restores the old image only if the node still holds it and the tag has not
been pulled again. The reliable way is to check out the old commit, run `pnpm vm docker-build-all.sh --push <name>` (this
also tags `sha-<commit>`) and `pnpm vm vm-k8s-apps.sh --restart`. The `sha-<12 chars>` tags stay in the registry and can
be named in a manifest for a pin. The effect of `rollout undo` on a `:dev` tag is **unverified**.

### 3.3 Rule packs

- A released rule pack version never changes: `pnpm rulepacks:release` snapshots the current pack to
  `rulepacks/<country>/<year>/history/<version>/` and records its checksum in `history/manifest.json`; `pnpm rulepacks:check`
  (part of `pnpm lint`) keeps released versions frozen and refuses a current version that is already released.
  Stored computations keep the version that produced them and `packChecksum` identifies the exact pack.
  Details: [services/tax-engine/README.md](../../services/tax-engine/README.md#released-versions-pv17).
- Rolling back a pack change means releasing a new version that restores the old content, never editing a released one
  (`CHANGELOG.md` records it; a changed golden case needs an entry, `pnpm rulepacks:golden`).
- Serving an older version: the engine serves only the image's version of each year. Registered bundles of other versions
  are kept in the registry (table `jurisdiction_pack`, object store bucket `rulepacks`) for pinned cases (CY09), which is
  **not built yet** (tax-engine SKILL, "Not yet"). To go back to an older pack today, roll back the tax-engine image (3.1 or 3.2).
  Admin status changes (retire, close) of a version go through the pack registry endpoints with four eyes; steps: tax-engine SKILL, "Pack registry".

### 3.4 Database migrations

Migrations are forward-only and follow expand then contract ([code guidelines, section 8](../engineering/code-guidelines.md)):
a release only adds (tables, nullable or defaulted columns, indexes); a drop or rename happens one release later and
carries a `-- contract: <reason>` comment (`pnpm migrations:check`, part of `pnpm lint`). So the previous release still runs
against the new schema and an image rollback needs no schema rollback. Never edit an applied Flyway file (its checksum
would change) and do not run down scripts: none exist.

Pending contract steps are kept outside the migration folder until the release that may apply them, for example
`db/next-release/drop_bg_detail_columns.sql` in filing-service (filing-service SKILL, "Contract (next release, not applied)").
Apply one only after the release that stopped reading the column is live everywhere. If a migration damaged data, restore
(section 4), do not hand-edit.

## 4. Restore

Full procedure, tools and timings: [backup-restore.md](backup-restore.md). Summary:

1. Back up before risky work: `pnpm backup` (compose stack) or `pnpm backup -- --source k3s` (local-vm data namespace,
   read only). Output goes to `backups/<UTC stamp>/` (git-ignored): `pg/<db>.dump` per database, `pg/globals.sql`
   (contains password hashes: treat the folder as a secret), `s3/<bucket>/...`, and `manifest.json` with row counts,
   Flyway history and checksums. `pnpm backup -- --encrypt` also writes a `.gpg` archive (passphrase file outside the repository).
2. Prove it works: `pnpm backup:rehearse` (backup, restore into a throwaway target, verify, remove the target) and, for WAL
   archiving and point-in-time recovery, `pnpm restore:rehearse` (Y10, throw-away PostgreSQL container, measured RTO and RPO).
3. Restore into a fresh target and inspect:

   ```powershell
   pnpm backup:restore                  # newest backup; or pass a stamp or an archive name
   pnpm backup:cleanup                  # remove the throwaway containers when done
   ```

4. Real recovery of the local stack: stop the services, `pnpm infra:reset`, restore the dumps with
   `pg_restore --create -d postgres` and re-upload the object mirror (the `restore()` function in `scripts/backup.mjs`
   is the reference).
5. Keep the field-encryption keys (section 5) apart from the backups and restore them first: dumps hold ciphertext, and
   without the key id's key the rows cannot be opened. The same for `IDENTITY_SIGNING_KEK`.

What not to do:

- Never restore over running databases. Restore always goes into a fresh target (two throwaway containers
  `tf-rehearsal-pg-<stamp>` and `tf-rehearsal-s3-<stamp>`), then you switch deliberately.
- Never point the scripts at the data of prod or staging: they refuse every namespace except `taxfiller-data`. Restoring
  staging or dev data is **not covered by any script** (manual `pg_restore` into a new namespace, as in the backup document).
  Prod has its own database cluster with a WAL archive and nightly backups once the owner installs it: section 7 (restore test 7.5).
- Never copy a backup folder into a ticket, chat or fixture; it holds personal data.
- Never run `pnpm k8s:down -- --data` or `pnpm infra:reset` without a verified backup.
- Redis, NATS and Mailpit are not backed up (sessions, in-flight events, test mail).
- Scheduled backups and a monitoring alert for a missing backup do not exist yet: backups run only when someone runs them.

## 5. Rotate secrets

Never print a secret value into a ticket, chat or log. Read from the file or Secret, write to the file or Secret.

### 5.1 Where secrets live

| Secret                             | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Environment secrets (cluster)      | git-ignored `deploy/k8s/overlays/<env>/secrets.env` (becomes Secret `data-credentials`: `POSTGRES_SUPERUSER`, `POSTGRES_SUPERPASS`, `SERVICE_DB_PASSWORD`, `REDIS_PASSWORD`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`) and `app-secrets.env` (Secret `app-credentials`: client secrets, `IDENTITY_MFA_KEY`, `IDENTITY_SIGNING_KEK`, `FILING_FIELD_KEYS`, `CONVERSATION_BODY_KEYS`, `COMPLIANCE_FIELD_KEYS`, `ACCOUNTING_FIELD_KEYS` and their `..._ACTIVE`). Keys are listed in the `.example` files. |
| How they are created               | `pnpm vm vm-k8s-env-secrets.sh <env>` (dev, staging, prod) and `pnpm vm vm-k8s-apps.sh` (local-vm): add missing keys with random values (`openssl rand -hex 16`; 32-byte AES keys with `openssl rand -base64 32`), re-apply the Secret. Existing values are kept. Argo CD does not manage Secrets. Sealed Secrets (S13): repository part built, not installed; switch-over in 5.6.                                                                                                            |
| Webhook secrets (optional Secrets) | `billing-payments` key `WEBHOOK_SECRET` (billing), `conversation-inbound` key `SIGNING_SECRET` (conversation), `practice-esign` key `CALLBACK_SECRET` (practice). Declared `optional: true` in the Deployments; not created by the scripts above; while absent every call is refused (401). Notification-service's `NOTIFICATION_EMAIL_EVENTS_SECRET`, `NOTIFICATION_UNSUBSCRIBE_SECRET`, `NOTIFICATION_ADDRESS_HASH_KEY`, `NOTIFICATION_TOKEN_KEYS`: source in the cluster **unverified**.   |
| Argo CD admin                      | git-ignored `deploy/argocd/admin.env` (from Secret `argocd/argocd-initial-admin-secret`)                                                                                                                                                                                                                                                                                                                                                                                                      |
| Gitea                              | admin `taxfiller-admin`: `deploy/platform/gitea/admin.env` and Secret `gitea/gitea-admin`; read-only user `argocd`: `deploy/platform/gitea/argocd-reader.env`                                                                                                                                                                                                                                                                                                                                 |
| Local development                  | defaults in `.env.example`; override in git-ignored `.env.local`. Services refuse the public development keys behind https.                                                                                                                                                                                                                                                                                                                                                                   |
| Backup archive                     | passphrase file (`BACKUP_GPG_PASSPHRASE_FILE`) or age key, outside the repository, in the password manager                                                                                                                                                                                                                                                                                                                                                                                    |

The general loop for a changed value (client secrets, passwords): edit the key in `app-secrets.env` or `secrets.env`
(the file only), re-run `pnpm vm vm-k8s-env-secrets.sh <env>` (or `vm-k8s-apps.sh` for local-vm) to re-apply the Secret,
then restart what reads it: `wsl -d Ubuntu-24.04 -- kubectl -n <ns> rollout restart deployment/<name>`.
Pairs that must change together: `NOTIFICATION_SERVICE_CLIENT_SECRET` (identity and notification-service read the same key:
restart both), `FILING_SERVICE_CLIENT_SECRET` (identity and filing-service), `BFF_SERVICE_CLIENT_SECRET` (BFF reads it as
`FLAGS_CLIENT_SECRET`); see 5.5. Changing a database password in the
Secret does not change the role inside PostgreSQL: rotating `SERVICE_DB_PASSWORD`, `POSTGRES_SUPERPASS`, `REDIS_PASSWORD`
and the S3 keys end to end (store and clients) has **no documented procedure** in the repository: **unverified**.

### 5.2 Field-encryption keys (personal data at rest)

One procedure for every service that seals values with key ids (P07):

| Service              | Key list (and active id)                                    | What the re-seal job moves                                                                                                                            |
| -------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| filing-service       | `FILING_FIELD_KEYS` (`FILING_FIELD_KEY_ACTIVE`)             | every `<col>_kid` column (AC09 job, also to taxpayers' data keys, 5.2a)                                                                               |
| conversation-service | `CONVERSATION_BODY_KEYS` (`CONVERSATION_BODY_KEY_ACTIVE`)   | `sealed_content`, and the sender and subject search indexes of the same records                                                                       |
| compliance-service   | `COMPLIANCE_FIELD_KEYS` (`COMPLIANCE_FIELD_KEY_ACTIVE`)     | `sealed_content`, and the owners' search index of AML files                                                                                           |
| accounting-service   | `ACCOUNTING_FIELD_KEYS` (`ACCOUNTING_FIELD_KEY_ACTIVE`)     | `sealed_content` (people, absences, payslips and declarations of payroll)                                                                             |
| notification-service | `NOTIFICATION_TOKEN_KEYS` (`NOTIFICATION_TOKEN_KEY_ACTIVE`) | `device_token` (token and its lookup index)                                                                                                           |
| identity-service     | `IDENTITY_MFA_KEYS` (`IDENTITY_MFA_KEY_ACTIVE`)             | `user_totp.secret_cipher`, `managed_client.display_name_cipher` and `email_cipher`, `account_phone.phone_cipher`, `signup_origin.display_name_cipher` |
| identity-service     | `IDENTITY_SIGNING_KEKS` (`IDENTITY_SIGNING_KEK_ACTIVE`)     | `signing_key.private_key_enc` (re-wrap; the signing keys themselves do not change, 5.3)                                                               |
| document-service     | `DOCUMENT_DATA_KEKS` (`DOCUMENT_DATA_KEK_ACTIVE`)           | see 5.2a (KEK rewrap only)                                                                                                                            |

Format of every list: `kid1:base64key,kid2:base64key`, each key 32 bytes (AES-256-GCM, `openssl rand -base64 32`); ids match
`[A-Za-z0-9_.-]{1,32}` (`legacy` is reserved in identity). Every stored value names the key that sealed it, decryption
picks the key by that id, new values use the active id. A **re-seal job** in each service (every 5 minutes, 200 rows per
source per tick, compare-and-set, idempotent; `<SERVICE>_RESEAL_ENABLED`, `..._RESEAL_INTERVAL_MS`, `..._RESEAL_BATCH`)
moves every value not sealed with the active id to it, and recomputes the keyed search indexes in the same transaction.
Searches match the index under every configured key meanwhile, so nothing disappears from a list during a rotation. After
each tick a service logs `sealed rows by key id service=… source=… active=… oldRows=… keys=k1:3,k2:40` (ids and counts
only) and sets the gauge `taxfiller.sealed.rows.old_key{service,source}`; values no key opens are counted as
`unreadable` and left as they are.

Rotate (any of the lists above):

1. Add the new key and make it active; **keep the old one in the list**:

   ```powershell
   wsl -d Ubuntu-24.04 -- openssl rand -base64 32    # the only time the new key is on screen; paste it into the file
   ```

   In `deploy/k8s/overlays/<env>/app-secrets.env`: `CONVERSATION_BODY_KEYS=k1:<old>,k2:<new>`, `CONVERSATION_BODY_KEY_ACTIVE=k2`
   (likewise for the others). Re-apply the Secret and restart the service (5.1). All replicas must have the new list
   before any of them is made to seal with the new id: change the list and the active id in one restart only when the
   service restarts all pods together; otherwise add the key first, restart, then switch the active id and restart again.

2. Wait for the job: the log line (or gauge) shows `oldRows=0` for every source of the service, normally within a few
   ticks. To check from outside, `pnpm keys:status` (compose PostgreSQL; `--k3s [namespace]` for a cluster, **unverified**)
   lists every key id per column; `pnpm keys:status --retire k1` exits 1 while any value still names `k1`.
3. Retire: remove `k1:<old>` from the list, re-apply, restart. Keep the removed key in the password manager for as long as
   backups that still hold values sealed with it are kept (section 4): a backup without its keys is unreadable.
4. If `unreadable` is not 0: a value names a key this deployment does not have (lost key, restored data from another
   environment). Do not retire anything until it is explained; the job never deletes such a value.

Never rename a column or record type that is part of the associated data (filing: `caseId|column`; conversation and
compliance: `firm|type|id`; notification: the device id; identity signing keys: the key's kid) without re-sealing.

identity-service from the old single keys: `IDENTITY_MFA_KEY` (a passphrase) and `IDENTITY_SIGNING_KEK` keep working
alone (values without a key id). To make them rotatable, set `IDENTITY_MFA_KEYS=m1:<new>` / `IDENTITY_MFA_KEY_ACTIVE=m1`
and `IDENTITY_SIGNING_KEKS=s1:<new>` / `IDENTITY_SIGNING_KEK_ACTIVE=s1`, leaving the old variables in place; the job moves
the old values (reported as key id `legacy`) to `m1` / `s1`. When `pnpm keys:status --retire legacy` passes, the old
variables can be removed. Nobody enrols their second factor again and nobody is signed out (the signing keys are only
re-wrapped). Rolling back: values sealed with `m1` need `IDENTITY_MFA_KEYS`; keep it.

conversation-service's indexes are keyed HMACs under the body key itself (no separate index key): the re-seal job
recomputes them with the value, so they retire with the body key. notification-service's
`NOTIFICATION_ADDRESS_HASH_KEY` (suppression list and unsubscribe hashes) has no key id and **cannot be rotated** without
losing the suppressions (the addresses are not stored): open item. Where `NOTIFICATION_TOKEN_KEYS` comes from in the
cluster is still **unverified** (5.1).

### 5.2a Per-taxpayer data keys and their key-encryption keys (AC09)

filing-service and document-service seal a taxpayer's values and stored documents with that taxpayer's own data key (DEK)
while flag `privacy.taxpayer_keys` is on. Each service keeps the DEKs of its taxpayers in its own table
`taxpayer_data_key`, wrapped by a key-encryption key (KEK): `FILING_DATA_KEKS` / `FILING_DATA_KEK_ACTIVE` (empty = the
field keys `FILING_FIELD_KEYS` wrap them) and `DOCUMENT_DATA_KEKS` / `DOCUMENT_DATA_KEK_ACTIVE` (empty = a public
development key; new keys are then refused behind https). Same format as the field keys. These variables are **not yet in
the Deployments or `app-secrets.env.example`**: add them before switching the flag on in a cluster.

Before switching the flag on: every pod of both services runs the AC09 release (an older pod cannot read the new values),
and the KEKs are set. The flag targets taxpayers, so a percentage or an allow list can go first.

Rotate a KEK (no data is re-encrypted; only the small wrapped keys change):

1. Add the new KEK and make it active (`FILING_DATA_KEKS=k1:<old>,k2:<new>`, `FILING_DATA_KEK_ACTIVE=k2`; the same for
   `DOCUMENT_...`), re-apply the Secret, restart (5.1). New DEKs are wrapped with `k2`.
2. Rewrap the existing DEKs: filing-service does it by itself (re-seal job, every 5 minutes, 200 keys per tick).
   document-service has no timer yet: run `TaxpayerKeys.rewrap_batch` in a worker pod
   (`python -c "from docscan.config import Settings; from docscan.repositories.db import Database; from docscan.services.datakeys import build_taxpayer_keys; d=Database(Settings().database_url); d.open(); k=build_taxpayer_keys(Settings(), d); print(sum(iter(lambda: k.rewrap_batch(200), 0)))"`) **[unverified in a cluster]**.
3. Check that no key is still wrapped with `k1`: `select kek_id, count(*) from taxpayer_data_key where kek_id is not null group by kek_id`
   in each service's database.
4. Remove `k1` from the list and restart. **Destroying the old KEK is what makes database backups taken before a
   crypto-shred unreadable** (they still hold the wrapped DEK, wrapped with the old KEK): keep each retired KEK exactly as
   long as the backup retention and then destroy it. A regular rotation (proposal: monthly) bounds how long an erased
   person's data stays readable in backups to rotation period + backup retention. Owner decision.

Rotate a DEK: not supported (no need while KEKs rotate; a leaked DEK exposes one taxpayer).

Crypto-shred happens on `user.deleted` in both services (tombstone row with `shredded_at`, one `audit.crypto` log line
with the taxpayer id). A shredded taxpayer's values cannot be read even from a copy; writes for that taxpayer with the flag
on fail. Pods that had the key cached keep it at most the cache time (5 minutes).

Never lose a KEK that still wraps keys: every value of those taxpayers becomes unreadable (as with the field keys).

### 5.3 JWT signing keys (identity-service)

Rotation is implemented and automatic (identity SKILL, "Signing keys"):

- Keys live in table `signing_key` (private half sealed with AES-256-GCM under `IDENTITY_SIGNING_KEK`). Every replica checks
  every 5 minutes. A new key is published (in the JWKS `/oauth2/jwks`) 1 hour before it signs, and the old key stays in the
  JWKS for 2 hours after it stops signing. The active key is replaced after 30 days.
- Rotate now: set `activate_at` of the waiting key to now; to force a new key, make the active key's `activated_at` older
  than the rotation period and wait one check interval. SQL is in the identity SKILL ("Runbook, rotate now"). Emergency
  (a key leaked): force a new key, then set `retire_at = now()` on the old one once the new key signs (tokens signed with
  the old key stop verifying immediately).
- The API gateway (Kong OSS) holds the public keys statically in `kong.yml`, so after every rotation:

  ```powershell
  pnpm gateway:keys --jwks-url http://localhost:8081/oauth2/jwks   # rewrite the key block
  pnpm k8s:gen                                                      # copy into the overlays; then deploy (section 2)
  pnpm gateway:keys --check                                         # exit 1 when the block differs from the JWKS
  ```

  Order: first publish the new key to the gateway (both keys in the block), later drop the old one. Known gap (api-gateway
  README): every environment gets the same key block; production needs its own before a real deployment.

- `IDENTITY_SIGNING_KEK` (the key-encryption key of the stored private keys) and `IDENTITY_MFA_KEY` (second-factor
  secrets and managed clients' fields at rest) rotate with the procedure of 5.2 (`IDENTITY_SIGNING_KEKS`,
  `IDENTITY_MFA_KEYS`, P07): re-wrapping changes no signing key, so no token stops verifying and nobody signs in again.
  Losing a KEK that still wraps a stored key makes that key unreadable and identity refuses to start; the only recovery is
  `delete from signing_key` (all access tokens invalid, everybody signs in again, refresh tokens survive).

### 5.4 Gitea and Argo CD credentials

- Where: see the table in 5.1. Changing the Gitea admin password or the `argocd` reader user's password and re-pointing
  Argo CD's repository credential has no scripted procedure in the repository: **unverified**. Do it in the Gitea UI
  (https://git.taxfiller.localhost), then update the matching git-ignored `*.env` file and the Argo CD repository secret.
- `scripts/vm-k8s-gitea.sh` and `scripts/vm-k8s-argocd.sh` are idempotent install/repair scripts; whether they reset
  passwords is **unverified**.
- A secret found in git: remove it, rotate it (never only delete), and let `pnpm scan:secrets history` confirm. Real
  secrets are never allowlisted ([scanning](../security/scanning.md)).

### 5.5 Service credentials (service-to-service calls, P06)

Which service calls which, with what token, is [contracts/service-calls.yaml](../../contracts/service-calls.yaml)
([contracts README](../../contracts/README.md#service-to-service-calls-p06)). A service that calls another with its own
token holds one OAuth client in identity-service (client credentials, one scope; the token's `aud` is only the target):

| Client (identity)                | Scope / target                     | Secret key in `app-credentials` (read by)                                |
| -------------------------------- | ---------------------------------- | ------------------------------------------------------------------------ |
| `taxfiller-bff-service`          | `flags:read` / admin-service       | `BFF_SERVICE_CLIENT_SECRET` (identity; the BFF as `FLAGS_CLIENT_SECRET`) |
| `taxfiller-notification-service` | `contact-points:read` / identity   | `NOTIFICATION_SERVICE_CLIENT_SECRET` (identity, notification-service)    |
| `taxfiller-filing-service`       | `deadlines:read` / tax-engine      | `FILING_SERVICE_CLIENT_SECRET` (identity, filing-service)                |
| `taxfiller-filing-service`       | `plan-performance:write` / billing | `FILING_SERVICE_CLIENT_SECRET` (identity, filing-service)                |

Rotate one (a leak, a person who knew it left, or yearly):

1. New value in the git-ignored `deploy/k8s/overlays/<env>/app-secrets.env` (`openssl rand -hex 32`; never in chat, a
   ticket or a commit). Re-apply the Secret: `pnpm vm vm-k8s-env-secrets.sh <env>` (local-vm: `pnpm vm vm-k8s-apps.sh`).
2. Restart identity-service first, then the caller:
   `wsl -d Ubuntu-24.04 -- kubectl -n <ns> rollout restart deployment/identity-service`, wait for the rollout, then
   `deployment/<caller>` (bff, notification-service or filing-service). Identity keeps one secret per client, so calls
   between the two restarts fail: the token endpoint answers 401 to the caller, which retries on its next run (the BFF
   keeps its last flag snapshot, notification-service retries the delivery, filing-service skips that reminder sweep
   and sends the prepared returns waiting in `plan_performance_due` later, V40).
   Tokens already issued stay valid until they expire (`taxfiller.identity.access-token-minutes`, 10): rotating the
   secret does not cut off a stolen token; for that rotate the signing key (5.3).
3. Check: the caller's log has no `token_http_401` / `identity_token_http_401`; `pnpm k8s:smoke` passes.

Behind an https issuer identity-service and notification-service refuse to start with the public development values
(`dev-...`). A new service-to-service call: add it to the call map, register the client in identity-service
(`ClientsConfig`, `Scopes.SERVICE_AUDIENCES`), declare `@ServiceCall(scope = ...)` on the target's endpoint, add the
secret key to the `app-secrets.env.example` template in `scripts/k8s-gen-overlays.mjs`, then `pnpm k8s:gen` and
`pnpm contracts:check`.

#### NATS users (P06a)

One NATS user per service, permissions generated from `contracts/asyncapi/events.yaml`
([deploy/README.md](../../deploy/README.md#nats-users-p06a)). Passwords: Secret `nats-credentials` (data and app
namespace), keys `NATS_PASSWORD_<USER>`, from the git-ignored `deploy/k8s/overlays/<env>/nats-secrets.env`.

**First rollout to an environment** (needs every image rebuilt: the clients must send the user and use their own reply
inbox, an old image is refused once NATS has users). Not yet done on any environment (2026-12-19: rendered, validated
and probed against a throwaway server only; the local-vm cluster runs NATS without users). Nothing blocks it any more;
it is the owner's to do. Before starting, `pnpm contracts:check` and `node scripts/nats-auth-probe.mjs` pass.

1. Rebuild and push every image that talks to NATS (in the VM): `scripts/docker-build-all.sh --push` (or one by one:
   identity-service tax-engine filing-service submission-service document-service notification-service practice-service
   work-service conversation-service compliance-service insights-service billing-service bff).
2. local-vm: `pnpm vm vm-k8s-apps.sh --restart` creates `nats-secrets.env` (random `nats-<hex>` values), applies the
   overlay (the new `nats-config` ConfigMap restarts NATS with users, the Secret `nats-credentials` in both namespaces) and
   restarts every Deployment onto the new images. Other environments: `pnpm vm vm-k8s-env-secrets.sh <env>` first, then the
   commit through Argo CD as usual.
   Order, so that nothing is lost: the new images first (they send a user and work against the server without users,
   which ignores credentials), NATS with users last. Its streams and consumers stay in `/data` (the same store directory
   as before), publishers buffer and outboxes keep their rows while NATS restarts, and durable consumers resume from
   their last acknowledgement.
3. Check: `wsl -d Ubuntu-24.04 -- kubectl -n taxfiller-data logs statefulset/nats | grep -i violation` is empty (a line
   names the user and the subject it was refused), every Deployment is ready (`pnpm vm vm-k8s-apps-check.sh`), and
   `pnpm k8s:smoke` passes (an upload is scanned: document-service publishes and the worker consumes).
4. Going back: re-apply the previous `nats.yaml` (args `-js -sd /data -m 8222`, no config file); old and new images both
   work against a server without users.

**Rotate one password** (leak, or yearly): new value in `nats-secrets.env` (`nats-` followed by `openssl rand -hex 16`;
never in chat, a ticket or a commit), `pnpm vm vm-k8s-env-secrets.sh <env>` (local-vm: `pnpm vm vm-k8s-apps.sh`), then
`kubectl -n <data ns> rollout restart statefulset/nats` and right after it `kubectl -n <app ns> rollout restart
deployment/<service>`. Between the two restarts the service cannot reconnect (it retries every second and buffers
publishes; outboxes keep their rows until NATS answers).

**Check the permissions without a cluster**: `node scripts/nats-auth-probe.mjs` does it all and cleans up: `nats-server -t`
on both generated configs, a throwaway NATS (container `taxfiller-nats-auth-check`, port `NATS_CHECK_PORT`, default
14222, the development passwords of `infra/nats/nats.conf`; never the compose NATS or the cluster), the probes of the
three clients with `NATS_AUTH_CHECK_URL` set, the refusals the server logged, and the container removed. The probes:
jnats `libs/messaging` `NatsPermissionsProbeTest` (filing-service publishes its events and is refused `user.registered`,
consumes with its own durable and is refused notification-service's; submission-service's ordered consumer;
insights-service's rebuild consumer), BFF `test/natsBus.test.ts` (its durable `bff-portal-access`, a core firm event
subject, refused `STREAM.INFO.BILLING`), document-service `tests/test_bus_auth.py` (its three streams, the erasure durable
`document-user-deleted`, the firm access durables on MEMBERS and PRACTICE, refused BILLING and filing-service's
durable). Step by step: `pnpm vm vm-nats-auth-check.sh test|start|logs|stop`, with the probes run in between. Every logged refusal is one a probe expects.

**Check the compose NATS**: `node --test scripts/nats-compose-permissions.test.mjs` (also in `pnpm contracts:check`) logs in
to the running compose NATS as every user and proves each is refused another service's subject, another service's inbox
and a stream it does not use; skipped with the reason when no NATS answers (`NATS_COMPOSE_URL`, default
`nats://localhost:4222`) or when it accepts any login.

### 5.6 Sealed Secrets (S13)

**State: repository part built and tested offline; not installed, every environment off.** Secrets are still applied by hand
(5.1). What exists: the controller's values and namespace ([deploy/platform/sealed-secrets](../../deploy/platform/sealed-secrets/README.md)),
the installer `scripts/vm-k8s-sealed-secrets.sh` (controller, `kubeseal`, certificate, key backup and restore), the sealing
script `scripts/vm-k8s-seal-secrets.sh`, the read-only `scripts/vm-k8s-secrets-compare.sh`, and the generator setting
`sealedSecrets` per environment in `scripts/k8s-gen-overlays.mjs` (false everywhere; `pnpm k8s:gen` output unchanged).
Offline test: `node --test scripts/sealed-secrets.test.mjs`. The chart and `kubeseal` SHA-256 pins are still empty
(README, "Pin the downloads"): the installer refuses until they are set.

**Switch-over, in one sitting** (one environment at a time; prod last). Keep `wsl -d Ubuntu-24.04 -- sleep infinity` open.

1. Pin the downloads, then `pnpm k8s:mem` (the controller asks for 32 Mi) and install:
   `pnpm vm vm-k8s-sealed-secrets.sh` and `pnpm vm vm-k8s-sealed-secrets.sh --kubeseal`.
2. Back up the key at once: `pnpm vm vm-k8s-sealed-secrets.sh --backup ~/sealed-secrets-keys-<date>.yaml`, store it in the
   password manager, delete the file from the VM. Fetch the certificate: `pnpm vm vm-k8s-sealed-secrets.sh --cert`
   (writes `deploy/platform/sealed-secrets/pub-cert.pem`; public, commit it).
3. Prove the env files equal the live Secrets: `pnpm vm vm-k8s-secrets-compare.sh <env>` must end with "every Secret
   matches". `data-credentials` was never replaced once created, so a difference there means the file is stale: copy the
   live value into the file without printing it, in the VM in the overlay folder, for one key `<KEY>`:

   ```bash
   export V="$(kubectl -n <ns> get secret data-credentials -o jsonpath='{.data.<KEY>}' | base64 -d)"
   awk -v k='<KEY>' 'index($0, k "=") == 1 { print k "=" ENVIRON["V"]; next } { print }' secrets.env >secrets.env.new
   mv secrets.env.new secrets.env; unset V
   ```

   then compare again. Do not seal a file that differs: the controller would replace the Secret and the services would no
   longer match the passwords inside PostgreSQL.

4. Seal: `pnpm vm vm-k8s-seal-secrets.sh <env> --cert deploy/platform/sealed-secrets/pub-cert.pem` (a relative `--cert` is
   taken from the repository root). The files hold only `encryptedData`; the script refuses anything else.
5. Let the controller take over the hand-made Secrets: for each Secret of the environment
   (`kubectl -n <ns> annotate secret <name> sealedsecrets.bitnami.com/managed=true`), because the controller does not
   overwrite a Secret it did not create without it. Data namespace: `data-credentials`, `nats-credentials`; app namespace:
   `data-credentials`, `app-credentials`, `nats-credentials`.
6. dev, staging, prod: set `sealedSecrets: true` for the environment in `ENVS` of `scripts/k8s-gen-overlays.mjs`, run
   `pnpm k8s:gen` and `pnpm k8s:render`, commit the generator change, the two `sealed-secrets.yaml` files and
   `pub-cert.pem` together. Argo CD then syncs the SealedSecrets (wave -1) with the rest when git:sync is on (2.1); by hand
   meanwhile: `kubectl apply -f deploy/k8s/overlays/<env>/data/sealed-secrets.yaml` and the `apps/` one.
   local-vm (hand-kept overlay): replace its `secretGenerator` block in `deploy/k8s/overlays/local-vm/kustomization.yaml`
   with `resources: [../../base, sealed-secrets.yaml]` (keep `generatorOptions` only if another generator remains), then
   `pnpm vm vm-k8s-apps.sh`.
7. Verify: `kubectl -n <ns> get sealedsecrets` shows every one `Synced: True`; the Secrets keep their values (run step 3
   again: everything matches); pods do not restart by themselves (a Secret update with the same values changes nothing).
8. From then on `vm-k8s-env-secrets.sh` is no longer run for that environment (it would re-apply the Secret by hand and the
   controller would put the sealed values back at its next sync). A changed value: edit the env file, re-run step 4, commit,
   sync, restart what reads it (5.1).

**Roll back** (per environment): set `sealedSecrets: false` again, `pnpm k8s:gen`, commit; Argo CD prunes the SealedSecrets (or
delete them by hand where pruning is off), and the Secrets stay because they carry no owner reference (`skip-set-owner-references`). Then remove the
`sealedsecrets.bitnami.com/managed` annotation if wanted and go back to `vm-k8s-env-secrets.sh` (5.1). For local-vm put the
`secretGenerator` block back. Uninstalling the controller (`helm uninstall sealed-secrets -n sealed-secrets`) leaves every
Secret in place; keep the key backup in case of a later return.

**Key renewal and rotation.** The controller makes a new sealing key every 30 days and keeps the old ones, so files sealed
earlier still decrypt; after a renewal fetch the certificate again (`--cert`), commit it and back the keys up again. A
renewal does not re-encrypt anything: to move existing files to the newest key re-run step 4 (or `kubeseal --re-encrypt`).
If a key may have leaked, renewal is not enough (the old key still decrypts what is in git): rotate the values themselves
(5.1 to 5.5), re-seal, then delete the old key Secrets in namespace `sealed-secrets` and restart the controller.

**Restore of the keys** (new cluster, lost key Secret): `pnpm vm vm-k8s-sealed-secrets.sh --restore <backup file>`; details
in the README ("Back up the keys"). Without a backup: install fresh, fetch the new certificate, re-seal every environment
from its env files (step 4) and commit.

## 6. Read alerts

### 6.1 What exists today

No alerting is running yet: the monitoring stack (Prometheus, Grafana, rules, dashboards; item Y12) is written and checked offline
but **not installed** (install: `pnpm vm vm-k8s-monitoring.sh`, section 6.2); Alertmanager is off by design, Loki, Grafana Alloy
and Grafana Tempo (Y13, OP04, section 6.4) are written and checked offline and not installed either. Today you have:

- Health: `pnpm k8s:check`, `pnpm k8s:smoke`, `pnpm vm vm-k8s-apps-check.sh`, `/actuator/health/{liveness,readiness}` on every
  Kotlin service, `/api/v1/health` through Kong.
- Cluster views: Headlamp, `k9s`, `pnpm k8s:mem`, `kubectl top` (metrics-server is installed).
- Logs and events (read only):

  ```powershell
  wsl -d Ubuntu-24.04 -- kubectl -n taxfiller get pods
  wsl -d Ubuntu-24.04 -- kubectl -n taxfiller logs deployment/<name> --tail=200
  wsl -d Ubuntu-24.04 -- kubectl -n taxfiller logs deployment/<name> --previous
  wsl -d Ubuntu-24.04 -- kubectl -n taxfiller describe pod <pod>
  wsl -d Ubuntu-24.04 -- kubectl -n taxfiller get events --sort-by=.lastTimestamp
  wsl -d Ubuntu-24.04 -- kubectl -n argocd get applications
  ```

  Replace `taxfiller` with `taxfiller-prod`, `taxfiller-data` and so on. Logs hold no personal or tax data by rule; if you see
  some, treat it as an incident and report it.

- Log audit (P04): proves that service logs hold no personal or tax data (EGN, IBAN, e-mail, card patterns, e2e markers):

  ```powershell
  pnpm dev:stack -- --logs                                  # one log per service in .dev-logs
  node scripts/log-audit.mjs --dir .dev-logs                # exit 1 when something is found; reports service, line, kind only
  ```

- Security scanning: `pnpm scan:deps`, `pnpm scan:images`, `pnpm scan:secrets` (CI also nightly at 03:17 UTC, in
  `.github/workflows/security-nightly.yml`; **unverified** that it runs anywhere while nothing is pushed).
- Application signals other than logs: audit events (`audit.decision.v1`, [contracts/events/audit.md](../../contracts/events/audit.md))
  and flags (admin panel `admin.<env host>`). A dashboard or alert on them does not exist (the Y12 stack watches infrastructure and service metrics, not these).
- Requests from people about their own data (access, erasure, objection and the rest): [data-subject-requests.md](data-subject-requests.md).

### 6.2 Prometheus and Grafana (Y12; after the owner installs them)

[deploy/platform/monitoring/README.md](../../deploy/platform/monitoring/README.md) has install, memory estimate, checks and the list of
services that export no metrics yet. Grafana: https://grafana.taxfiller.localhost (credentials in the git-ignored
`deploy/platform/monitoring/grafana-admin.env`); open "Platform overview" first, then "Service · <name>". There is no
Alertmanager: firing alerts are read in Grafana (Alerting) or in Prometheus
(`kubectl -n monitoring port-forward svc/monitoring-prometheus 9090`, Alerts). Retention is 3 days. The chart's own rules
(`KubePodCrashLooping`, `KubePersistentVolumeFillingUp`, `Watchdog`, ...) fire as well; `Watchdog` always fires and proves the
rule engine works.

| Alert                                                                   | Fires when                                                                                               | First check                                                                                                               |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `TaxfillerServiceDown` (critical)                                       | a Deployment wants pods and has none available for 5 min                                                 | `kubectl -n <ns> get pods`, `describe pod`, `logs --previous`; section 6.3                                                |
| `TaxfillerStatefulSetDown` (critical)                                   | a StatefulSet in our namespaces (PostgreSQL, NATS, Redis, SeaweedFS, Mailpit) has no ready pod for 2 min | same; for data stores see section 4 before any restore                                                                    |
| `TaxfillerDeepHealthFailing` (critical)                                 | `GET /api/v1/health/deep` answered only 503 for 2 min (identity-service or its database down)            | `logs deploy/identity-service`, then the data namespace; **waits for** Uptime Kuma (OP02), which calls it every minute    |
| `TaxfillerOutboxStuck` (critical)                                       | a service's oldest unpublished outbox row is older than 5 min (for 1 min)                                | NATS first, then `outbox event not published` in the service log; rows are kept, nothing is lost                          |
| `TaxfillerOutboxRelayFailing` (warning)                                 | 3 or more failed outbox publishes (`kind=publish`) or relay passes (`kind=pass`) in 5 min, for 2 min     | `publish`: NATS; `pass`: the service's database                                                                           |
| `TaxfillerConsumerLagHigh` / `TaxfillerConsumerLagGrowing` (warning)    | over 100 messages wait for a consumer for 5 min / the backlog never reached 0 in 10 min and grew         | the consuming service's log (`consumer ... will retry`), what its handler calls, NATS                                     |
| `TaxfillerEventParked` (critical)                                       | a consumer failed one event at every step of the backoff (about 45 min); it is retried every hour        | 6.2a; the log line `message parked` names the subject and the error                                                       |
| `TaxfillerEventGivenUp` (warning)                                       | an e-mail (after nearly 4 h) or a phone code (after 2.5 min) was given up                                | the mail or text provider; `message_log` has the message as `dead`                                                        |
| `TaxfillerDatabasePoolExhausted` (warning)                              | a request or event waited over 5 s for a database connection                                             | the database and its slow queries (`log_lock_waits`), then the count in [capacity.md](capacity.md)                        |
| `TaxfillerNatsClientDisconnected` (critical)                            | a service's NATS client is disconnected, or failed to connect 3 times in 2 min, for 1 min                | NATS itself (`TaxfillerStatefulSetDown`), else the NATS user and password (5.5) and the NetworkPolicy                     |
| `TaxfillerPodRestartingOften` (warning)                                 | 3 or more container restarts in 30 min                                                                   | OOMKilled in `describe pod`, a failing probe, logs `--previous`                                                           |
| `TaxfillerContainerNearMemoryLimit` (warning)                           | memory working set above 90% of the limit for 10 min                                                     | `pnpm k8s:mem`; raise the limit in `scripts/k8s-gen-overlays.mjs` or find the leak                                        |
| `TaxfillerNodePressure` (critical)                                      | the node reports memory, disk or PID pressure for 5 min                                                  | `pnpm k8s:mem`, `pnpm k8s:park <env>`, free space on drive C:                                                             |
| `TaxfillerHigh5xxRate` (warning)                                        | more than 5% of a service's requests fail with 5xx for 10 min                                            | logs of the service and the ones it calls; **waits for** `/actuator/prometheus` on the service                            |
| `TaxfillerHighLatencyP95` (warning)                                     | p95 above 1.5 s for 10 min (at least 0.1 request/s)                                                      | slow endpoint panel of the service dashboard, its database; **waits for** metrics with histograms                         |
| `TaxfillerPvcFillingUp` / `TaxfillerPvcAlmostFull`                      | a volume under 15% free for 15 min (warning) / under 5% for 5 min (critical)                             | which claim; back up (section 4); local-path cannot be resized in place                                                   |
| `TaxfillerCertificateExpiringSoon` / `...ExpiresInDays` / `...NotReady` | a certificate expires in under 14 days (warning) / 3 days (critical), or is not ready for 15 min         | `kubectl describe certificate`, issuer `taxfiller-ca`, cert-manager logs                                                  |
| `TaxfillerBackupJobFailed` / `TaxfillerBackupStale`                     | a Job named `*backup*` failed / no successful `*backup*` CronJob run in 36 h                             | `kubectl logs job/<name>`; **waits for** the backup CronJob of P11 (today backups run by hand, section 4)                 |
| `TaxfillerClamdDown` (critical)                                         | the `clamav` Deployment has no available pod for 3 min                                                   | uploads answer 503 `malware_scan_unavailable`; `describe pod -l app=clamav` (a signature reload under a minute is normal) |
| `TaxfillerDeadLetterDeliveries` (warning)                               | `notification_delivery_dead_total` grew in 15 min                                                        | provider status, the dead rows (AF22); **waits for** that counter in notification-service                                 |
| `TaxfillerScanQueueBacklog` (warning)                                   | more than 50 document scans pending for 15 min                                                           | `kubectl -n <ns> logs deploy/document-worker-bg`, NATS                                                                    |

An alert marked "waits for" has no data until the service exports the metric, so it stays silent: silence there is not proof
of health. The "service down", restart, memory, node, volume, certificate and clamd alerts do not depend on service metrics.

### 6.2a A parked event

An event is never dropped because its handler failed. It waits 1 s, 5 s, 30 s, 2 min, 10 min, 30 min and then an hour between
tries, for as long as its stream keeps it (30 days, IDENTITY 7 days). While only the database is away the consumer holds the
event and asks again every 5 s, so an outage parks nothing.

1. Find the cause in the service's log (`message parked`: consumer, subject, deliveries, error class). Fix it and deploy.
2. Nothing to replay by hand: the next hourly try handles it. To try at once, restart the service's pods after the ack wait
   (30 s).
3. An event that can never be handled (a bug in the sender) keeps the alert on. Handlers drop malformed payloads themselves;
   make the handler do so for this one too, do not delete it from the stream.
4. Later events overtook the parked one. That is safe: each service keeps the time of the newest event it applied
   (`projection_time`, libs/records `ProjectionClock`) and a late one changes nothing newer.

**Rolling back** to an image from before 28 December 2026: that release cannot take over a consumer without a delivery limit and
its consumers stay down (`existing consumer cannot be modified`). Delete the service's consumers first
(`nats consumer rm <stream> <durable>`); the old release creates them again and reads the stream from the start, and repeats
are recognised by event id.

### 6.4 Logs: Loki and Alloy (Y13)

[deploy/platform/monitoring/README.md, "Logs (Y13)"](../../deploy/platform/monitoring/README.md#logs-y13) has the design, the memory
estimate and the checks. **Written and validated offline; not installed.** Logs of the taxfiller namespaces only; whatever
looks like personal data (ЕГН, IBAN, e-mail, phone number, JWT or bearer token) is **masked by Alloy before it is stored**
and counted. This is the second line of defence: the rule stays that services do not log personal data.

**Install** (owner; needs the Y12 stack, section 6.2):

```powershell
pnpm k8s:mem                                  # about 0.3 GB more; the VM should have 2 GB available
pnpm logging:check                            # patterns, generated pipeline, helm template, kubeconform, alloy validate, Kyverno
pnpm vm vm-k8s-logging.sh                     # charts by SHA-256, Loki, Alloy, Tempo (OP04), then the ConfigMap, data sources, monitors, rules
pnpm vm vm-k8s-logging.sh --ours-only         # after `pnpm logging:gen` (changed pattern) or a rule change; Alloy reloads itself
wsl -d Ubuntu-24.04 -- kubectl -n monitoring get pods     # loki-0, tempo-0 and alloy-<hash> (one per node) Ready
```

Read the logs: Grafana (https://grafana.taxfiller.localhost), Explore, data source **Loki**, or the last row of every
"Service · <name>" dashboard. Labels: `namespace`, `app`, `pod`, `container`. Examples:

```logql
{namespace="taxfiller-prod", app="filing-service"} |= "ERROR"
sum by (app) (count_over_time({namespace=~"taxfiller.*"} |~ `(?i)\b(error|exception)\b` [15m]))
```

`kubectl logs` still works and shows the raw, unmasked console output (use it with the care of section 6.1).

**Traces (OP04)**: Tempo (single binary, 7 days, 3 Gi volume `storage-tempo-0`, kept when the release is removed) is installed by the same script; Grafana, Explore, data source **Tempo**, and the trace id of a log line in Loki is a link. Nothing exports traces in the cluster until `MANAGEMENT_OTLP_TRACING_ENDPOINT` (Kotlin services) and `OTEL_EXPORTER_OTLP_ENDPOINT` (BFF) are set to `http://tempo.monitoring.svc.cluster.local:4318` per environment ([tracing.md](../engineering/tracing.md#in-the-cluster-op04)). Spans hold no personal or tax data; if one does, fix the instrumentation, then drop the traces with `kubectl -n monitoring scale statefulset tempo --replicas=0`, delete the claim `storage-tempo-0`, scale back to 1.

**Retention (logs)**: 14 days, the volume is 5 Gi (`storage-loki-0`, kept when the release is removed). The period is a proposal for the
DPO to confirm (DPIA draft, section 4, gap G13). To change it: `limits_config.retention_period` in
`deploy/platform/monitoring/loki-values.yaml`, then `helm upgrade` through `pnpm vm vm-k8s-logging.sh`. To drop all logs now:
`kubectl -n monitoring scale statefulset loki --replicas=0`, delete the claim `storage-loki-0`, scale back to 1 (this
cannot be undone).

**Check that no personal data arrives** (after every e2e run against the cluster, and when you change a pattern):

```powershell
# 1. e2e against the environment being checked (section 1.3), note the time
pnpm e2e
# 2. what did the pipeline mask during the run? Prometheus (Grafana Explore, data source Prometheus); the answer must be empty
#    sum by (namespace, app) (increase({__name__=~"loki_process_custom_pii_masked_.+_total"}[1h])) > 0
# 3. does a stored line still match a pattern? (it must not: masking runs before storing); prints kind and count only
wsl -d Ubuntu-24.04 -- kubectl -n monitoring port-forward svc/loki 3100 &     # leave it open, or use a second terminal
node scripts/log-pii-patterns.mjs --query-loki http://localhost:3100 --range 1h   # exit 1 when any count is above 0
# 4. which services tried to log it? (their own redactor left [email], [iban], ... markers); a defect to fix, not an incident
node scripts/log-pii-patterns.mjs --logql | tail -1                         # paste that query in Explore, data source Loki
```

Step 2 empty and step 3 all zero means: the pipeline saw no personal data and no stored line looks like it. Step 3 above zero
with step 2 empty means the pipeline is broken (the generated config is not the one running: `kubectl -n monitoring get cm alloy-config
-o yaml`, `kubectl -n monitoring logs ds/alloy`). The per-pattern queries are `node scripts/log-pii-patterns.mjs --logql`
(the same expressions Alloy uses; `pnpm logging:test` runs them over sample lines).
For a stronger check on the raw output, `node scripts/log-audit.mjs` (section 6.1) verifies the ЕГН and IBAN check digits and
the e2e markers on a copy of the logs; Alloy matches by shape, so it flags more, never less.

| Alert                                    | Fires when                                                                    | First check                                                                                                                                   |
| ---------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `TaxfillerPersonalDataInLogs` (critical) | a masked-PII counter appeared or grew in the last hour; stays firing for 24 h | the labels name namespace, app and container: **a service logged personal data**, see below                                                   |
| `TaxfillerLogPipelineDown` (warning)     | Alloy has an unavailable pod, or Loki has no ready pod, for 10 min            | `kubectl -n monitoring describe pod`, `logs ds/alloy`, `logs statefulset/loki`; Kyverno `policyreport` for a blocked image                    |
| `TaxfillerLogsNotIngested` (warning)     | Loki received no bytes for 30 min while application pods run                  | Alloy logs: RBAC (`pods/log`), the `NODE_NAME` selector, the push URL; `kubectl -n monitoring port-forward svc/alloy 12345` then the Alloy UI |
| `TaxfillerLokiVolumeFillingUp` (warning) | the Loki volume has under 15% free for 15 min                                 | the log volume panel of "Platform overview" and the noisiest service dashboard; lower the retention or fix the chatty service                 |

**When `TaxfillerPersonalDataInLogs` fires**

1. Do not paste or ship the raw logs of the named container: `kubectl logs` holds the unmasked line (Loki does not). Loki
   holds only the masked line; the node's container log files hold the raw one until they rotate.
2. Find the statement: copy a time window to a file, `node scripts/log-audit.mjs --file <copy>` (reports service, line and kind,
   never the value), then find the log call in the code of that service (BFF and document-service do not have the Kotlin
   `Redactor`). Delete the copy afterwards.
3. Fix the statement (log ids, counts and statuses, never values), add a log-capture test to the service (P04), release.
4. Decide whether it was real data (production namespaces) or a test value (dev, staging with synthetic values). Real data
   in a production log is an incident for the DPO: who could read the logs meanwhile (Grafana users, `kubectl` users), how long, and the
   raw container logs on the node; Loki never held it unmasked.
5. A false positive (an id or a number that only looks like an ЕГН): prefer to change the log line; if the pattern is too wide,
   narrow it in `deploy/platform/monitoring/log-patterns.json`, run `pnpm logging:gen`, `pnpm logging:test`, and
   `pnpm vm vm-k8s-logging.sh --ours-only`. Never widen an allow list for real data.
6. After the fix the alert clears when the counter disappears: `kubectl -n monitoring rollout restart daemonset/alloy` resets
   the counters (a firing alert is kept for 24 h after the last increase).

### 6.5 Status page and uptime checks: Uptime Kuma (OP02)

[deploy/platform/uptime-kuma/README.md](../../deploy/platform/uptime-kuma/README.md) has the design. **Written and validated
offline; not installed.** HTTP checks of `/healthz`, the OIDC discovery document, `/api/v1/health` and the admin host for every
environment, and a public status page (Web application, Sign-in, API) without internal host names.

**Install** (owner):

```powershell
pnpm k8s:mem                                  # 128 Mi requested
pnpm vm vm-uptime-check.sh                    # loader dry run, kustomize, kubeconform, Kyverno CLI
pnpm vm vm-k8s-uptime.sh                      # workload, account (login in deploy/platform/uptime-kuma/uptime-kuma-admin.env), monitors, then the ingresses
pnpm vm vm-k8s-uptime.sh --monitors-only      # after editing monitors.json (staging and dev monitors are paused until enabled there)
```

Status page: https://status.taxfiller.localhost. Admin UI: https://status-admin.taxfiller.localhost (login, address allow list).

### 6.6 Dependency updates: Renovate (OP06)

[deploy/platform/renovate/README.md](../../deploy/platform/renovate/README.md) and the root `renovate.json`. **Written and
validated offline; not installed, never run.** A weekly CronJob opens pull requests in the local Gitea; no automerge. Needs the
bot account and token made by hand (README, "Bot account and token") and `main` synced to Gitea (section 2.1).

```powershell
pnpm vm vm-k8s-renovate.sh                    # Secret from the git-ignored renovate.env, CronJob (suspended)
pnpm vm vm-k8s-renovate.sh --run-once         # one Job now, follows the log
pnpm vm vm-k8s-renovate.sh --enable           # weekly, Monday 03:00
```

### 6.7 Error tracking: GlitchTip (OP01)

[deploy/platform/glitchtip/README.md](../../deploy/platform/glitchtip/README.md) has the design, [ADR 0005](../adr/0005-error-tracking.md)
what is sent and how it is scrubbed. **Written and validated offline; not installed.** Only the BFF reports so far: its
unexpected 500s and crashes, never 4xx, scrubbed with the log patterns before they leave the pod.

**Install** (owner):

```powershell
pnpm k8s:mem                                  # about 350 Mi requested
pnpm vm vm-glitchtip-check.sh                 # kustomize, kubeconform, secret checks, Kyverno CLI
pnpm vm vm-k8s-glitchtip.sh                   # deploy/platform/glitchtip/glitchtip.env (git-ignored), Secret, workload, account, Ingress
```

UI: https://errors.taxfiller.localhost (address allow list as the admin panel; login in `glitchtip.env`).

**Turning the BFF's reports on** for one environment (all three are needed; each alone sends nothing):

1. In GlitchTip: organisation, project `bff`, copy the DSN and replace its host with the Service:
   `http://<key>@glitchtip.glitchtip.svc/<project id>`.
2. Add `BFF_ERROR_TRACKING_DSN=<that DSN>` to the environment's git-ignored `app-secrets.env`, set `errorTracking: true`
   for the environment in `scripts/k8s-gen-overlays.mjs`, run `pnpm k8s:gen` and `pnpm k8s:render`, commit, sync and
   deploy as usual (section 2). The BFF reads the optional key as `ERROR_TRACKING_DSN`.
3. Turn `ops.error_reporting` on for the environment in the admin panel (Flags). Turning it off stops reports within the
   flag refresh (30 s) without a deploy.

**document-service** (API and scan workers) is turned on the same way, with its own project `document-service`, the
Secret key `DOCUMENT_ERROR_TRACKING_DSN` and the same `errorTracking: true` (the generator adds `ERROR_TRACKING_DSN` and
`ERROR_TRACKING_ENVIRONMENT` to its Deployments). Its pods are admitted in GlitchTip's NetworkPolicy and the workers' egress
policy allows TCP 8000 to the glitchtip namespace.

Egress: no NetworkPolicy limits the BFF's egress today; the glitchtip namespace admits only ingress-nginx and pods labelled
`app: bff` of the app namespaces. If an egress policy for the BFF is added, it must allow TCP 8000 to the glitchtip namespace.

**Checks after turning it on:** a test error in GlitchTip shows only the fields listed in ADR 0005; the BFF logs
`error report dropped` with a reason (`rate`, `scrub`, `send`, `error`) and nothing else when a report is lost. Search the
stored events for the patterns now and then (Issues, search `@`, `BG`, `eyJ`); a hit means a rule is missing: turn the flag
off, delete the events, add the rule.

### 6.3 Symptoms and first checks

| Symptom                                             | First checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Site does not open at `https://taxfiller.localhost` | Is the VM running (`wsl -l -v`, start the keep-alive, 1.1)? `pnpm k8s:check` (port 443 forward `taxfiller-port-holder`, ingress, certificate); CA trusted (`deploy/k8s/local-ca.crt`).                                                                                                                                                                                                                                                                                                                                                               |
| Everything down after some minutes idle             | The VM stopped after the last WSL command ended: keep `wsl -d Ubuntu-24.04 -- sleep infinity` running, then `pnpm k8s:check`.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Pod `CreateContainerConfigError`                    | A Secret key is missing: run `pnpm vm vm-k8s-env-secrets.sh <env>` (or `vm-k8s-apps.sh`), then restart. Typical after a release with new keys (identity, BFF, notification-service).                                                                                                                                                                                                                                                                                                                                                                 |
| Pod `CrashLoopBackOff` right at start               | `kubectl logs --previous`. Identity refuses to start with a development key behind https, a wrong KEK, or a KEK that cannot open the stored key; filing, conversation and compliance refuse without their key lists.                                                                                                                                                                                                                                                                                                                                 |
| Pod `Pending`                                       | `kubectl describe pod`: quota or memory (`pnpm k8s:mem`; park unused environments, 1.2), or an unbound volume. Disk on drive C: under 3 GB makes the platform scripts refuse to start.                                                                                                                                                                                                                                                                                                                                                               |
| Sign-in fails, all API calls 401                    | identity-service up? `pnpm k8s:smoke`. After a key rotation or a KEK problem: the gateway's key block differs from the JWKS: `pnpm gateway:keys --check`.                                                                                                                                                                                                                                                                                                                                                                                            |
| Errors 413 on upload or other limits                | Kong limits (1 MB on `/api`, 64 KB on identity); uploads go to `s3.<env host>` with a 20 MB limit (deploy/README).                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Upload rejected                                     | document-service malware scan (ClamAV in the data namespace, `clamav` pod; fail closed when no verdict) and hostile-upload checks: document-service README, "Hostile uploads".                                                                                                                                                                                                                                                                                                                                                                       |
| Webhook calls answered 401                          | The optional webhook Secret (5.1) is absent or differs from the provider's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Argo CD Application `OutOfSync` or `Degraded`       | `kubectl -n argocd get applications`; for dev a failed sync needs the next commit or a hard refresh (2.3); prod auto-syncs. Remember sync to Gitea is off (2.1).                                                                                                                                                                                                                                                                                                                                                                                     |
| Calculation or rule problems for one tax year       | Rule pack version in the response (`packVersion`, `packChecksum`) against `history/manifest.json`; `pnpm rulepacks:check`; tax-engine logs; roll back the image (3.3).                                                                                                                                                                                                                                                                                                                                                                               |
| A service cannot reach its database                 | `pnpm vm vm-k8s-apps-check.sh` (network policies), `postgres-0` in `taxfiller-data` Ready (prod after the cutover: `kubectl -n taxfiller-prod-data get cluster pg`, 7.11), the `data-credentials` Secret exists; the data and apps Applications do not wait for each other, services retry.                                                                                                                                                                                                                                                          |
| No mail in tests                                    | Mailpit (local stack and cluster); real e-mail delivery is not configured: **unverified**.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Memory pressure, slow cluster                       | `pnpm k8s:mem`; `pnpm k8s:park` dev and staging; metrics-server may need 40 s scrape timeout (already set by `vm-k8s-install.sh`).                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Paid plan not marked performed after preparing      | filing flag `billing.plan_performance` on for the taxpayer and billing's `billing.withdrawal` on for the account? filing log `plan performance not sent ... code=` (`token_http_401`: the client secret, 5.5; `billing_...`: billing down or refusing) or `plan performance closed outcome=not_taken` (billing answered 4xx, usually its flag off). Rows wait in `plan_performance_due` (outcome null) and are retried with backoff up to `max-attempts`; nothing in the preparation depends on them (filing SKILL, "Paid plans: full performance"). |
| Suspected personal data in logs                     | Stop sharing the logs, run `node scripts/log-audit.mjs` on a copy, report the service and line (never the value). With the log stack installed: alert `TaxfillerPersonalDataInLogs`, section 6.4.                                                                                                                                                                                                                                                                                                                                                    |

## 7. Production database: CloudNativePG (Y09)

**Off since 2026-12-21 (owner decision):** prod keeps the plain `postgres` StatefulSet until CloudNativePG and the Barman Cloud
plugin are installed in the VM; Argo CD refused the whole `taxfiller-prod-data` Application while their CRDs were missing.
`ENVS.prod.cnpg` is `null`. To start this section, set it back to `{ cutover: false, retireOldPostgres: false }` after the
install (7.1), `pnpm k8s:gen`, and sync. Every environment's data Application runs the sync hook Job `postgres-roles`
(`postgres-init` against the existing volume), so a service added later gets its `<name>_svc` role and database without
this section.

Cluster `pg` in `taxfiller-prod-data`: instances `pg-1` and `pg-2` (one primary, one streaming replica), PostgreSQL 16, services
`pg-rw` (primary), `pg-ro` (replicas), `pg-r` (any). One database and one login role per service, `<name>` and `<name>_svc`,
the same layout as the old server (`infra/postgres/init/01-service-databases.sh`); services never share a database. The WAL is
archived continuously and a base backup is taken every night at 02:00 UTC (from the replica), both to the bucket `pg-backups` of the
SeaweedFS in the same namespace through the Barman Cloud plugin; backups older than the recovery window of 30 days are deleted.
Everything below is **owner-run**: nothing in the repository installs or applies it, and until the cutover (7.8) the services use the
old `postgres-0`. Files and sizing: [deploy/platform/cnpg/README.md](../../deploy/platform/cnpg/README.md). Commands run from the
repository root; `pnpm vm <script>` runs a script in the VM (keep `wsl -d Ubuntu-24.04 -- sleep infinity` running, 1.1).
`kubectl` below means `wsl -d Ubuntu-24.04 -- kubectl` on Windows.

### 7.1 What this does and does not protect

| Protects from                                                                           | Does not protect from                                                                                                                                                 |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a crashed or restarted instance, a node-local pod problem: the replica takes over (7.6) | losing the VM or drive C: both instances (`local-path` volumes), SeaweedFS and its `pg-backups` bucket are on the same disk                                           |
| a bad migration or deleted rows: restore to a point in time before it (7.5)             | losing the field-encryption keys: dumps hold ciphertext (section 5.2); keep the keys apart from every backup                                                          |
| a damaged database volume: restore from the base backup plus WAL                        | data written in the last minutes before a total loss: replication is asynchronous and WAL is archived at least every 5 minutes (RPO up to 5 minutes, usually seconds) |

Copy the archive off the machine on a schedule you trust: `pnpm backup -- --source k3s` mirrors every bucket of SeaweedFS
(including `pg-backups`) and dumps the databases of the local-vm namespace only (it refuses prod). A copy of the bucket
outside the VM is still an owner decision; none is configured.

### 7.2 Install the operator (once)

Prerequisites: `pnpm k8s:mem` shows 1.5 GB or more available (the new pods ask for about 1.2 GB in all); cert-manager runs;
prod namespaces and Secrets exist (`pnpm vm vm-k8s-env-secrets.sh prod`); the monitoring stack (Y12) is optional and, when
installed later, `vm-k8s-cnpg.sh --ours-only` adds the PodMonitors and alerts afterwards.

```powershell
pnpm vm vm-cnpg-check.sh      # offline first: renders both pinned charts, kubeconform with CRD schemas, promtool, Kyverno CLI
pnpm vm vm-k8s-cnpg.sh        # helm (pinned, SHA-256), operator 1.30.2, Barman Cloud plugin 0.16.0, Secrets, monitoring if its CRDs exist
wsl -d Ubuntu-24.04 -- kubectl -n cnpg-system get pods     # cnpg-cloudnative-pg and plugin-barman-cloud Ready
```

The script is idempotent and prints no secret. It makes `pg-role-<service>` (the role passwords: the same value as
`SERVICE_DB_PASSWORD` in `taxfiller-prod/data-credentials`, so the services need no change) and `pg-backup-s3` (the SeaweedFS
key of `taxfiller-prod-data/data-credentials`; SeaweedFS has one identity with all rights today, a key limited to `pg-backups`
would be better: open item).

### 7.3 Create the cluster (sync)

Only with the owner's go-ahead (2.1): `pnpm git:sync`, then Argo CD syncs `taxfiller-prod-data` (waves: bucket Job and ObjectStore 1,
Cluster 2, Databases and ScheduledBackup 3). The apps are untouched: the committed overlay still points them at `postgres-0`.

```powershell
wsl -d Ubuntu-24.04 -- kubectl -n taxfiller-prod-data get cluster,pods,database,objectstore,scheduledbackup
pnpm vm vm-cnpg-ops.sh status          # instances, replication, WAL archiver, backups
pnpm vm vm-cnpg-migrate.sh acl         # closes CONNECT to PUBLIC on every database; prints a check at the end
pnpm vm vm-cnpg-ops.sh backup          # the first base backup (the ScheduledBackup also takes one at once): waits for "completed"
```

Expected: cluster `Cluster in healthy state`, 2 instances ready, 13 `Database` objects `applied: true`, `pg_stat_archiver` shows
archived WAL and `failed_count` 0, a Backup `completed`. Things that must be looked at on this first run, because only a real cluster
can show them (**unverified** until then):

- Kyverno (Enforce in this namespace) and Pod Security `restricted` admit the pods the operator and plugin create: the sidecar
  container `plugin-barman-cloud` injected into each instance pod needs `readOnlyRootFilesystem`, no escalation, dropped capabilities.
  `kubectl -n taxfiller-prod-data get events` shows a denial; the offline test `tests/cnpg` models the pod, a real pod may differ.
- SeaweedFS accepts the S3 calls of barman-cloud (path style, multipart, checksums): the first backup and `pg_stat_archiver` show it.
  The ObjectStore sets `AWS_REQUEST_CHECKSUM_CALCULATION=when_required` for that reason.
- The metric names in `deploy/platform/cnpg/monitoring/rules.yaml` exist: `kubectl -n taxfiller-prod-data port-forward pod/pg-1 9187`
  then `curl localhost:9187/metrics | grep -E "cnpg_collector_up|cnpg_pg_replication_lag|cnpg_pg_stat_archiver|last_available_backup"`.
- The prod data quota (3 Gi memory requested) holds the cluster, ClamAV and a restore test together:
  `kubectl -n taxfiller-prod-data describe resourcequota quota`.

### 7.4 Backups, WAL archive and retention

- Schedule: `ScheduledBackup pg-nightly`, 02:00 UTC, target the replica. List: `kubectl -n taxfiller-prod-data get backup`.
- On demand: `pnpm vm vm-cnpg-ops.sh backup` (before a risky migration or the data move).
- Retention: `retentionPolicy: 30d` in the ObjectStore (a recovery window: the newest backup older than 30 days and all WAL since it
  are kept); the sidecar prunes every 30 minutes after a backup completes. Change it in `deploy/k8s/base/data-cnpg/objectstore.yaml`.
- Failure signals: alerts `TaxfillerPgWalArchiveFailing` (critical) and `TaxfillerPgBackupStale` (after the monitoring install), a `Backup`
  in phase `failed` (`kubectl describe backup <name>`), `pnpm vm vm-cnpg-ops.sh status` (failed_count growing). A failing archive makes
  WAL pile up on the instance volume (5 Gi): fix it the same day (SeaweedFS pod, Secret `pg-backup-s3`, sidecar logs:
  `kubectl -n taxfiller-prod-data logs pg-1 -c plugin-barman-cloud`).

### 7.5 First restore test (restore to a new cluster, point in time)

Never restore over the running cluster. A throwaway cluster `pg-restore-test` (1 instance, no WAL archiving, so it cannot write into
the archive of `pg`) is built from the backups:

```powershell
pnpm vm vm-cnpg-ops.sh restore-test                                # latest: base backup plus all archived WAL; compares row counts with the live cluster
pnpm vm vm-cnpg-ops.sh restore-clean                               # delete it (and its volume) when done
pnpm vm vm-cnpg-ops.sh restore-test --time '2026-12-18 14:30:00+00'  # point in time: a moment after a backup finished and before the last archived WAL
wsl -d Ubuntu-24.04 -- kubectl -n taxfiller-prod-data exec -it pg-restore-test-1 -c postgres -- psql -d identity
pnpm vm vm-cnpg-ops.sh restore-clean
```

A scripted rehearsal that needs no cluster (base backup, WAL archive, restore to the end and to a timestamp, assertions, cleanup) is
`pnpm restore:rehearse` ([backup-restore.md](backup-restore.md), Y10); it ran on a throw-away container because the operator is not installed.

The time must lie between the end of the oldest kept base backup and the newest archived WAL, else the recovery job fails
(`kubectl -n taxfiller-prod-data logs job/pg-restore-test-1-full-recovery`). Do this once after the first backup and write the
duration down (the script prints when it is ready); repeat after every change to the backup setup and at least once a quarter.
A real recovery of prod: stop the services (7.7 step 1), restore into a cluster with the final name by creating `Cluster pg` with
`bootstrap.recovery` and `externalClusters` as in `deploy/platform/cnpg/restore-test.yaml` (after moving the damaged one aside), and
add `plugins` again so the new timeline archives. Decide that with the owner: it is not scripted.

### 7.6 Failover check

```powershell
pnpm vm vm-cnpg-ops.sh switchover   # planned: the replica is promoted, the old primary follows; marker rows before and after
pnpm vm vm-cnpg-ops.sh failover     # unplanned: the primary pod is killed at once; prints the seconds to a new primary
```

Both write a marker table `cnpg_probe` in database `postgres` of the cluster (not in a service database); the commands print how
to drop it. Run them outside business hours: connections to `pg-rw` drop for the length of the switch (about 10 to 30 s; the services
reconnect on their own, their pools retry: **unverified** until measured). After the cutover repeat `failover` and watch
`kubectl -n taxfiller-prod get pods` and `pnpm k8s:smoke`. Because the instances share one node, this proves the process
recovery, not node loss.

### 7.7 Move prod data from the old PostgreSQL to the cluster

The old server is `postgres-0` (PostgreSQL 16.16, about 8 MB per database today). The data moves with one dump stream per database
(`pg_dump -Fc | pg_restore --single-transaction`), not with `bootstrap.initdb.import`: the cluster in git stays the plain
final shape, the databases are the declarative `Database` objects, and the copy can be repeated and compared. Roles are not copied:
they exist already with the same password (7.2).

1. **Rehearsal while prod runs** (reads only the old server, replaces the content of the new databases; allowed until the cutover):

   ```powershell
   pnpm vm vm-cnpg-migrate.sh status
   pnpm vm vm-cnpg-migrate.sh copy --live     # note the time it takes
   pnpm vm vm-cnpg-migrate.sh verify          # exact row counts per table, old against new: every line "ok"
   ```

   Databases that the old server lacks (today `admin`, `practice`, `work`, `conversation`, `compliance`, `billing`, `insights` and
   `engine` are missing there, because the init script ran only on the first start and those services are not in prod yet) stay empty
   on the new cluster; their service creates the schema on first start. The script prints that list.

2. **Maintenance window.** Announce it, then stop the services (not the data stores). `pnpm k8s:park prod` is not suitable: it
   would stop the databases too. Scale only the app namespace:
   `kubectl -n taxfiller-prod scale deployment --all --replicas=0` (Argo CD ignores replicas; the HPAs rest at 0 replicas). Take a last
   safety copy of the old server: `pnpm backup -- --source k3s` covers local-vm only, so use
   `wsl -d Ubuntu-24.04 -- kubectl -n taxfiller-prod-data exec postgres-0 -c postgres -- sh -c 'pg_dumpall -U "$POSTGRES_USER" --globals-only' > <file outside the repository>`
   and one `pg_dump -Fc` per database the same way if you want a file at rest (the copy script keeps none); delete them afterwards.
3. `pnpm vm vm-cnpg-migrate.sh copy` (refuses while a service has ready pods), then `pnpm vm vm-cnpg-migrate.sh verify`
   and `pnpm vm vm-cnpg-migrate.sh acl --check`. Any "DIFFERENT" stops the window: scale the services back up (still on the old server).
4. `pnpm vm vm-cnpg-ops.sh backup` so the migrated state is in the archive from the start.

### 7.8 Cutover

1. In `scripts/k8s-gen-overlays.mjs` set `ENVS.prod.cnpg.cutover` to `true`; `pnpm k8s:gen`; `pnpm k8s:render -- prod`;
   `node --test scripts/cnpg.test.mjs scripts/k8s-gen-overlays.test.mjs`; commit locally (message in the usual style, no trailer).
2. With the owner's go-ahead `pnpm git:sync`; Argo CD rewrites the ConfigMaps of the services and the document-service Deployments
   (`taxfiller-prod-apps`). The services are still at 0: scale them up in wave order, then check:
   `kubectl -n taxfiller-prod scale deployment identity-service tax-engine --replicas=2`, then the rest (`filing-service`,
   `submission-service`, `document-service`, `notification-service`, `bff`, `client`, `kong`, ...; the HPA takes over at 2).
3. `pnpm k8s:smoke`, `pnpm vm vm-k8s-apps-check.sh`, sign in and open a return. Watch `kubectl -n taxfiller-prod logs deploy/identity-service`
   for connection errors, and `pnpm vm vm-cnpg-ops.sh status` for the replica.
4. Keep the old `postgres-0` running and untouched for the rollback period (say 7 days), then 7.10.

### 7.9 Rollback

Before services have written to the cluster (steps 7.7 to 7.8.2): set `cutover` back to `false`, `pnpm k8s:gen`, commit, sync, scale
up: the services return to `postgres-0`, which still holds all data. After the cutover and writes (days later): the new
cluster has newer data than the old server, so a switch back loses it. Do not switch back; instead restore the cluster to a moment
before the problem (7.5, point in time) after agreeing with the owner. `vm-cnpg-migrate.sh copy` refuses to run once the services
use `pg-rw`, so the old data cannot overwrite the new by mistake.

### 7.10 Retire the old server

After the rollback period and one verified restore test: set `ENVS.prod.cnpg.retireOldPostgres` to `true`, `pnpm k8s:gen`,
`pnpm k8s:render -- prod`, commit and sync. The overlay stops rendering the StatefulSet `postgres`, its Service and init ConfigMap;
Argo CD does not prune data Applications, so delete them by hand
(`kubectl -n taxfiller-prod-data delete statefulset postgres service postgres configmap postgres-init`). The volume
`data-postgres-0` stays until you delete it (`kubectl -n taxfiller-prod-data delete pvc data-postgres-0`: the data is gone then).
Scripts that name `postgres-0` (`scripts/backup.mjs` with `--source k3s`, which already refuses prod) have nothing to act on in
prod afterwards; `TaxfillerStatefulSetDown` has one StatefulSet less to watch.

### 7.11 Day to day

- Status: `pnpm vm vm-cnpg-ops.sh status`. Logs: `kubectl -n taxfiller-prod-data logs pg-1 -c postgres` (instance manager and PostgreSQL),
  `-c plugin-barman-cloud` (archive and backups), operator: `kubectl -n cnpg-system logs deploy/cnpg-cloudnative-pg`.
- A service cannot connect: `kubectl -n taxfiller-prod-data get cluster pg`, `get endpoints pg-rw` (empty means no primary), the
  Secret `pg-role-<service>` exists, NetworkPolicy `allow-from-taxfiller` admits 5432 from the app namespace, the `max_connections`
  budget (200; each service pool is 10 per replica, a role is limited to 60 connections): `select usename, count(*) from pg_stat_activity group by 1`.
- A new service database: add the service to the list in `infra/postgres/init/01-service-databases.sh`, `deploy/k8s/base/data/postgres.yaml`,
  `scripts/lib/cnpg-lib.sh`, `scripts/vm-k8s-cnpg.sh`, add its role and a `Database` to `deploy/k8s/base/data-cnpg/`, its DB URL patch to
  `scripts/k8s-gen-overlays.mjs`; run `pnpm vm vm-k8s-cnpg.sh --secrets-only` before the sync; `node --test scripts/cnpg.test.mjs` fails when a list is missed.
- Minor PostgreSQL update: change `imageName` in `cluster.yaml` (and the same tag in `tests/cnpg/resources.yaml`), commit, sync: the operator
  updates the replica first and then switches over (unsupervised). A major version needs a restore or an import into a new cluster, not an edit.
- Operator update: new chart version and SHA-256 in `scripts/vm-k8s-cnpg.sh` and `scripts/vm-cnpg-check.sh` (the test compares them), check the plugin
  is compatible (it needs the operator version it names), `pnpm vm vm-cnpg-check.sh`, then run the install script.
- Password rotation of a service role: the role password is `SERVICE_DB_PASSWORD`; the procedure for changing it end to end is still
  not documented (5.1). With the cluster, update `taxfiller-prod/data-credentials`, run `vm-k8s-cnpg.sh --secrets-only` (the operator applies
  the new password, label `cnpg.io/reload`), then restart the services.
- `local-path` volumes cannot be grown in place: a bigger database needs a restore into a cluster with a larger `storage.size` (7.5).
  Plan it before `TaxfillerPvcFillingUp` fires.

## 8. CI runner for Gitea Actions (Y05)

Runs the `.github/workflows` of the repository on the local Gitea. **Owner-run and not installed.** Design, security
reasoning and the workflow gaps: [deploy/ci-runner/README.md](../../deploy/ci-runner/README.md). The runner is a
systemd service of the user `ci-runner` in the VM with its own rootless Docker; it is not in the cluster, has no
kubeconfig and cannot reach the VM's own Docker engine. CI never deploys or pushes; nothing runs until commits are in
Gitea (`pnpm git:sync` is off, so that is your decision).

### 8.1 Install

1. The VM and Gitea are up (`pnpm vm vm-check.sh`, `https://git.taxfiller.localhost` answers). Free memory first for a heavy
   run: `pnpm k8s:park staging` (and `dev`), then `pnpm k8s:mem`. The runner's Docker is capped at 5 GB
   (`CI_MEMORY_MAX=6G pnpm vm vm-ci-runner.sh install` to change it).
2. `pnpm vm vm-ci-runner.sh install`. Idempotent. It: installs rootless Docker prerequisites, creates `ci-runner`, installs
   the rootless daemon (memory cap), downloads `act_runner` (version and checksum in `deploy/ci-runner/versions.env`),
   trusts the local CA, re-applies `deploy/platform/gitea` with Actions on (Gitea restarts once, a minute of
   downtime), writes the configuration and unit, builds the job image (10 to 20 minutes the first time), fetches a
   registration token from Gitea (never printed) and registers the runner for `taxfiller/tax-filler`, then starts
   `act-runner.service`.
3. The first install prints `NOTE: pin it: ACT_RUNNER_SHA256=...`. Paste the value into `deploy/ci-runner/versions.env`
   and commit (`CI_RUNNER_REQUIRE_PIN=1` makes an unpinned install fail).
4. `pnpm vm vm-ci-runner.sh status`: service `active`, rootless Docker answers, image present, `registered: yes`,
   `actions on: true`, hosts entry equal to the ingress address. In Gitea: repository, Settings, Actions, Runners shows the
   runner `taxfiller-vm-<host>` as idle.

### 8.2 Operate

- Logs: `wsl -d Ubuntu-24.04 -- journalctl -u act-runner -n 100` (runner), job logs in the Gitea run page.
- After the VM restarts the service starts by itself; the hosts entry is re-applied by the unit. If `git.taxfiller.localhost`
  stops resolving in jobs after the ingress Service was recreated: `pnpm vm vm-ci-runner.sh hosts`.
- Disk: images and build cache of the runner's Docker grow; `pnpm vm vm-ci-runner.sh prune` drops what is older than 7 days.
  The caches (Gradle, pnpm, uv) are the Docker volume `taxfiller-ci-cache`; to reset: `sudo -u ci-runner env
XDG_RUNTIME_DIR=/run/user/$(id -u ci-runner) DOCKER_HOST=unix:///run/user/$(id -u ci-runner)/docker.sock docker volume rm taxfiller-ci-cache`.
- Upgrade act_runner or a toolchain: change `deploy/ci-runner/versions.env` (new `IMAGE_TAG` for the image), then `install`
  (binary) or `build-image` followed by `install` (new image; the labels point at the tag).

### 8.3 First run (what to check; these are the unverified parts)

1. Push to Gitea yourself (your decision, not this runbook's), or in Gitea open Actions, `ci`, Run workflow (needs the
   workflow file on the default branch of Gitea).
2. `changes` job: the `Set up job` log shows image `taxfiller-ci-runner:1`; step `affected` prints the JSON and the outputs
   are set. If the `kotlin` or `typescript` jobs do not appear although `changes` printed lists, the Gitea version
   does not expand matrices from `needs` outputs: upgrade Gitea (`deployment.yaml` image) and note it in the Assumptions.
3. A `kotlin` job with `needs` (postgres, nats): `docker compose up -d --wait` works and the tests reach `localhost`;
   if not, the host network assumption of `config.yaml.tpl` does not hold on this setup.
4. A `scan-images` job: Trivy finds the image through `DOCKER_SOCK`; a `scan-secrets` or `scan-deps` job: `docker run -v
"$PWD:/src"` sees the checkout (`bind_workdir`).
5. Expected, not a defect: on a failing job the `upload-artifact@v4` step fails (README, "Workflow compatibility").

### 8.4 Rotate the registration

When the runner's credential may have leaked, or the token of a removed runner must be replaced:
`pnpm vm vm-ci-runner.sh rotate`. It stops the service, deletes the old runner entry from Gitea (Gitea 1.24 or later; otherwise delete it
in Settings, Actions, Runners), deletes `~ci-runner/act/.runner`, fetches a new registration token, registers and starts.
Changing the Gitea admin password does not affect the runner (it holds only its own credential).

### 8.5 Remove

`pnpm vm vm-ci-runner.sh remove` stops and deletes the service, binary, configuration, hosts entry and Gitea runner
entry; the user, its images and the cache volume stay for a quick reinstall. `remove --purge` also deletes the user
`ci-runner` with everything it owns. Gitea Actions stay on in `deploy/platform/gitea/deployment.yaml` (no runner, no jobs);
set `GITEA__actions__ENABLED` back to `'false'` and apply with `scripts/vm-k8s-gitea.sh` to switch them off.

## 9. Season mode (R11)

The annual return (Art. 50 ЗДДФЛ) for tax year Y is filed from 10 January to 30 April of Y+1 (dates that fall on a
non-working day move to the next working day; the engine computes them, [bg-deadlines-and-penalties](../../skills/tax-law/bg/deadlines-and-penalties/SKILL.md)).
The load is not even: almost all annual-return revenue comes January to April, with two peaks, the last days of March
(5% discount only for filing and paying by 31 March) and the last days of April (deadline) ([business impact, "Seasonality"](../../skills/design/business-impact/SKILL.md)).
In 2026 over 520 000 people had filed two weeks before the deadline: expect the last two weeks of April to be the busiest
of the year. Sole traders and farmers have their own window, 1 March to 30 June.

Season mode is a set of settings and habits, not a switch: **no command turns it on**. Each step below says what to change
and how. Where a step has no command in the repository it says **to be scripted** and gives the manual way. Everything
in this section is **unverified** as a rehearsal: it was written from the repository, not from a run at peak.

Today the "production" cluster is the local k3s in one VM (15 GB, one node, section 1.2). One node cannot add capacity by
adding replicas; replicas help only against pod failure and uneven CPU. If the product is to carry a real peak, the
owner must first decide where it runs. That decision is open and is not covered here.

### 9.1 Before the season

| When                 | What                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Mid-December         | Feature freeze (business impact). After it only fixes, rule-pack data and capacity changes ship.                       |
| Before 10 January    | Rule packs for the year ready and released (9.1.1), load test run (9.1.5), on-call rota set (9.1.7).                   |
| January to February  | Capacity changes (9.1.2 to 9.1.4) in place, alerts installed and tested (9.1.6), backup and restore rehearsed (9.1.8). |
| 1 March              | The app starts showing the discount and the days left: first rise in load. Re-check dashboards daily from here.        |
| Week before 31 March | Second load test on the exact deployed version; no releases in the last 3 working days before 31 March (9.2.4).        |
| Week before 30 April | Same again for the deadline. This is the larger peak.                                                                  |

Dates are the plan, not a law: move them with the NRA calendar (the pre-filled return came on 10 March in 2026).

**9.1.1 Rule packs.** The pack for the year is published in January when the NRA publishes the form. Before it goes live:

```powershell
pnpm rulepacks:check          # released versions frozen, current version not yet released
pnpm rulepacks:golden         # golden cases (a changed case needs an entry in CHANGELOG.md)
pnpm rulepacks:release        # snapshot the version once accountants have signed off the golden cases
```

Check by hand that `GET /v1/BG/<year>/deadlines` returns the dates above, that items marked `[verify]` in the tax-law
skills for the year are settled against primary sources, and that the prod image of tax-engine contains the released pack
(`packVersion` and `packChecksum` in a response, against `history/manifest.json`). A pack fix during the season is a new
version, never an edit (section 3.3). Serving two versions of one year side by side is not built (section 3.3).

**9.1.2 Replicas and autoscaling.** What exists: `prod` runs 2 replicas of every Deployment (`ENVS.prod.replicas` in
`scripts/k8s-gen-overlays.mjs`), a PodDisruptionBudget and a HorizontalPodAutoscaler per service in `deploy/k8s/overlays/prod/apps`,
generated by `hpaYaml()`: minimum 2, **maximum 3**, scaling on CPU at 70%. The namespace quota of prod is 4 CPU requests,
8 GiB memory requests, 22 GiB memory limits, 50 pods (`ENVS.prod.quota`). A higher HPA maximum is useless when the quota or the
node cannot hold the pods. To change anything:

1. Edit `scripts/k8s-gen-overlays.mjs` (replica count, `maxReplicas`, quota), never the generated files (CLAUDE.md).
2. `pnpm k8s:gen`, then `pnpm k8s:render` (renders and validates the overlays offline).
3. Run `pnpm k8s:mem` first and add up the new requests against what the VM has free. `pnpm k8s:unpark` of other environments
   at the same time can push the node into `TaxfillerNodePressure`; keep `dev` and `staging` parked during the season
   (`pnpm k8s:park dev`, `pnpm k8s:park staging`).
4. Commit; prod follows through Argo CD only once sync to Gitea is on (section 2.1; today it is off, so by hand).

Which services need the headroom is a result of the load test (9.1.5), not a guess. Per-service HPA values are the same for all
services today; a different maximum per service is **to be scripted** (the generator has one value).

**9.1.3 Database.** Prod uses the CloudNativePG cluster `pg` (section 7) only after the cutover (7.8); check
`kubectl -n taxfiller-prod-data get cluster pg` and that `cutover` is on. Season settings in `deploy/k8s/base/data-cnpg/cluster.yaml`:
2 instances, 1 CPU and 768 Mi memory limit each, `max_connections` 320, `shared_buffers` 128MB. Each copy of a service opens
at most 5 connections and keeps 1 when idle (libs/web `DatabasePoolEnvironment`); a role is limited to 30. Before raising
replicas change the number and run `node --test scripts/db-connections.test.mjs`: it adds up every pool at the autoscaler's
maximum, one more copy during a rollout and 10 for the operator and backups (7.11 has the check query). If the sum does not fit,
raise `max_connections` and the memory limit together (the file, then sync) or lower the pool; a pooler (PgBouncer) is not
installed. Volumes are `local-path` and cannot grow in place (7.11): size the database for the season before it starts, with
`TaxfillerPvcFillingUp` as a late warning only. Take a base backup and run the restore test of 7.5 before 1 March.

**9.1.4 NATS and document scanning.**

- NATS: one pod with JetStream on (`-js`), memory limit 128 Mi, volume 1 Gi (`deploy/k8s/base/data/nats.yaml`). No stream limits
  (maximum bytes, age) are set in the manifest. Whether streams have limits is set by the services that create them:
  **unverified**. Before the season check the free space of the volume and the stream sizes (the monitoring port `8222`, for
  example `kubectl -n taxfiller-data port-forward statefulset/nats 8222`, then `/jsz?streams=true`). A change of volume size
  or memory limit is an edit of the manifest; a clustered NATS is not built.
- Scan workers: one Deployment per country (`document-worker-bg`), **one replica, no HPA** by design. The generator's
  comment says they are to be scaled by queue depth (`docscan_scan_pending`, KEDA); **KEDA is not installed**, so today you
  scale them by hand: `kubectl -n taxfiller-prod scale deployment/document-worker-bg --replicas=<n>`. Argo CD may set it back
  to 1 at the next sync (**unverified**); the lasting setting is the count in `scripts/k8s-gen-overlays.mjs`. A scan
  worker holds up to 8 GiB of address space and measured about 600 MiB per scan of a 30-page document (document-service
  README, "Hostile uploads"); a 30-page colour scan takes about 45 s on 2 CPUs. Count workers by that: the target is a scan queue drained within 60 s at peak
  ([testing skill](../../skills/design/testing/SKILL.md)). Limits to know: `SCAN_TIMEOUT_SECONDS` (600),
  `SCAN_MEMORY_LIMIT_MB` (8192), `SCAN_CHILD_MAX_SCANS` (50). Lowering the timeout at peak turns slow scans into
  `unreadable_file` rejections: do not.
- ClamAV (`clamav` in the data namespace) is a single pod. When it is down, uploads answer 503 (fail closed). It is the one
  piece that stops all document uploads, so it is on the on-call list (9.2.2).

**9.1.5 Load test.** Run the k6 peak test (Q08) against an environment that has the season settings, not against a laptop
profile: `pnpm load` (smoke, about 2 minutes) and `pnpm load:peak` (16 minutes, `perf/peak.js`; the thresholds are p95 under 400 ms
for the API without scan jobs and 1.5 s for sign-in). The peak profile is the assumed end-of-March load **scaled to one tenth** for a
developer machine, so a pass proves the shape, not the capacity: multiply by the real expectation before you rely on it. The
test's own README (`perf/README.md`, linked from the file header) is **not in the repository yet**; the arrival rates are in
`perf/lib/config.js`. Whether Q08 is finished is tracked in the design document's to-do tab. While the test runs watch `pnpm k8s:mem` and the dashboards
of 9.2.1; write down the first resource that runs out. Never run it against real accounts, it creates its own.

**9.1.6 Alerts.** Prometheus, Grafana and Loki are written and checked offline and **not installed** (sections 6.1, 6.2, 6.4); there is
no Alertmanager, so nothing pages anyone. Before the season the owner installs the stack (`pnpm vm vm-k8s-monitoring.sh`,
`pnpm vm vm-k8s-logging.sh`) and decides how an alert reaches a person (a notification channel is **to be built**; today an alert
is only read in Grafana). Retention is 3 days for metrics, so read the dashboards daily or lose the history. Several alerts
"wait for" metrics the services do not export yet (table in 6.2): silence is not health.

**9.1.7 On-call and communication.** There is no rota, pager or status page in the repository; all three are **to be set up by the owner**.
Write down before 1 March: who is on call by day (the busiest days are the last three of March and the last ten of April), the second
person, who may roll back (section 3) and who may restore (section 4), who answers support, and who tells accountants and
users when something is wrong. Rights to restore and to rotate keys (section 5) stay with the owner.

**9.1.8 Backup and keys.** Run a full backup and a rehearsal now (`pnpm backup`, `pnpm backup:rehearse`, [Backup and restore](backup-restore.md)),
and the restore test of 7.5 for the prod database. Do not rotate keys inside the season unless a key is exposed (section 5): a
rotation is a change with a restart, and a restart at peak costs more than the key's age. Plan the regular rotation for May.
Check certificate dates (`TaxfillerCertificateExpiringSoon` fires at 14 days; the local CA's own dates are in `deploy/README.md`).

**9.1.9 Freeze.** From the freeze: no schema contract steps (3.4), no operator, chart or PostgreSQL updates (7.11), no new platform
components. Flag changes stay possible, since flags are the way to turn a feature off at peak (admin panel). Each change that does ship
goes out outside business hours and is followed by `pnpm k8s:check` and `pnpm k8s:smoke`.

### 9.2 During the season

**9.2.1 What to watch.** Grafana (6.2): "Platform overview" first, then "Service · filing-service", "Service · document-service" and
the services in the path of a filing (identity, bff, tax-engine, submission). Look at the start and end of each working day and every
hour on the peak days. Without the stack: `pnpm k8s:check`, `pnpm k8s:mem`, `kubectl top`, Headlamp (1.3). Alerts that matter most:
`TaxfillerServiceDown`, `TaxfillerHigh5xxRate`, `TaxfillerHighLatencyP95`, `TaxfillerScanQueueBacklog`, `TaxfillerContainerNearMemoryLimit`,
`TaxfillerNodePressure`, `TaxfillerPvcFillingUp`, `TaxfillerClamdDown`, `TaxfillerBackupStale`, `TaxfillerPersonalDataInLogs`.
Business signals (sign-ups, filings completed, drop-off at the last step) are **not on a dashboard** (6.1): the owner reads them from
the admin panel or the database until that is built.

**9.2.2 Daily check** (about five minutes, before the day's first release window):

```powershell
pnpm k8s:check
pnpm k8s:smoke
pnpm k8s:mem
pnpm vm vm-cnpg-ops.sh status                 # prod database after the cutover
```

Then in Grafana: scan queue, 5xx, p95, volume free space, last successful backup.

**9.2.3 Incidents.**

- **Scan queue backlog** (`TaxfillerScanQueueBacklog`, more than 50 pending for 15 min): `kubectl -n taxfiller-prod logs deploy/document-worker-bg --tail=200`
  for repeated failures; `kubectl -n taxfiller-prod get pods -l app=clamav` (a down clamd shows as 503 on upload, not as a
  queue); NATS pod ready and its volume not full (9.1.4). If the worker is healthy and only slow, add workers by hand
  (9.1.4) while `pnpm k8s:mem` shows room. If it is not healthy, roll the image back (3.1). The user sees the document as still being
  read: if the backlog is long, say so in the communication (9.2.5); never skip the scan or the malware check to clear it.
- **Slow database**: `pnpm vm vm-cnpg-ops.sh status`; connections per role (query in 7.11); `kubectl -n taxfiller-prod-data top pod`
  against the 768 Mi and 1 CPU limits; the slow endpoint panel of the service. A stuck role at 60 connections points to a
  service leaking connections: restart that service (`kubectl -n taxfiller-prod rollout restart deployment/<name>`), then find the cause.
  Failover is automatic (7.6); a switchover during peak is not an option. Do not restore over a slow database (section 4).
- **A service down** (`TaxfillerServiceDown`): section 6.3 first checks, then `kubectl -n <ns> logs --previous`. A bad release: roll back
  (3.1 or 3.2) first and investigate afterwards. A Secret key missing: `pnpm vm vm-k8s-env-secrets.sh <env>`. If identity or
  the gateway is down nobody can sign in: this one is the first call to the on-call person.
- **Node pressure or full disk**: `pnpm k8s:park dev`, `pnpm k8s:park staging`, free space on drive C:. Never `pnpm k8s:down -- --data`.
- **Payment provider or the NRA portal down at the deadline**: a product decision, not an operations one (design considerations
  names a grace window for filing-guide access with payment pending; the guided filing never submits for the user). Pass it to the owner.
- **Personal data found in logs**: section 6.4, as at any other time.
- **Personal-data breach** (any incident that may expose, change or lose personal data): [breach-runbook.md](breach-runbook.md); the 72-hour clock starts when you become aware.

**9.2.4 Releases.** Only fixes, one at a time, never in the last three working days before 31 March or 30 April, never while an
incident is open. Before each: `pnpm lint` and the service's tests (CLAUDE.md), after it `pnpm k8s:check` and `pnpm k8s:smoke`. The
rollback of section 3 must be known to the person who ships. A rule pack change is a new version (3.3) and goes through the golden
cases and the accountant first.

**9.2.5 Communication.** There is no status page: **to be set up by the owner**. Until then: one named person tells accountants
(they hold many clients and ask first) and users; short plain messages with what is affected, what to do (nothing, wait, file
later) and when the next news comes; the legal deadline does not move because we are down, so say where the user can file without
us (the NRA portal). Send nothing that has personal data in it; keep a time line of each incident for the review (9.3).
How a message is sent (notification-service, e-mail) is also **unverified** for real delivery (6.3, "No mail in tests").

### 9.3 After the season

| When                       | What                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 to 7 May                 | Keep the season settings; the late filers, corrections and refunds still come. A correction of the return is allowed until 30 September.      |
| After the first quiet week | Scale down (9.3.1), unpark nothing you do not need. Keep the last peak numbers.                                                               |
| May                        | Review (9.3.2). Rotate keys that were left in the season (section 5). Plan the next year's capacity from the numbers.                         |
| 30 June                    | End of the window for sole traders; after it the load is at its lowest. Quarterly declarations (31 July, 31 October) are the off-season work. |
| September to November      | Prepare the next year: pack, template, load test, rota; feature freeze in mid-December again.                                                 |

**9.3.1 Scale down.** Revert the generator changes of 9.1.2 and 9.1.4 (`scripts/k8s-gen-overlays.mjs`, `pnpm k8s:gen`, `pnpm k8s:render`),
scale the scan workers back by hand if they were scaled by hand (`kubectl ... scale ... --replicas=1`), park what is not needed
(`pnpm k8s:park dev|staging`, the whole of `prod` only with the owner's word: it stops the product). The database
size cannot shrink in place; keep it or restore into a smaller cluster (7.5). Cost follows revenue: "scale-to-zero-ish off
season" is a design goal, but only the parking commands exist for it, not an automatic schedule (**to be scripted**).

**9.3.2 Review.** Within two weeks of the deadline: capacity actually used (CPU, memory, connections, queue length, volume growth) against
what was planned; each alert that fired, and each that should have fired and did not; each incident with its time line; what the load
test said against what happened; what the on-call load was; which steps of this section were wrong. Change this section and the
alert rules (`deploy/platform/monitoring/rules.yaml`) in the same commit as the findings.

### 9.4 Not built, in one place

- No one-step season on and off command (**to be scripted**: season values for replicas, HPA maximum and scan workers in the generator, one per mode).
- A different HPA maximum per service; autoscaling of scan workers by queue depth (KEDA is not installed).
- Alertmanager and any delivery of an alert to a person; the installed monitoring and logging stack (written, not installed).
- Business dashboards (filings, drop-off), and alerts on queue age rather than count.
- A rota, a pager, a status page and a prepared message set.
- `perf/README.md` and a capacity model from the peak test (Q08 may still be in progress); the peak profile is one tenth of the assumed load.
- A pooler for database connections; NATS stream limits and a clustered NATS (unverified or not built).
- A timed scale-down for the off-season.

## 10. Chaos drills (OP12)

Three drills kill one thing in one environment and measure the way back: a pod, the database primary, NATS. **They run in dev,
never in prod or staging** (owner decision 2026-12-20; refused with no override). The entry point is
`scripts/chaos-drill.sh <dev|local-vm> <up|pod|db|nats|status|down>`, which wraps the runner
`scripts/vm-chaos-drill.sh <pod|db|nats> <namespace>` (namespace `taxfiller-dev` or `taxfiller`; the data namespace is
`<namespace>-data`) with an ingress probe, restart counts, a readiness sampler, a database contents check and an outbox check.
First live run and findings: [chaos-drills-2026-12.md](chaos-drills-2026-12.md). They are separate from the
slow-database and scaled-to-zero faults of the Playwright suite (`vm-chaos-service.sh`, `vm-chaos-db.sh`, `packages/e2e/tests/chaos`),
which keep the processes alive and test what users see.

**Safe by default.** Both scripts refuse any environment or namespace that is not dev or local-vm, and refuse prod and staging
(also for `--dry-run`; the old `--yes-prod` is refused too). It prints what it will do before it does it. `--dry-run` only reads (names, replicas,
whether CloudNativePG and Prometheus exist, the JetStream state) and changes nothing. Run a drill outside business hours, with the
owner's word, and never while another session depends on the same environment: a drill is a short outage of the thing it kills.
On `taxfiller` (one replica of everything) the pod drill WILL interrupt requests; that is the expected finding there.

```powershell
pnpm vm vm-k8s-env-secrets.sh dev                     # once: namespaces and Secrets of dev
pnpm vm chaos-drill.sh dev up                         # dev from this checkout, one replica of the drill set, the rest at 0
pnpm vm chaos-drill.sh dev pod --dry-run              # look first: what would be deleted
pnpm vm chaos-drill.sh dev pod --deployment bff       # 1 replica in dev: requests WILL fail for a few seconds
pnpm vm chaos-drill.sh dev db                         # plain PostgreSQL or CloudNativePG, says which
pnpm vm chaos-drill.sh dev nats                       # also: a sign-up while NATS is down, then the identity outbox
pnpm vm chaos-drill.sh dev down                       # scale dev to zero, volumes kept
pnpm chaos:report                                     # result files as table rows for 10.3
```

`chaos-drill.sh dev up` keeps `CHAOS_APPS` (default `kong bff identity-service filing-service notification-service`) and
`CHAOS_DATA` (default `postgres redis nats mailpit`) at one replica and two workarounds of the 2026-12-20 run in its generated
`build/chaos-dev/kustomization.yaml`: the Kong look-ahead route (finding 1, OP16) and NATS without users while the `:dev` images
predate P06a (`CHAOS_NATS_AUTH=off`, finding 2, OP17).

Options: `--deployment <name>` (pod drill, default `bff`), `--timeout <s>` (default 300), `CHAOS_TARGET_S` (override the target),
`CHAOS_DRAIN_TIMEOUT` (NATS backlog wait, default 120 s), `CHAOS_ALERT_TIMEOUT` (wait for an alert to resolve, default 180 s).
Exit codes: 0 pass or dry run, 1 a check failed, 2 refused or bad usage, 4 target not found or not serving before the drill.
Result files: `packages/e2e/chaos-results/drills/<UTC time>-<drill>-<namespace>.txt` (git-ignored, `key=value`, no personal data).

### 10.1 What each drill does

| Drill  | Fault                                                                      | Measured                                                                                                                                                                                                                                                           | Fails when                                                                                                                                  |
| ------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `pod`  | deletes one pod of a Deployment                                            | seconds until the old pod is gone and all replicas are Ready; a probe asks the ingress (`/api/v1/me`, any answer below 500 counts) every 0.5 s meanwhile                                                                                                           | recovery over target, or any failed request with 2 or more replicas (with 1 replica the failures are recorded, not judged)                  |
| `db`   | deletes the primary pod                                                    | detects CloudNativePG (a `Cluster` in `<ns>-data`: the current primary is deleted, a replica should be promoted) or the plain `postgres` StatefulSet (`postgres-0` restarts) and prints which; seconds until a new or restarted Ready primary answers `pg_isready` | recovery over target                                                                                                                        |
| `nats` | deletes `nats-0` (the JetStream store is on the volume of the StatefulSet) | JetStream streams, consumers and backlog before (monitoring port 8222 through the API server); seconds until Ready; every stream and consumer must be back; backlog must drain (up to 120 s)                                                                       | recovery over target, or a stream or consumer missing; a backlog that does not drain is a WARNING (its worker may be parked), not a failure |

### 10.2 Alerts and targets

When Prometheus exists (namespace `monitoring`, service `monitoring-prometheus`, section 6.2) the runner samples the alerts API
about every 5 s while it waits (a `pending` alert counts as seen) and after recovery waits until the expected alert is gone. There is
no Alertmanager. Without Prometheus it prints and records "monitoring not installed, alert check skipped".

| Drill  | Expected alert                                         | What to expect                                                                                                                                                                                                                                           | Recovery target |
| ------ | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `pod`  | `TaxfillerServiceDown` (namespace of the Deployment)   | only when the Deployment has no available pod (1 replica): `pending` for the length of the outage, it does not fire (needs 5 min). With 2 replicas none is expected, "none" is the right result                                                          | 90 s            |
| `db`   | `TaxfillerStatefulSetDown` (the `<ns>-data` namespace) | for plain PostgreSQL: `pending` during the restart, it does not fire under 2 min. With CloudNativePG a failover leaves the rw service answering from the new primary, none expected. Alerts on the chart's own rules (`KubePodNotReady`) are not checked | 120 s           |
| `nats` | `TaxfillerStatefulSetDown` (the `<ns>-data` namespace) | `pending` during the restart, not firing. `TaxfillerPodRestartingOften` needs 3 restarts in 30 min: not expected from one drill                                                                                                                          | 90 s            |

A drill that is expected to stay under the rule's `for:` window can only show `pending`, and only when a scrape (30 s by default)
fell inside the outage; "seen: none" with a pass is therefore normal. To prove an alert fires, hold the fault longer by hand
(for example `pnpm vm vm-chaos-service.sh down <deployment>` for 6 minutes), not with this runner. Resolved means no alert of that
name is pending or firing for the namespace.

Method, alerting inventory and results of the runs: [chaos-drills.md](chaos-drills.md). `pnpm chaos:drill --env <env> --drill <pod|db|nats|all>` wraps the runner with a health baseline.

### 10.3 Results (fill in; `pnpm chaos:report` prints rows in this format)

First live run on 2026-12-20 in dev (plain PostgreSQL StatefulSet, no CloudNativePG, Prometheus not installed); details in
[chaos-drills-2026-12.md](chaos-drills-2026-12.md). Recovery times and verdicts are from the result files; the probe counts,
pool reconnects, database contents and the sign-up's 500 were printed by the wrapper only and are not verified (see that page).
No alert was checked: OP12's alert part is open until monitoring is installed (OP20).

| Date (UTC) | Drill                | Namespace     | Recovery | Target | Alert                | Result                                                                                     |
| ---------- | -------------------- | ------------- | -------- | ------ | -------------------- | ------------------------------------------------------------------------------------------ |
| 2026-12-20 | pod (bff)            | taxfiller-dev | 7.5 s    | 90 s   | none (not installed) | PASS; 1 replica: 2 of 61 probe requests failed (502, timeout) over about 3 s               |
| 2026-12-20 | pod (filing-service) | taxfiller-dev | 12.2 s   | 90 s   | none (not installed) | PASS; no probe failure, no restart elsewhere                                               |
| 2026-12-20 | db                   | taxfiller-dev | 17.5 s   | 120 s  | none (not installed) | PASS; no restart, pools reconnected, all databases intact                                  |
| 2026-12-20 | nats                 | taxfiller-dev | 5.1 s    | 90 s   | none (not installed) | PASS; streams and consumers back, outbox event published; sign-up answered 500 (finding 4) |

**Evidence.** Each live drill also writes `<stamp>-<drill>-<namespace>.evidence.log` beside its result file in
`packages/e2e/chaos-results/drills/` (git-ignored; same time stamp, which the wrapper and `pnpm chaos:drill` pass to the runner
with `--stamp`): probe samples with counts by status code and the failure window, readiness samples, restarts before and after,
the database and outbox checks, stream and Mailpit counts, `/actuator/health`, counts of known log lines, memory. Counts, names
and status codes only; the NATS drill's fixed account (`chaos-drill-<env>@example.test`, reused each run) and its password are
never written. `chaos-drill.sh dev up` writes `<stamp>-up-<namespace>.evidence.log`. `pnpm chaos:report` reads only the `.txt`
result files. Contents in detail: [chaos-drills.md](chaos-drills.md#where-the-evidence-lands).

**Next live run**, so the items marked not verified in [chaos-drills-2026-12.md](chaos-drills-2026-12.md) get evidence: `dev up`,
the `bff` pod drill twice, the `filing-service` pod drill, `db`, `nats` at least twice, `pnpm chaos:report`, `dev down`; then list
the new result and evidence files on a new results page. Alerts stay unchecked until Prometheus and Alertmanager are installed
(Y09 to Y13, OP04; then OP20). The checklist: [chaos-drills.md](chaos-drills.md#next-live-run-checklist).

After a drill: `pnpm k8s:smoke` (or `pnpm e2e` against the environment) must pass, and `kubectl -n <ns> get pods` must show no pod in
`CrashLoopBackOff`. Unverified until run: that the services reconnect to a restarted database and to NATS without a restart of their
own, and how long the ingress keeps sending requests to a terminating pod (the pod drill measures exactly that).

## 11. Canary releases (OP05)

[deploy/platform/argo-rollouts/README.md](../../deploy/platform/argo-rollouts/README.md) has the design. **Written and validated
offline; not installed, and off for every environment** (no committed overlay lists a service in `canary`; prod is unchanged).
A canary replaces the all-at-once rolling update of one service by steps (25 %, 50 %, 100 %) with a health analysis between them; a
failed analysis aborts the release and the service goes back to the stable version without anyone acting. One service is
prepared: the BFF in prod (2 to 3 replicas), because it is stateless and the first service whose bad release a person would notice.

### 11.1 Install the controller (owner, once)

```powershell
pnpm k8s:mem                              # the controller asks for 64 Mi (limit 192 Mi)
pnpm vm vm-rollouts-check.sh              # offline: helm template, kubeconform, canary render, Kyverno CLI
pnpm vm vm-k8s-rollouts.sh --plugin       # chart 2.44.1 (SHA-256 checked), CRDs, kubectl plugin v1.11.0 (SHA-256 checked)
```

The CRDs must exist before a commit that enables a canary reaches Argo CD, or the sync of `taxfiller-prod-apps` fails on the
unknown kind `Rollout`. The controller is a platform piece (not managed by Argo CD), like Kyverno and Gitea. The plugin runs in
the VM: `wsl -d Ubuntu-24.04 -- kubectl argo rollouts ...`.

### 11.2 Enable it for a service

1. In `scripts/k8s-gen-overlays.mjs` set `canary: ['bff']` in `ENVS.prod` (and `canaryPrometheus: true` only after 11.7). Only services with
   a profile in `scripts/lib/k8s-canary.mjs` are accepted; anything else, a duplicate, or an environment without `ha` and 2
   replicas is refused by `pnpm k8s:gen`.
2. `pnpm k8s:gen`, `pnpm k8s:render`; the diff is `apps/canary.yaml`, its line in `apps/kustomization.yaml` and the `scaleTargetRef` of
   that service in `apps/hpa.yaml`. Look at it before committing. Preview without touching the repository:
   `node scripts/k8s-gen-overlays.mjs --canary-preview <folder outside the repo>`.
3. Commit; sync with the owner's go-ahead (2.3). **First sync = adoption**, not a canary: the Rollout creates its own ReplicaSet from
   the Deployment's template and brings it to full size, then (`scaleDown: onsuccess`) the Deployment goes to 0. For a short time
   both run, so twice the pods of that service exist (a BFF pod asks 128 Mi; check the namespace quota with `pnpm k8s:mem` first).
   Do it outside business hours and watch it (11.3).
4. From then on a release is unchanged for the person releasing: change the image digest in `deploy/k8s/releases/prod.json`
   (3.1 and `deploy/k8s/releases/README.md`), commit, sync. The changed pod template of the Deployment starts the canary.

### 11.3 Watch a rollout

```powershell
wsl -d Ubuntu-24.04 -- kubectl argo rollouts get rollout bff -n taxfiller-prod --watch    # steps, weights, ReplicaSets, AnalysisRuns
wsl -d Ubuntu-24.04 -- kubectl argo rollouts list rollouts -n taxfiller-prod
wsl -d Ubuntu-24.04 -- kubectl -n taxfiller-prod get analysisrun            # one per analysis step; Successful, Failed, Error
wsl -d Ubuntu-24.04 -- kubectl -n argocd get application taxfiller-prod-apps
```

A normal release takes about 7 minutes: 25 % for 2 minutes, an analysis of about 2 minutes (8 probes 15 s apart), 50 % for 2
minutes, a second analysis, then 100 %. In Argo CD the Application shows `Progressing` or `Suspended` while the Rollout is paused
or analysing and `Healthy` at the end; the sync operation can stay `Running` that long (the later sync waves wait for the Rollout).
Weights are replica-based: the BFF is called by Kong through the Service `bff`, which selects stable and canary pods alike, so with
2 or 3 replicas "25 %" is one pod (about a third to a half of the requests). The analysis probes `bff-canary`, which sees canary
pods only.

### 11.4 Automatic rollback

An analysis step fails when a probe of `/api/v1/health` does not answer `status: UP` twice, or a probe gets a non-2xx answer or
a timeout twice in a row (`failureLimit: 1`, `consecutiveErrorLimit: 2` in the template `bff-canary-probe`). Then the Rollout is
**aborted**: its canary weight goes back to 0, the stable ReplicaSet keeps all the traffic, the canary pods are scaled down, and the Rollout shows `Degraded` (message: the failed AnalysisRun). A pod that never becomes ready aborts the same way after
`progressDeadlineSeconds` (10 minutes). Persons keep being served by the stable version during all of it, because the stable pods
were never removed (`maxUnavailable: 0`).

What an abort does **not** do: it does not change git. The Deployment template in git still names the bad image, so Argo CD keeps
the Rollout `Degraded` and the next sync would try it again. Fix it in git: revert the release (3.1 step 1: the previous digest in
`releases/prod.json`). The Rollout sees the template return to the stable hash and becomes `Healthy` without another canary.

### 11.5 Manual control

```powershell
wsl -d Ubuntu-24.04 -- kubectl argo rollouts promote bff -n taxfiller-prod          # skip the current pause, go to the next step
wsl -d Ubuntu-24.04 -- kubectl argo rollouts promote bff -n taxfiller-prod --full   # skip all steps and analyses: only for a fix you trust
wsl -d Ubuntu-24.04 -- kubectl argo rollouts abort bff -n taxfiller-prod            # stop now, traffic back to stable (same as a failed analysis)
wsl -d Ubuntu-24.04 -- kubectl argo rollouts retry rollout bff -n taxfiller-prod    # run an aborted release again from step 1
wsl -d Ubuntu-24.04 -- kubectl argo rollouts restart bff -n taxfiller-prod          # new pods of the same image, as a canary
```

Manual `abort` is also the answer to "this release looks wrong although the probes pass": watch the logs and Grafana during the pauses
(6.2, 6.4). Retrying a release that aborted on a real defect only repeats the abort.

### 11.6 Switch it off for a service

Removing a service from `canary` deletes the Rollout, and with `scaleDown: onsuccess` the Deployment is still at **0 replicas**; Argo
CD ignores `/spec/replicas`, so it will not bring it back. In this order: (1) `kubectl -n taxfiller-prod scale deployment bff --replicas=2`
(the old pods start next to the Rollout's, same Service); (2) remove the name from `canary`, `pnpm k8s:gen`, `pnpm k8s:render`, commit,
sync: the Rollout and the canary Services and templates are pruned, the HPA targets the Deployment again; (3) check
`kubectl -n taxfiller-prod get deploy,pods -l app=bff`. Whether the controller scales a Deployment down again while a
Rollout still exists is **unverified**; if it does, scale after step 2.

### 11.7 Prometheus analysis (target, not working yet)

`canaryPrometheus: true` adds `bff-canary-prometheus` to both analysis steps: success rate at least 0.99 and p95 latency at most
0.5 s of the canary pods over 2 minutes, from `http://monitoring-prometheus.monitoring.svc:9090`. It needs the monitoring stack
(Y12, 6.2) installed **and** a `/metrics` endpoint of the BFF with the names `http_server_requests_seconds_count` and
`_bucket` and a `status` label (the ServiceMonitor `taxfiller-bff` already waits for it). Until both exist the queries return no
series, which the conditions treat as a pass: do not switch it on before then, the probe template is the only real gate.

### 11.8 Interaction with the rest, and limits

- **`pnpm k8s:park` / `k8s:unpark`** act on Deployments and StatefulSets only. The Deployment of a canaried service is at 0 already
  (skipped, nothing recorded), so parking prod leaves the Rollout's pods running; scale them by hand
  (`kubectl -n taxfiller-prod scale rollout bff --replicas=0`, and back to 2 after unparking; **unverified** that the HPA leaves it
  alone at 0, as it does for Deployments). Parking is not meant for prod.
- **Zero-downtime test (Y15, `pnpm rollout:test taxfiller-prod`)** restarts Deployments with `kubectl rollout restart`; the driver
  skips a Deployment at 0 replicas, so the BFF is **not** exercised. To test it, run the walk and restart the Rollout meanwhile:
  `ROLLOUT_ONLY="client" pnpm rollout:test taxfiller-prod` with `kubectl argo rollouts restart bff -n taxfiller-prod` started a minute
  later (the driver and `docs/testing/zero-downtime.md` are not changed by OP05). A canary must show no failed request: the
  stable pods stay until the end, `preStop` sleep and `maxUnavailable: 0` still apply.
- **Stateful services and database migrations.** Two versions of a canaried service run at the same time, against the same
  database, Redis and NATS. Do **not** canary a service that owns a database schema (every Kotlin service), a StatefulSet, or whose new version
  changes what the old one reads. The generator refuses them. For a service with a profile (the BFF: sessions in Redis, no SQL) every
  release must be readable by the previous one: keep session and cache formats backward compatible for one release, add event
  fields as optional, and make the API additive (the client checks the build version, so a request from a new client may reach an old
  pod). Migrations of other services follow the expand and contract rule of 3.4: the expand step (new nullable column or table, old
  code still works) ships a release earlier, the contract step (drop, rename, make mandatory) a release after nothing old runs.
- **NetworkPolicy**: the namespace denies ingress; `allow-rollouts-analysis-to-bff` admits the controller's probes. A canary service
  added later needs its own profile and policy (the generator emits both from the profile).
- **PodDisruptionBudget** `minAvailable: 1` stays and counts stable and canary pods together; the generator test and
  `vm-rollouts-check.sh` fail if it stops selecting the Rollout's pods or leaves no pod to remove.
- **Limits**: replica weights are coarse with 2 to 3 replicas (no ingress or mesh traffic split); one analysis metric source works
  today (the probes); no notification on an abort (the controller's notifications are off): look at `get rollout` or the
  `Degraded` Application; a canary release takes about 7 minutes, an emergency fix may use `promote --full`.

### 11.9 Unverified until the first live rollout

Check these on the first canary, outside business hours, and write the result here: the adoption (11.2 step 3) leaves the BFF
serving; the `web` provider reads `status` from the health JSON (`jsonPath`) and compares it with `UP`; the stable and canary
Services get their selectors and Argo CD does not report them out of sync (otherwise add `ignoreDifferences` on `/spec/selector` for
`bff-stable` and `bff-canary` in the ApplicationSet); a deliberately broken release (an image that fails its readiness probe, or one
whose `/api/v1/health` answers 503) is aborted and prod keeps answering; how Argo CD shows the Application while paused; 11.6.

## 12. Pay back a paid-plan refund by hand (V37, V40)

A person who withdraws from a paid plan within the period is owed a refund (ЗЗП чл. 54 `[verify]`: within 14 days, by the
means they paid with). There is no payment provider yet, so billing-service records each refund as `owed` and a person
pays it back by hand. Nothing here touches the database directly; every step goes through the admin panel, and billing
leaves a decision record (`audit.decision.v1`, permission `plans.refunds`) for every read and every recording.

1. Sign in to the admin panel (`https://admin.<env host>`) as `ADMIN` with the second factor; `SUPPORT` and `ANALYST`
   do not see the section and the BFF and billing refuse them.
2. Open **Refunds**. "Waiting to be paid back" lists every account's refunds that are `owed` or `failed`, the oldest
   withdrawal first (account id, plan, price, dates, the amount to pay back). To look at one person, enter their exact
   e-mail address under "One account's paid plans" (exact match only; the address is never put in the page address).
   "Paid plans are switched off" means `billing.withdrawal` is off in this environment: there is nothing to pay.
3. Pay the amount back outside the platform, to the means the person paid with, and note the bank's or provider's
   reference of that payment.
4. Back in the panel, **Mark as paid** on that row and type the reference (letters, digits, `.`, `-`, `_`, at most 64,
   no spaces, no names or account numbers). The row leaves the waiting list and shows `Paid`, the time and the reference;
   billing keeps who recorded it. It cannot be undone in the panel, so mark it only after the money has left.
5. "Nothing is owed on this purchase" (409 `no_refund_owed`) means someone already recorded it, or there is no refund:
   check the account's list. "Not found" means the purchase is not that account's, or the flag is off.

The same three calls exist on billing-service for staff tokens (`GET /v1/admin/plan-refunds`,
`GET /v1/admin/accounts/{accountId}/plan-purchases`, `POST .../plan-purchases/{id}/refund-payment`; contracts/openapi/billing.yaml).
A real provider's refunds (OP14) will replace step 3 and 4 for card payments; `failed` then marks the ones still to pay by hand.

## 13. Delivery from GitHub

Images and releases travel through git; no workflow reaches a cluster. The workflows are described in
[scripts/README.md](../../scripts/README.md), section "CI delivery", and the files in
[deploy/k8s/releases](../../deploy/k8s/releases/README.md). **Not yet run on GitHub**: checked offline with a rehearsal of
record, stage and promote in a throwaway clone, and with a build against a throwaway registry.

### 13.1 Before the first run (owner)

1. Push `main` from GitHub Desktop. After a green `ci`, `images.yml` builds all images once (19 of them, private packages of
   Core-Nova that count against the plan's storage and Actions minutes) and commits `dev.json` to `main`. From then on fetch
   and pull before you push.
2. Settings, Actions, General: "Allow GitHub Actions to create and approve pull requests" (`release.yml`, `promote.yml`).
3. Settings, Environments: create `prod` with yourself as required reviewer. For a private repository this depends on the
   GitHub plan [verify]; without it `promote.yml` runs without waiting, and merging its pull request is the only gate.
4. If branch protection is switched on (S02), let `github-actions[bot]` bypass it for `main`, or the bot commit is refused.
5. Per environment, before Argo CD gets a release file: the pull Secret `ghcr-pull`
   ([deploy/platform/ghcr](../../deploy/platform/ghcr/README.md)). Without it the pods stop at `ImagePullBackOff`.
6. Argo CD reads the local Gitea. The commits of CI arrive there through `pnpm git:sync` (off, section 2.1).
7. Optional: signatures, with the repository variable `SIGN_IMAGES=keyless`. The public Rekor log then names this repository.

A pull request opened by a workflow does not start `ci` by itself. If a check is required, close and reopen it.

### 13.2 Release to staging

1. Wait until `images.yml` is green for the newest commit of `main`, then tag that commit `v1.4.0` and push the tag.
2. `release.yml` opens "release: staging runs v1.4.0". It fails when the tagged commit is not what `dev.json` records: tag the
   newest commit of `main` instead.
3. Merge it. Argo CD syncs staging; `environment-tests.yml` tests it, when the runner in the VM exists.

### 13.3 Promote to prod

1. Actions, `promote`, Run workflow. It needs a green staging test of this very release, or a written reason, which goes into
   the pull request.
2. Merge "release: prod runs v1.4.0". Prod runs the same digests as staging.
3. Argo CD applies it between 20:00 and 23:00 Sofia time (`syncWindows` in `deploy/argocd/apps/appproject.yaml`, in force
   once that file is applied). At any other time press Sync. Outside the window self-heal of prod waits too.

### 13.4 Roll back a release

Revert the merge commit of the release (`git revert -m 1 <merge>`, or plain `git revert` after a squash merge) and get it to
Argo CD the same way; outside the window press Sync. The old digests are still in GHCR: the clean-up keeps every release.
Database migrations are not reverted (3.4). Not rehearsed on staging yet (S18).

## 14. Images from GHCR: pull Secret and cache (S14)

**State: written and tested offline, nothing installed.** Details and the scope of the token:
[deploy/platform/ghcr](../../deploy/platform/ghcr/README.md).

1. Token: classic, only `read:packages`, with an expiry date, best of a machine account. Copy
   `deploy/platform/ghcr/ghcr-pull.env.example` to `ghcr-pull.env` and fill it in.
2. For each environment that pulls from GHCR: `pnpm vm vm-k8s-ghcr-pull-secret.sh <env>`. The namespace must exist
   (`vm-k8s-env-secrets.sh <env>` makes it).
3. Check with a pod that has to pull: `kubectl -n taxfiller-<env> get events --field-selector reason=Failed` shows no
   `401` or `403` from ghcr.io.
4. Optional cache: `pnpm vm vm-ghcr-proxy.sh up`, then `pnpm vm vm-ghcr-proxy.sh mirror-on` (restarts k3s; running pods stay).
5. Check: after a pull `pnpm vm vm-ghcr-proxy.sh status` lists the repository. Stop the container
   (`docker stop taxfiller-ghcr-proxy`), pull another image, start it again: the pull must have worked directly.

**Rotate** (before the expiry date, or at once when the token leaked): new token on GitHub, replace it in `ghcr-pull.env`, step 2
for every environment, `vm-ghcr-proxy.sh up` if the cache is used, then delete the old token on GitHub. Running pods are not
affected.

**Remove:** `vm-ghcr-proxy.sh mirror-off`, `vm-ghcr-proxy.sh down`, `sudo rm -r /etc/taxfiller/ghcr-proxy`,
`docker volume rm taxfiller-ghcr-proxy`; `kubectl -n taxfiller-<env> delete secret ghcr-pull`.

## 15. Self-hosted GitHub runner in the cluster (S16)

Another runner than the one in section 8: it serves GitHub and runs only e2e, k6 and ZAP against dev and staging. **Owner-run
and not installed.** Design, comparison and limits: [deploy/platform/actions-runner](../../deploy/platform/actions-runner/README.md).

1. GitHub, repository Settings, Actions, General: "Run workflows from fork pull requests" is off.
2. GitHub App without webhook, repository permissions Administration (read and write) and Metadata (read), installed on
   `tax-filler` only; private key on the Linux host outside the repository. Copy
   `deploy/platform/actions-runner/arc-app.env.example` to `arc-app.env` and fill it in.
3. `pnpm k8s:mem`: a job may use up to 4 GB; park an environment that is not tested when it does not fit.
4. `pnpm vm vm-k8s-actions-runner.sh --image` (several GB of downloads the first time), then `pnpm vm vm-k8s-actions-runner.sh`.
   Run the second one again when dev or staging is created later (it opens their Mailpit to the runner).
5. Check: `kubectl -n arc-system get pods` shows `arc-controller` and a `taxfiller-vm-...-listener`, both Running; GitHub,
   Settings, Actions, Runners lists the scale set `taxfiller-vm`. Start the workflow by hand; `kubectl -n arc-runners get pods -w`
   shows one pod come and go. No pod: `kubectl -n arc-runners get events` and the log of the listener.
6. Monthly: raise the runner version (README, "Pins"). A job that stays "queued" usually means the runner is too old or the
   VM is off.

**Rotate the key:** new private key in the App's settings, change the file, run the script again, delete the old key on GitHub.
**Remove:** `pnpm vm vm-k8s-actions-runner.sh --remove`, then delete the App on GitHub.

## 16. Deploy status on GitHub commits (S21)

**State: written and tested offline, off.** Guide and the condition it depends on:
[deploy/argocd/notifications](../../deploy/argocd/notifications/README.md).

1. Make sure the synced commit exists on GitHub with the same SHA; otherwise nothing appears and no error is shown:

   ```bash
   kubectl -n argocd get application taxfiller-dev-apps -o jsonpath='{.status.sync.revision}{"\n"}'
   git ls-remote https://github.com/Core-Nova/tax-filler.git refs/heads/main
   ```

2. GitHub, organisation settings, Developer settings, GitHub Apps: new App without webhook, repository permissions Commit
   statuses (read and write) and Metadata (read); install it on `tax-filler` only; generate a private key and store it on the
   Linux host outside the repository.
3. Copy `deploy/argocd/notifications/notifications.env.example` to `notifications.env`, fill it in, then
   `pnpm vm vm-k8s-argocd-notifications.sh`.
4. `kubectl apply -k deploy/argocd/apps` (the annotations on the Applications), sync dev, and look for
   `argocd/taxfiller-dev-apps` on the commit. Log: `kubectl -n argocd logs deploy/argocd-notifications-controller`.

Off: `pnpm vm vm-k8s-argocd-notifications.sh --remove`; uninstall the App on GitHub.
