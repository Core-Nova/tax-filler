# Backup and restore (P11)

What is backed up, how to back it up and restore it on the local stack, how the rehearsal proves that a backup works,
and what a real deployment changes. Tools: `scripts/backup.mjs`, `scripts/lib/backup-lib.mjs`, `scripts/lib/s3-lite.mjs`
(tests: `pnpm backup:test`). Everything runs through Docker Engine in the Linux host (CLAUDE.md, Environment), never Docker Desktop.

## What is backed up

| Data                                                                                     | How                                                                                                                              | Where in the backup folder |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Every service database (the compose stack has 14: `identity`, `filing`, `document`, ...) | `pg_dump --format=custom --create`, one file per database                                                                        | `pg/<db>.dump`             |
| Roles (with their password hashes, so the folder is a secret)                            | `pg_dumpall --globals-only`                                                                                                      | `pg/globals.sql`           |
| Every bucket of the object store (`documents`, `returns`, ...)                           | full copy of each object through the S3 API                                                                                      | `s3/<bucket>/<key>`        |
| What the backup should contain                                                           | per table row counts before and after each dump, Flyway history of every schema, sha256 of each dump and of each object, timings | `manifest.json`            |

Redis, NATS and Mailpit are not backed up: they hold sessions, in-flight events and test mail, all rebuildable.

**Encrypted fields stay encrypted.** The dumps hold the database content as stored, so fields encrypted at rest are
ciphertext in the dump too; nothing in these scripts has a key or decrypts anything. Keep the data keys apart from the
backups (a backup without its keys is useless to a thief and to you, so store the key backup separately, see below).

Backups are written to `backups/<UTC stamp>/` (git-ignored, folder `BACKUP_DIR` overrides). The folder holds personal data
once real data exists: keep it on an encrypted disk and never copy it into a ticket, chat or a fixture.

## Commands

```
pnpm backup                         backup of the compose stack (needs pnpm infra:up)
pnpm backup -- --source k3s         backup of the local-vm k3s data namespace (taxfiller-data), read only
pnpm backup:rehearse                backup -> restore into a fresh target -> verify -> remove the target; prints the report
pnpm backup:restore [stamp|archive] restore the newest (or the given) backup into a fresh target and verify; target stays up
pnpm backup:cleanup [stamp]         remove the throwaway containers of one rehearsal (all of them without a stamp)
pnpm backup:prune                   keep the newest BACKUP_KEEP (default 7) backups, remove the rest
```

`pnpm backup:rehearse` runs the unit tests first. Options for `backup`, `rehearse`: `--source compose|k3s`,
`--encrypt` (below), `--keep` (rehearse only: leave the target containers up). Settings (environment): `BACKUP_DIR`,
`BACKUP_KEEP`, `BACKUP_SAMPLE` (objects whose checksum is compared, default 20), `BACKUP_PG_CONTAINER`, `S3_ENDPOINT`,
`S3_ACCESS_KEY`, `S3_SECRET_KEY` (default: the development identity in `infra/seaweedfs/s3.json`), `POSTGRES_SUPERUSER`.

### Restore always goes into a fresh target

`restore` and `rehearse` start two new containers named `tf-rehearsal-pg-<stamp>` (PostgreSQL 16, no published port, empty
volume, the backup folder mounted read only) and `tf-rehearsal-s3-<stamp>` (SeaweedFS on a random localhost port), restore into
them and, for a rehearsal, remove them with their volumes. They never write to the running databases or to the source
buckets, and `cleanup` only removes containers carrying the label `taxfiller.rehearsal`. To use a restored target by hand:
`pnpm backup:restore`, then `docker exec -it tf-rehearsal-pg-<stamp> psql -U postgres -d <db>` in the Linux host. For a
real recovery of the local stack, stop the services, `pnpm infra:reset`, then restore the dumps with
`pg_restore --create -d postgres` and re-upload the mirror (the rehearsal code in `restore()` is the reference).

## What the verification checks

1. The sha256 of every dump equals the one in the manifest (the file was not damaged after the backup).
2. Row count of every table of every database, restored against the source. The source stays live while it is dumped, so
   the counts are taken before and after each dump; if they differ, a restored count between the two is accepted and the
   report says "source changed during dump". Any other difference fails the rehearsal.
