# CloudNativePG for prod (Y09)

The production PostgreSQL of tax-filler as a CloudNativePG cluster: a primary and one streaming replica, the WAL archive
and a nightly base backup to SeaweedFS, one database and one role per service. **Written and checked offline, not
installed** (owner-run, like Kyverno and the monitoring stack). Procedures, commands and what the setup does not protect:
[runbook section 7](../../../docs/operations/runbook.md).

## Pieces

| What                                                                               | Where                                                                             | Applied by                                            |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Operator (chart `cloudnative-pg` 0.29.2, app 1.30.2)                               | `operator-values.yaml`, namespace `cnpg-system` (`namespace.yaml`)                | `pnpm vm vm-k8s-cnpg.sh` (owner)                      |
| Barman Cloud plugin (chart 0.9.0, app v0.16.0)                                     | `plugin-values.yaml`, same namespace                                              | `pnpm vm vm-k8s-cnpg.sh` (owner)                      |
| Secrets `pg-role-<service>`, `pg-backup-s3`                                        | made from the existing `data-credentials` Secrets; never in git                   | `pnpm vm vm-k8s-cnpg.sh` (owner)                      |
| PodMonitors and alert rules                                                        | `monitoring/` (needs the Y12 CRDs)                                                | `pnpm vm vm-k8s-cnpg.sh` (owner)                      |
| Cluster `pg`, Databases, ObjectStore, ScheduledBackup, bucket Job, NetworkPolicies | `deploy/k8s/base/data-cnpg/`, listed by `overlays/prod/data` (generated)          | Argo CD, `taxfiller-prod-data` (needs the CRDs first) |
| Throwaway restore cluster                                                          | `restore-test.yaml` (template, in no kustomization)                               | `pnpm vm vm-cnpg-ops.sh restore-test`                 |
| Data move, failover and backup commands                                            | `scripts/vm-cnpg-migrate.sh`, `scripts/vm-cnpg-ops.sh`, `scripts/lib/cnpg-lib.sh` | owner                                                 |

Why the cluster is in the environment overlay but the operator is not: Argo CD may only touch the six `taxfiller-*`
namespaces (project `taxfiller`), and CRDs, operators and their Certificates are platform pieces installed by a script, the
same split as Kyverno and Gitea. The data Application never prunes, so removing the cluster from git never deletes it.

## Switching the services over

The committed state keeps every service on the old `postgres` StatefulSet. Two flags in the prod entry of
`scripts/k8s-gen-overlays.mjs` (`cnpg`), each followed by `pnpm k8s:gen` and `pnpm k8s:render`:

- `cutover: true`: every service's database URL (and document-service's libpq string) names `pg-rw.taxfiller-prod-data.svc`.
  Set it only after the data is copied (runbook 7.7 to 7.8): prod syncs automatically, and a service that starts on the
  empty cluster would create empty schemas next to the real data.
- `retireOldPostgres: true`: the overlay stops rendering the old StatefulSet, Service and init ConfigMap (the volume stays).
  Set it after the rollback period.

## Sizing (VM with 15 GB, `pnpm k8s:mem` before installing)

Instance: 100m CPU and 384 Mi requested, 768 Mi limit, plus the plugin sidecar (64 Mi requested, 256 Mi limit); two instances,
5 Gi each on `local-path`. Operator 96 Mi requested, plugin 64 Mi requested (limits 256 Mi and 192 Mi). About 1.2 GB requested
in all, less than the 2 GB the Y12 monitoring stack asks for. The prod data quota was raised for it (`dataQuota` in the
generator): 3 Gi memory requested, 8 Gi limit, 28 Gi storage, 10 volumes, 16 pods.

`local-path` volumes live on one node: both instances share the VM and its disk (see runbook 7.1, "What this does not
protect"). The WAL archive and base backups go to the SeaweedFS of the same namespace (bucket `pg-backups`, retention 30
days), which uses the same disk: copy them off the machine (`pnpm backup` mirrors every bucket).

## Checks

```bash
node --test scripts/cnpg.test.mjs      # layout parity, manifests, cutover switch, pins, Kyverno image list (pnpm cnpg:test)
pnpm k8s:gen -- --check && pnpm k8s:render -- prod
pnpm k8s:policy:test                   # includes tests/cnpg: the pod the operator creates against the policies
pnpm vm vm-cnpg-check.sh               # helm template of both charts, kubeconform with CRD schemas, promtool, Kyverno CLI (pnpm cnpg:check)
```
