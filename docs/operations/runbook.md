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
- The owner plans one GitHub monorepo when they judge it ready, and pushes with GitHub Desktop. When `git:sync` is
  switched on again, changes flow as in 2.3.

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
5. Images: build and push (2.2 step 1). For a prod release pin digests: write `deploy/k8s/releases/prod.json`
   (service to `sha256:` digest, see `deploy/k8s/releases/README.md`), run `pnpm k8s:gen` and `pnpm k8s:render`, commit.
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

## 3. Roll back

Decide first what went wrong: bad code or manifests (3.1, 3.2), a bad rule pack (3.3), a bad migration (3.4), bad data (section 4).

### 3.1 prod, staging, dev (Argo CD)

Argo CD only deploys what is in git, and prod has automatic sync with self-heal: a manual rollback to an older revision
would be undone at the next sync. So roll back in git.

1. Preferred, when git sync is on: revert the commit locally (`git revert <sha>`; never rewrite history), run
   `pnpm k8s:gen` and `pnpm k8s:render`, commit, and sync with the owner's go-ahead (2.3). For images, change the digest in
   `deploy/k8s/releases/prod.json` back to the previous release's digest.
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
2. Prove it works: `pnpm backup:rehearse` (backup, restore into a throwaway target, verify, remove the target).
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
  prod or staging data is **not covered by any script** (manual `pg_restore` into a new namespace, as in the backup document).
- Never copy a backup folder into a ticket, chat or fixture; it holds personal data.
- Never run `pnpm k8s:down -- --data` or `pnpm infra:reset` without a verified backup.
- Redis, NATS and Mailpit are not backed up (sessions, in-flight events, test mail).
- Scheduled backups and a monitoring alert for a missing backup do not exist yet: backups run only when someone runs them.

## 5. Rotate secrets

Never print a secret value into a ticket, chat or log. Read from the file or Secret, write to the file or Secret.

### 5.1 Where secrets live