3. The Flyway history (rank, version, checksum, success) of every schema that has one is identical, schema by schema.
4. The restored object store has the same objects and sizes in every bucket, and a deterministic sample (seeded by the
   stamp) has the same sha256 as the source.

Output is counts and timings only: no row, no key, no document content.

## Reading the timings

- **Backup time**: pg_dump and the object copy, measured per phase.
- **RTO measured**: from "start the empty target" to "verified". On a real system add the time to notice, decide and
  repoint the services.
- **RPO**: for scheduled dumps, the data you can lose is the interval between backups plus the backup duration. The report
  prints the age of the backup at verification and states the formula; the real RPO is whatever interval the schedule has.

Measured on the development machine (2026-12-17, 14 databases, 12 MiB of dumps, 61 objects, 3.3 MiB): backup
62 s, restore 26 s, verification 20 s, restore plus verification 46 s.

## Encrypting the archive

`--encrypt` also writes `backups/<stamp>.tar.gz.gpg` (or `.age`) next to the folder. With `gpg` (installed in the VM):
`BACKUP_GPG_PASSPHRASE_FILE=<file with a random passphrase, outside the repository>`; with `age` (not installed in the VM
at the time of writing): `BACKUP_AGE_RECIPIENT=<public key>`. Without either variable the backup is written unencrypted
and the script says so. To restore from an archive, pass its file name (`pnpm backup:restore <stamp>.tar.gz.gpg`) with the
same passphrase file (`BACKUP_GPG_PASSPHRASE_FILE`) or, for age, `BACKUP_AGE_IDENTITY=<private key file>`. The passphrase or the
private key is the only secret; store it in the password manager, not next to the archive.

## Off-machine copy (OP10)

A backup on the same disk or in the same VM dies with it. `scripts/backup-offsite.mjs` copies the **encrypted** archive to a
second place and proves the copy. **Choosing the destination (a NAS, or which EU object-storage provider) is the owner's
decision**; nothing is chosen or installed yet, the code supports both kinds below.

| Kind | Destination                                                                       | Settings                                                                                            |
| ---- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `fs` | a folder mounted from another machine (NAS, SMB share)                            | `BACKUP_OFFSITE_PATH`                                                                               |
| `s3` | S3-compatible object storage (path style, AWS Signature V4, no SDK or CLI needed) | `BACKUP_OFFSITE_S3_ENDPOINT` (https), `_BUCKET`, `_PREFIX`, `_REGION`, `_ACCESS_KEY`, `_SECRET_KEY` |

Common: `BACKUP_OFFSITE_KIND`, `BACKUP_OFFSITE_LOCATION` (required; free text that must contain "EU" or "EEA", for example
`EU, Sofia, NAS`: it states where the data physically is and is documented, **not verified** by the script),
`BACKUP_OFFSITE_KEEP` (newest archives kept at the destination, default 14). Template: `deploy/backup-offsite.env.example`;
copy it to the git-ignored `deploy/backup-offsite.env` (or point `BACKUP_OFFSITE_ENV_FILE` at another file). Variables set in the
environment win over the file. Keys are read from there only, never printed or logged, and an error message never contains them.

```
pnpm backup -- --encrypt --offsite      backup, encrypt, copy off the machine, verify, prune the destination
pnpm backup:offsite                     copy the newest encrypted archive in BACKUP_DIR (or: pnpm backup:offsite <file>)
pnpm backup:offsite -- --dry-run        say what would be copied and removed; copies and removes nothing
```

Rules, each covered by `scripts/backup-offsite.test.mjs` (`pnpm backup:test`):

- **Only encrypted archives leave the machine.** The file must be named `<stamp>.tar.gz.gpg|age` and its first bytes must be an
  age header or an OpenPGP message, otherwise the script refuses (a gzip renamed to `.gpg` is refused too). `--offsite` without
  `--encrypt` stops before the backup runs.
- **The copy counts when it is read back.** The archive is written as `<name>.partial` (fs) or as one signed PUT (s3), then read
  back from the destination; size and sha256 must equal the source. A bad copy is removed and the run fails.
- **Retention after success only**: the newest `BACKUP_OFFSITE_KEEP` archives stay, older `<stamp>.tar.gz.gpg|age` files under the
  destination (and prefix) are removed; other files are never touched. The new copy is never removed by retention.
- **Exit code**: 0 on success, 1 on any refused archive, bad configuration, failed copy or failed verification. A plain `http`
  endpoint is refused unless it is localhost.
- The S3 upload is one streamed PUT (limit 5 GB per object on most providers); above that, use a provider tool for the copy and
  keep the verification here in mind.

**Schedule.** Run `pnpm backup -- --encrypt --offsite` from a scheduled task (Windows Task Scheduler, or cron in the VM with the
VM kept awake as in CLAUDE.md), daily, then `pnpm backup:prune` for the local folder. Alert on a non-zero exit code or on no new
archive at the destination within 36 hours (the destination's own listing is the proof). With a provider, give the key write,
read and delete under the prefix only, and add object lock or versioning on the provider side if it offers them.

**Restore from the off-machine copy.** Fetch the archive (copy it from the NAS share, or download it with the provider's tool),
check it against what you expect (`sha256sum`), put it in `BACKUP_DIR`, and run `pnpm backup:restore <stamp>.tar.gz.gpg`
with `BACKUP_GPG_PASSPHRASE_FILE` (or for age `BACKUP_AGE_IDENTITY`); the restore goes into a fresh throwaway target and is
verified as above. Rehearse this path once after setting the destination up, and again after any key or destination change.

**Key custody warning.** The archive is useless without the passphrase or the age private key, and the key must **not** live only
on this machine or in the same place as the archive: if the machine is lost, an off-machine copy without the key is just noise.
Keep the key in the password manager and one more sealed copy elsewhere (second person, safe), apart from the archives and from
the data keys of the application (see "Encrypted fields stay encrypted"). Losing the key loses every archive encrypted with it;
rotating it means older archives still need the old key.

## k3s (local-vm overlay)

`pnpm backup -- --source k3s` and `pnpm backup:rehearse -- --source k3s` do the same against the pods of namespace
`taxfiller-data`: `kubectl exec postgres-0 -c postgres -- pg_dump ...` per database (same steps as above, only
the exec target differs), and the object store through `kubectl port-forward svc/seaweedfs 18333:8333` with the keys read
from the `data-credentials` secret in memory. Manual equivalent:

```
kubectl -n taxfiller-data exec postgres-0 -c postgres -- pg_dump -U postgres --format=custom --create filing > filing.dump
kubectl -n taxfiller-data exec -i postgres-0 -c postgres -- pg_restore -U postgres --create -d postgres < filing.dump   # into a NEW cluster or namespace
```

The scripts refuse every namespace except `taxfiller-data`. The data of `prod.taxfiller.localhost`
(`taxfiller-prod-data`) and staging are never read or written by them. The restore target is the same throwaway
container pair as for compose, so a k3s rehearsal never touches the cluster either.

## Restore rehearsal and point-in-time recovery (Y10)

`pnpm restore:rehearse` (offline tests, then `pnpm vm vm-restore-rehearsal.sh` in the VM; options `--rows N`, `--archive-timeout S`,
`--keep`, `--image IMG`; `pnpm vm vm-restore-rehearsal.sh cleanup` removes leftovers of a killed run). It proves what the dump-based
rehearsal above cannot: that a **base backup plus archived WAL** restores, and that it restores to a **chosen moment**.

**Which path runs.** CloudNativePG (Y09) is written but not installed (`kubectl get cluster.postgresql.cnpg.io` fails: no such
resource type), so the script takes the self-contained path: a throw-away `postgres:16-alpine` container with WAL archiving to a
volume, `pg_basebackup` (plain format, WAL streamed), then recovery in new containers with `restore_command` and
`recovery_target_time`. It is the mechanism CloudNativePG uses underneath, but the operator, the Barman plugin and SeaweedFS are not
exercised. Once the owner has installed the operator, run the same test against the real cluster with `pnpm vm vm-cnpg-ops.sh backup`
and `restore-test --time T` (runbook 7.5) and record those timings next to these.

Steps: start the source (own network and volumes, no published port, no password, nothing of the app stack); write 100000 marker rows;
base backup; write 50 `before` rows; take the target time from the server clock; write 30 `after` rows; write one `tail` row and wait
until its WAL segment is in the archive without forcing a switch (the observed RPO window); restore **(a)** to the end of the archive and
compare rows per phase and one md5 over every row with the source, **(b)** to the target time and assert exactly the `base` and `before`
rows (100050) and no `after` or `tail` row. Everything created carries the label `taxfiller.y10-rehearsal=<run id>` and is removed on
exit (trap), also after a failure; the trap and `cleanup` remove only labelled containers, volumes and networks. The script never
connects to the compose stack, the k3s databases or any bucket, and prints counts and timings only. Offline test:
`node --test scripts/restore-rehearsal.test.mjs` (line endings, strict mode, trap, label-only removal, no host paths, function size, syntax, arguments).

Measured 2026-12-18 on the development machine (VM, 100000 rows, `archive_timeout` 5 s, whole run about 28 s, PASS):

| What                                              | Measured                                                       |
| ------------------------------------------------- | -------------------------------------------------------------- |
| Base backup                                       | 1.5 s                                                          |
| Restore to the end of the archive (RTO)           | 6.0 s, empty volume to promoted and queryable                  |
| Restore to the recorded timestamp                 | 5.4 s                                                          |
| Observed RPO window (last commit to archived WAL) | 1.8 s; the bound is `archive_timeout` (5 s here)               |
| Checks                                            | full restore identical to the source; PITR holds only `before` |

Reading it: the RPO of WAL archiving is bounded by `archive_timeout` plus the time to ship the segment (set it explicitly on the
production cluster if the target is lower than the default); RTO grows with the size of the base backup and the WAL replayed, so
repeat with `--rows 5000000` for a figure closer to prod, and add the time to notice, decide and repoint the services. These
figures are for a small database on one disk: they show that the procedure works, not that prod meets a target.

## Retention (development)

Keep the newest 7 backups (`pnpm backup:prune`, `BACKUP_KEEP`). Run `pnpm backup` before risky local work (a migration
that rewrites data, `pnpm infra:reset`) and `pnpm backup:rehearse` after changes to the schema tooling or to this folder.

## Deletions after a restore (V48)

A restore brings back whatever was deleted after the backup was made, and with it loses the marks that keep it deleted
([ADR 0007](../adr/0007-deletion-of-a-firm-and-of-a-client-group.md)). Before the restored system is opened to anybody:

1. Take the deletions completed after the time of the backup from outside the databases: the written confirmations sent to
   firms, and the last saved answer of `GET /v1/admin/firm-erasures?status=completed`. The same for deleted accounts
   (`user.deleted`).
2. Carry each out again. There is no command for it yet; it is a condition for switching `firm.data_erasure` on in an
   environment whose backups may be restored.

## What a real deployment changes (Y-items)

- **Managed PostgreSQL with snapshots and point-in-time recovery** (continuous WAL archiving to object storage; a restore to
  any second inside the retention window): RPO of seconds to minutes instead of the backup interval. Dumps remain as a second,
  logical copy that is independent of the platform and of the PostgreSQL major version.
- **Object storage with versioning, object lock and cross-region replication** instead of a mirror to disk; lifecycle rules
  for retention (Bulgarian filing records: keep as long as the retention rules in `skills/tax-law` require; deletion after
  erasure requests must also reach the backups, by expiry of the oldest backup within the promised period).
- **Backups in a separate account and region**, written by a role that cannot delete (ransomware and mistaken-deletion
  protection); encrypted with keys in a KMS that is backed up apart from the data; alerting when no backup arrived in time.
- **Scheduled rehearsals** (monthly, from a job, results into the monitoring) with the same verification as here; a rehearsal
  that nobody runs is the usual way a backup turns out unusable.
- **Per environment targets and roles**: each environment's own bucket and credentials; the rehearsal runs in a throwaway
  namespace, never in the environment that is backed up.