| Secret                             | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Environment secrets (cluster)      | git-ignored `deploy/k8s/overlays/<env>/secrets.env` (becomes Secret `data-credentials`: `POSTGRES_SUPERUSER`, `POSTGRES_SUPERPASS`, `SERVICE_DB_PASSWORD`, `REDIS_PASSWORD`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`) and `app-secrets.env` (Secret `app-credentials`: client secrets, `IDENTITY_MFA_KEY`, `IDENTITY_SIGNING_KEK`, `FILING_FIELD_KEYS`, `CONVERSATION_BODY_KEYS`, `COMPLIANCE_FIELD_KEYS` and their `..._ACTIVE`). Keys are listed in the `.example` files.                        |
| How they are created               | `pnpm vm vm-k8s-env-secrets.sh <env>` (dev, staging, prod) and `pnpm vm vm-k8s-apps.sh` (local-vm): add missing keys with random values (`openssl rand -hex 16`; 32-byte AES keys with `openssl rand -base64 32`), re-apply the Secret. Existing values are kept. Argo CD does not manage Secrets. Sealed Secrets (S13) will replace this: not done.                                                                                                                                        |
| Webhook secrets (optional Secrets) | `billing-payments` key `WEBHOOK_SECRET` (billing), `conversation-inbound` key `SIGNING_SECRET` (conversation), `practice-esign` key `CALLBACK_SECRET` (practice). Declared `optional: true` in the Deployments; not created by the scripts above; while absent every call is refused (401). Notification-service's `NOTIFICATION_EMAIL_EVENTS_SECRET`, `NOTIFICATION_UNSUBSCRIBE_SECRET`, `NOTIFICATION_ADDRESS_HASH_KEY`, `NOTIFICATION_TOKEN_KEYS`: source in the cluster **unverified**. |
| Argo CD admin                      | git-ignored `deploy/argocd/admin.env` (from Secret `argocd/argocd-initial-admin-secret`)                                                                                                                                                                                                                                                                                                                                                                                                    |
| Gitea                              | admin `taxfiller-admin`: `deploy/platform/gitea/admin.env` and Secret `gitea/gitea-admin`; read-only user `argocd`: `deploy/platform/gitea/argocd-reader.env`                                                                                                                                                                                                                                                                                                                               |
| Local development                  | defaults in `.env.example`; override in git-ignored `.env.local`. Services refuse the public development keys behind https.                                                                                                                                                                                                                                                                                                                                                                 |
| Backup archive                     | passphrase file (`BACKUP_GPG_PASSPHRASE_FILE`) or age key, outside the repository, in the password manager                                                                                                                                                                                                                                                                                                                                                                                  |

The general loop for a changed value (client secrets, passwords): edit the key in `app-secrets.env` or `secrets.env`
(the file only), re-run `pnpm vm vm-k8s-env-secrets.sh <env>` (or `vm-k8s-apps.sh` for local-vm) to re-apply the Secret,
then restart what reads it: `wsl -d Ubuntu-24.04 -- kubectl -n <ns> rollout restart deployment/<name>`.
Pairs that must change together: `NOTIFICATION_SERVICE_CLIENT_SECRET` (identity and notification-service read the same key:
restart both), `BFF_SERVICE_CLIENT_SECRET` (BFF reads it as `FLAGS_CLIENT_SECRET`). Changing a database password in the
Secret does not change the role inside PostgreSQL: rotating `SERVICE_DB_PASSWORD`, `POSTGRES_SUPERPASS`, `REDIS_PASSWORD`
and the S3 keys end to end (store and clients) has **no documented procedure** in the repository: **unverified**.

### 5.2 Field-encryption keys (personal data at rest)

Used by filing-service (`FILING_FIELD_KEYS`, `FILING_FIELD_KEY_ACTIVE`), conversation-service (`CONVERSATION_BODY_KEYS`,
`CONVERSATION_BODY_KEY_ACTIVE`), compliance-service (`COMPLIANCE_FIELD_KEYS`, `COMPLIANCE_FIELD_KEY_ACTIVE`) and
notification-service (`NOTIFICATION_TOKEN_KEYS`, `NOTIFICATION_TOKEN_KEY_ACTIVE`). Format `kid1:base64key,kid2:base64key`,
each key 32 bytes (AES-256-GCM); key ids match `[A-Za-z0-9_.-]{1,32}`.

What exists today (filing-service code, `KeyProvider` and `FieldCipher`): every encrypted value is stored with the id of
the key that sealed it (column `<col>_kid` next to `<col>_enc`); decryption picks the key by that id; new values use the
active id. So a key can be added without losing old data. **Re-encryption of old rows is not implemented**
(filing SKILL: "there is no re-encryption job yet"); this is the open item P07. Consequences:

1. Add a new key (do not remove the old one):

   ```powershell
   # in the VM; prints nothing secret to the screen except the new key line you append yourself
   wsl -d Ubuntu-24.04 -- openssl rand -base64 32
   ```

   Edit `deploy/k8s/overlays/<env>/app-secrets.env`: append `,k2:<new key>` to `FILING_FIELD_KEYS` and set
   `FILING_FIELD_KEY_ACTIVE=k2`. Re-apply the Secret and restart filing-service (see 5.1).

2. New and re-saved values are now sealed with `k2`. Rows not touched keep `k1`: **keep `k1` in the list for as long as any row
   uses it**. Removing a key that a row still names makes that row unreadable (`FieldCipherException`, unknown key id).
3. Never rename a column that is part of the associated data (`details_enc` and the others named in the filing SKILL)
   without re-sealing: the associated data is `caseId|column`.
4. conversation-service: also rotate the keyed HMAC index of sender addresses; rotating the active body key leaves older
   indexes unmatched, so a re-index is needed (conversation SKILL). The re-index job is **unverified**.
5. compliance-service and notification-service use the same key-list pattern; their re-encryption paths were not checked: **unverified**.
6. Do not lose keys: a backup without its keys is unreadable (section 4).

Retiring an old field key of filing-service is possible since AC09: its re-seal job (every 5 minutes) moves every value
not sealed with the active field key (or the taxpayer's data key) to it. Check that no row names `k1` any more before
removing it, for example `select count(*) from taxpayer_details where details_kid = 'k1'` (likewise the other `<col>_kid`
columns of `case_history`, `tax_case.status_note_kid`, `document_request_item.note_kid`). The other services still have
no re-encryption job (P07).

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
   (`python -c "from docscan.api.config import Settings; from docscan.api.db import Database; from docscan.api.datakeys import build_taxpayer_keys; d=Database(Settings().database_url); d.open(); k=build_taxpayer_keys(Settings(), d); print(sum(iter(lambda: k.rewrap_batch(200), 0)))"`) **[unverified in a cluster]**.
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

- `IDENTITY_SIGNING_KEK` itself cannot be rotated: **not implemented**. Changing or losing it makes the stored keys unreadable
  and identity refuses to start; the only recovery is `delete from signing_key` (all access tokens invalid, everybody signs in
  again, refresh tokens survive). A planned KEK rotation needs a re-wrap job first.
- `IDENTITY_MFA_KEY` (second-factor secrets at rest): rotation procedure **unverified** (not found in the identity docs read).

### 5.4 Gitea and Argo CD credentials

- Where: see the table in 5.1. Changing the Gitea admin password or the `argocd` reader user's password and re-pointing
  Argo CD's repository credential has no scripted procedure in the repository: **unverified**. Do it in the Gitea UI
  (https://git.taxfiller.localhost), then update the matching git-ignored `*.env` file and the Argo CD repository secret.
- `scripts/vm-k8s-gitea.sh` and `scripts/vm-k8s-argocd.sh` are idempotent install/repair scripts; whether they reset
  passwords is **unverified**.
- A secret found in git: remove it, rotate it (never only delete), and let `pnpm scan:secrets history` confirm. Real
  secrets are never allowlisted ([scanning](../security/scanning.md)).

## 6. Read alerts

### 6.1 What exists today

No alerting is running yet: the monitoring stack (Prometheus, Grafana, rules, dashboards; item Y12) is written and checked offline
but **not installed** (install: `pnpm vm vm-k8s-monitoring.sh`, section 6.2); Alertmanager is off by design, Loki and Promtail
(Y13) are not installed. Today you have:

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

### 6.2 Prometheus and Grafana (Y12; after the owner installs them)

[deploy/platform/monitoring/README.md](../../deploy/platform/monitoring/README.md) has install, memory estimate, checks and the list of
services that export no metrics yet. Grafana: https://grafana.taxfiller.localhost (credentials in the git-ignored
`deploy/platform/monitoring/grafana-admin.env`); open "Platform overview" first, then "Service · <name>". There is no
Alertmanager: firing alerts are read in Grafana (Alerting) or in Prometheus
(`kubectl -n monitoring port-forward svc/monitoring-prometheus 9090`, Alerts). Retention is 3 days. The chart's own rules
(`KubePodCrashLooping`, `KubePersistentVolumeFillingUp`, `Watchdog`, ...) fire as well; `Watchdog` always fires and proves the
rule engine works.

| Alert                                                                   | Fires when                                                                                       | First check                                                                                                               |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `TaxfillerServiceDown` (critical)                                       | a Deployment wants pods and has none available for 5 min                                         | `kubectl -n <ns> get pods`, `describe pod`, `logs --previous`; section 6.3                                                |
| `TaxfillerStatefulSetDown` (critical)                                   | a StatefulSet in our namespaces has no ready pod for 5 min                                       | same; for data stores see section 4 before any restore                                                                    |
| `TaxfillerPodRestartingOften` (warning)                                 | 3 or more container restarts in 30 min                                                           | OOMKilled in `describe pod`, a failing probe, logs `--previous`                                                           |
| `TaxfillerContainerNearMemoryLimit` (warning)                           | memory working set above 90% of the limit for 10 min                                             | `pnpm k8s:mem`; raise the limit in `scripts/k8s-gen-overlays.mjs` or find the leak                                        |
| `TaxfillerNodePressure` (critical)                                      | the node reports memory, disk or PID pressure for 5 min                                          | `pnpm k8s:mem`, `pnpm k8s:park <env>`, free space on drive C:                                                             |
| `TaxfillerHigh5xxRate` (warning)                                        | more than 5% of a service's requests fail with 5xx for 10 min                                    | logs of the service and the ones it calls; **waits for** `/actuator/prometheus` on the service                            |
| `TaxfillerHighLatencyP95` (warning)                                     | p95 above 1.5 s for 10 min (at least 0.1 request/s)                                              | slow endpoint panel of the service dashboard, its database; **waits for** metrics with histograms                         |
| `TaxfillerPvcFillingUp` / `TaxfillerPvcAlmostFull`                      | a volume under 15% free for 15 min (warning) / under 5% for 5 min (critical)                     | which claim; back up (section 4); local-path cannot be resized in place                                                   |
| `TaxfillerCertificateExpiringSoon` / `...ExpiresInDays` / `...NotReady` | a certificate expires in under 14 days (warning) / 3 days (critical), or is not ready for 15 min | `kubectl describe certificate`, issuer `taxfiller-ca`, cert-manager logs                                                  |
| `TaxfillerBackupJobFailed` / `TaxfillerBackupStale`                     | a Job named `*backup*` failed / no successful `*backup*` CronJob run in 36 h                     | `kubectl logs job/<name>`; **waits for** the backup CronJob of P11 (today backups run by hand, section 4)                 |
| `TaxfillerClamdDown` (critical)                                         | the `clamav` Deployment has no available pod for 3 min                                           | uploads answer 503 `malware_scan_unavailable`; `describe pod -l app=clamav` (a signature reload under a minute is normal) |
| `TaxfillerDeadLetterDeliveries` (warning)                               | `notification_delivery_dead_total` grew in 15 min                                                | provider status, the dead rows (AF22); **waits for** that counter in notification-service                                 |
| `TaxfillerScanQueueBacklog` (warning)                                   | more than 50 document scans pending for 15 min                                                   | `kubectl -n <ns> logs deploy/document-worker-bg`, NATS                                                                    |

An alert marked "waits for" has no data until the service exports the metric, so it stays silent: silence there is not proof
of health. The "service down", restart, memory, node, volume, certificate and clamd alerts do not depend on service metrics.

### 6.3 Symptoms and first checks

| Symptom                                             | First checks                                                                                                                                                                                                         |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Site does not open at `https://taxfiller.localhost` | Is the VM running (`wsl -l -v`, start the keep-alive, 1.1)? `pnpm k8s:check` (port 443 forward `taxfiller-port-holder`, ingress, certificate); CA trusted (`deploy/k8s/local-ca.crt`).                               |
| Everything down after some minutes idle             | The VM stopped after the last WSL command ended: keep `wsl -d Ubuntu-24.04 -- sleep infinity` running, then `pnpm k8s:check`.                                                                                        |
| Pod `CreateContainerConfigError`                    | A Secret key is missing: run `pnpm vm vm-k8s-env-secrets.sh <env>` (or `vm-k8s-apps.sh`), then restart. Typical after a release with new keys (identity, BFF, notification-service).                                 |
| Pod `CrashLoopBackOff` right at start               | `kubectl logs --previous`. Identity refuses to start with a development key behind https, a wrong KEK, or a KEK that cannot open the stored key; filing, conversation and compliance refuse without their key lists. |
| Pod `Pending`                                       | `kubectl describe pod`: quota or memory (`pnpm k8s:mem`; park unused environments, 1.2), or an unbound volume. Disk on drive C: under 3 GB makes the platform scripts refuse to start.                               |
| Sign-in fails, all API calls 401                    | identity-service up? `pnpm k8s:smoke`. After a key rotation or a KEK problem: the gateway's key block differs from the JWKS: `pnpm gateway:keys --check`.                                                            |
| Errors 413 on upload or other limits                | Kong limits (1 MB on `/api`, 64 KB on identity); uploads go to `s3.<env host>` with a 20 MB limit (deploy/README).                                                                                                   |
| Upload rejected                                     | document-service malware scan (ClamAV in the data namespace, `clamav` pod; fail closed when no verdict) and hostile-upload checks: document-service README, "Hostile uploads".                                       |
| Webhook calls answered 401                          | The optional webhook Secret (5.1) is absent or differs from the provider's.                                                                                                                                          |
| Argo CD Application `OutOfSync` or `Degraded`       | `kubectl -n argocd get applications`; for dev a failed sync needs the next commit or a hard refresh (2.3); prod auto-syncs. Remember sync to Gitea is off (2.1).                                                     |
| Calculation or rule problems for one tax year       | Rule pack version in the response (`packVersion`, `packChecksum`) against `history/manifest.json`; `pnpm rulepacks:check`; tax-engine logs; roll back the image (3.3).                                               |
| A service cannot reach its database                 | `pnpm vm vm-k8s-apps-check.sh` (network policies), `postgres-0` in `taxfiller-data` Ready, the `data-credentials` Secret exists; the data and apps Applications do not wait for each other, services retry.          |
| No mail in tests                                    | Mailpit (local stack and cluster); real e-mail delivery is not configured: **unverified**.                                                                                                                           |
| Memory pressure, slow cluster                       | `pnpm k8s:mem`; `pnpm k8s:park` dev and staging; metrics-server may need 40 s scrape timeout (already set by `vm-k8s-install.sh`).                                                                                   |
| Suspected personal data in logs                     | Stop sharing the logs, run `node scripts/log-audit.mjs` on a copy, report the service and line (never the value).                                                                                                    |
