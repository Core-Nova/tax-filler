# Chaos drills, December 2026: results (OP12)

The first live run of the three OP12 drills (kill an app pod, the database primary, NATS), on 2026-12-20 in the **dev**
environment. The owner decided the same day that drills run in dev and never in prod or staging; the tooling now refuses both
with no override. Method and the tooling: [chaos-drills.md](chaos-drills.md) and the runbook,
[section 10](runbook.md#10-chaos-drills-op12).

## Environment used

**Dev** (namespaces `taxfiller-dev` and `taxfiller-dev-data`, host `dev.taxfiller.localhost`), brought up by hand from the
checkout, not by Argo CD (the Argo CD apps `taxfiller-dev-*` point at an old Gitea revision and stay unsynced):

```sh
pnpm vm vm-k8s-env-secrets.sh dev            # namespaces and Secrets (values in the git-ignored deploy/k8s/overlays/dev/*.env)
pnpm vm chaos-drill.sh dev up                # the generated dev overlay, one replica of the drill set, every other workload at 0
pnpm vm chaos-drill.sh dev pod --deployment bff
pnpm vm chaos-drill.sh dev pod --deployment filing-service
pnpm vm chaos-drill.sh dev db
pnpm vm chaos-drill.sh dev nats
pnpm vm chaos-drill.sh dev down              # every workload of dev to 0, volumes kept
```

- Running: `postgres`, `redis`, `nats`, `mailpit` (data); `kong`, `bff`, `identity-service`, `filing-service`,
  `notification-service` (apps), one replica each. Everything else (other services, ClamAV, SeaweedFS, the bucket job) at 0.
- Why dev and not local-vm: the VM had 5.4 GB available before; the trimmed dev set used about 1.2 GB in its pods (1.8 GB of VM memory) and left 3.6 GB, so
  option (a) fitted and local-vm (which other sessions use for e2e runs) was left alone. Staging was not parked. Prod was not
  touched.
- Two workarounds were needed to get dev running from the current checkout (findings 1 and 2). Both live only in the generated
  `build/chaos-dev/kustomization.yaml` of `chaos-drill.sh up`, not in the committed overlays.
- Plain PostgreSQL (StatefulSet, one instance, no CloudNativePG), so "the primary" is `postgres-0`. NATS is one pod with
  JetStream on its volume.
- No Prometheus or Alertmanager in the cluster.
- After the drills dev was scaled to zero (`chaos-drill.sh dev down`; namespaces, Secrets and volumes kept) to give the memory
  back to the environments other work uses; `chaos-drill.sh dev up` brings it back in about 5 minutes.

## Drills

Times are from the deletion of the pod to the replacement being Ready (and, for the data stores, answering: `pg_isready`, the
JetStream monitoring endpoint). The ingress probe asked `/api/v1/health` and `/api/v1/flags` (alternating) every 0.5 s through
the ingress for the whole drill; a status below 500 counts as served.

| Drill                  | Expectation (written before)                                                                                                                                                       | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Recovery        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Pod: `bff` (1 replica) | With one replica, requests through the ingress fail until the new pod is Ready; under 90 s; no other pod restarts                                                                  | 2 of 61 probe requests failed (one 502 from Kong, one timeout), over about 3 s; the rest were served. No restarts elsewhere. Second run: 2 of 65, same codes                                                                                                                                                                                                                                                                                                                       | 7.5 s, 9.5 s    |
| Pod: `filing-service`  | The probe does not depend on it, so 0 failures; the pod back under 90 s; BFF keeps answering                                                                                       | 0 of 71 failed; `filing-service` was not Ready for 4 samples (about 8 s); BFF, Kong and identity unaffected; no restarts                                                                                                                                                                                                                                                                                                                                                           | 12.2 s, 12.1 s  |
| Database: `postgres-0` | One instance, so a full outage of the database for the restart; services stay up and reconnect through their pools without a restart; the volume keeps every database; under 120 s | `postgres-0` back and answering in 17.5 s (11.1 s in a first run). No app pod restarted and none went NotReady (readiness does not include the database). Hikari logged "failed to validate connection" for the dead connections and opened new ones; `/actuator/health` (which includes the database) was UP for all three Kotlin services afterwards. `flyway_schema_history` row counts of all 14 databases identical before and after (filing 10, identity 11, notification 2) | 17.5 s (11.1 s) |
| NATS: `nats-0`         | Clients reconnect without a restart; JetStream streams and consumers come back from the volume; an outbox-backed event written during the outage is published afterwards           | Back in 5.1 s; all 3 streams and 6 consumers back, backlog 0; no restarts, no pod NotReady. A sign-up sent while NATS was down: identity wrote the `user.registered` outbox row (1 unpublished), the relay's first attempt failed and the retry published it (outbox 0 unpublished, 1 retried; stream `IDENTITY` 0 to 1 message). **But** the sign-up answered HTTP 500 and the verification e-mail was never sent (finding 4)                                                     | 5.1 s           |

Result files (git-ignored, `key=value`): `packages/e2e/chaos-results/drills/20261220T1058*` to `20261220T1103*`, seven
files, written in the worktree the run used (not in the main checkout). `pnpm chaos:report` prints them as rows.

### What is recorded and what is not (review of 2026-12-20)

Recorded in the seven result files of `vm-chaos-drill.sh` (verdict PASS in each, `alert_check=monitoring not installed`):

| File (UTC)         | Drill                | Deleted pod                       | Recovery | Runner probe (failed of total)                |
| ------------------ | -------------------- | --------------------------------- | -------- | --------------------------------------------- |
| `20261220T105815Z` | pod (bff)            | `bff-bdfd5d6dd-72wsr`             | 7.5 s    | 2 of 18                                       |
| `20261220T105902Z` | pod (filing-service) | `filing-service-5c9656bb48-jkw99` | 12.2 s   | 0 of 33                                       |
| `20261220T105939Z` | db                   | `postgres-0`                      | 11.1 s   | n/a                                           |
| `20261220T110104Z` | db                   | `postgres-0`                      | 17.5 s   | n/a                                           |
| `20261220T110154Z` | nats                 | `nats-0`                          | 5.1 s    | n/a (3 streams, 6 consumers before and after) |
| `20261220T110310Z` | pod (bff)            | `bff-bdfd5d6dd-lxzg6`             | 9.5 s    | 3 of 22                                       |
| `20261220T110350Z` | pod (filing-service) | `filing-service-5c9656bb48-4svkf` | 12.1 s   | 0 of 33                                       |

**Not verified** (printed by `chaos-drill.sh` to the terminal only, or observed by hand, and not kept in any file): the
ingress-probe counts of the wrapper (61, 65 and 71 requests, the 502 and the timeout, the 3 s window), the readiness samples, the
restart counts, the `flyway_schema_history` counts, the `/actuator/health` answers, the Hikari, NATS and identity log lines, the
sign-up's HTTP 500, the outbox counts, the stream `IDENTITY` count, Mailpit receiving nothing, the memory figures and the
5-minute `up` time. The second bff run's own runner file records 3 failed requests, not 2. The NATS drill ran once. Keep the
wrapper's output next to the result files in the next run (OP20) so these become recorded.

## Alerts

Prometheus, Alertmanager, Uptime Kuma and GlitchTip are not installed (Y09 to Y13, OP01, OP02, OP04; owner-run), so **no alert
fired and none could**. Against the written rules in [`deploy/platform/monitoring/rules.yaml`](../../deploy/platform/monitoring/rules.yaml):

| Drill        | Rule that matches                                                                | Would it have fired?                                                                                           |
| ------------ | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Pod (bff)    | `TaxfillerServiceDown` (no available replica, `for: 5m`)                         | No: 8 s of zero available replicas, at most `pending` if a scrape fell inside                                  |
| Pod (filing) | `TaxfillerServiceDown`                                                           | No, same reason                                                                                                |
| Database     | `TaxfillerStatefulSetDown` (`for: 5m`); `TaxfillerHigh5xxRate` (5 %, `for: 10m`) | No: 17 s. A real outage of a few minutes would also not page: 5 min before the first, 10 min before the second |
| NATS         | `TaxfillerStatefulSetDown`                                                       | No: 5 s. Nothing watches the outbox (unpublished rows, relay failures) or JetStream consumer lag               |
| Any          | `TaxfillerPodRestartingOften` (3 restarts in 30 min)                             | No: no container restarted in any drill                                                                        |

The signals a monitoring stack would need are there: the readiness changes of the killed pods (sampled by the drill every 2 s),
restart counts (unchanged), the probe's 502 and timeout, the services' warnings (`Failed to validate connection`, NATS
`Connection refused`, `outbox event not published ... attempts=1`, `verification email not published`). None of them reaches a
person today.

## Findings

Evidence: finding 1 is confirmed in the repository (the look-ahead is in `deploy/k8s/base/apps/kong/kong.yml` and the dev
overlay, the image is `kong:3.8.0`), but Kong's refusal itself was not kept. Findings 2, 4 and 5 rest on terminal output and log
lines that were not kept (**not verified**, see above); finding 3's times are in the result files.

1. **Kong does not start on the current checkout.** `deploy/k8s/base/apps/kong/kong.yml` (and every generated overlay) has the
   route `webhook-mail` with the path `~/webhooks/mail/(?!delivery-events$)(?<token>...)$`. Kong 3.8's router has no
   look-around and refuses the whole declarative config, so Kong crash-loops. The running `taxfiller` Kong pod predates the
   change (AX08 leftover) and prod and staging are synced from an older Gitea commit; the next apply of the current checkout to
   any of them would take its gateway down. The drill's copy drops the look-ahead.
2. **The `:dev` images predate the per-service NATS users (P06a).** The overlays configure NATS with one user per service, but
   the images in the registry connect without a user, so every service failed with `AuthenticationException` and the BFF with
   `AuthorizationError`. The drill ran NATS as local-vm does (JetStream, no users; `CHAOS_NATS_AUTH=off`). A rebuild of the
   images would fix it, but `:dev` is shared with local-vm, so that was not done here.
3. **Recovery is fast and needs no restarts.** Pod 8 to 12 s, PostgreSQL 11 to 18 s, NATS 5 s; no container restarted in any
   drill; the JDBC pools and all three NATS clients reconnected by themselves. The static findings of
   [chaos-drills.md](chaos-drills.md) (readiness probes everywhere, unlimited NATS reconnects) hold live.
4. **A sign-up during a NATS outage fails for the person and loses the verification e-mail.** The account and its outbox event are
   committed, but the verification e-mail command is published directly (not through the outbox). Its publish blocks on the NATS
   connect timeout, the BFF's call to identity times out first and answers 500, and the e-mail is never sent (`EmailCommandSender`
   logs "verification email not published"; Mailpit received nothing). The person sees an error, retries, and the address is
   already taken. Outbox-backed events (`user.registered`) were not lost.
5. **Readiness does not include the database or NATS.** No pod went NotReady during the database or NATS outage (Spring's default
   readiness group). That avoids a cascade, but the ingress keeps sending requests that need the database to pods that cannot
   serve them, and the request probe of the drill (health, flags) does not touch the database, so the user-facing error rate of a
   database outage was not measured.
6. **With one replica a pod kill is a user-visible outage** (2 failed requests, about 3 s, a 502 from Kong). Dev and local-vm run
   one replica of everything; prod runs 2 of the BFF, which this drill did not and will not test (owner decision).
7. **No alert reaches a person**, and the written rules would not catch these drills even if installed: the `for:` windows are 5
   and 10 minutes, and there is no rule for outbox backlog, relay failures, JetStream consumer lag or failed NATS connections.
8. **Tooling gaps found and fixed in this run:** the CA file is git-ignored and missing in a fresh worktree (the drill now takes the
   public CA certificate from the environment's TLS secret); the PostgreSQL init on a fresh volume races the image's temporary
   server (retried).

## Proposed follow-up to-dos

- [ ] OP16. Fix the Kong `webhook-mail` route for Kong 3.8: no look-ahead (a separate, higher-priority route for
      `/webhooks/mail/delivery-events` that answers 404, or `regex_priority`), a test that loads `kong.yml` in a real Kong
      (`kong config parse`), then drop the workaround in `scripts/chaos-drill.sh`.
- [ ] OP17. Rebuild and push the `:dev` images from the current checkout (at least identity, filing, notification, BFF) so the
      services send their NATS user, then run the NATS drill again with `CHAOS_NATS_AUTH=on` and remove the switch.
- [ ] OP18. Send the verification e-mail command through the identity outbox (or publish it after the commit, without blocking the
      request), and make the BFF's sign-up answer the account state rather than 500 when only the e-mail failed; repeat the NATS
      drill and expect HTTP 202 and one message in Mailpit.
- [ ] OP19. Alerts for the messaging path: outbox rows unpublished for more than 5 minutes, relay failures, JetStream consumer lag
      and NATS client disconnects (metrics from `libs/messaging`, rules in `deploy/platform/monitoring/rules.yaml`), and a
      synthetic check that touches the database through the BFF; take the `for:` windows of the availability rules to 2 minutes
      for the data stores.
- [ ] OP20. Repeat the three drills in dev once Prometheus and Alertmanager are installed (after Y09 to Y13, OP04), with a fault
      held past the `for:` window (6 minutes) to prove that an alert fires, reaches a person and resolves.

## Assumptions

- Drills ran in dev with a trimmed set of services; the results hold for those services, not for the ones left at 0.
- The CA certificate in the TLS secret of `taxfiller-dev` is the same public local CA as `deploy/k8s/local-ca.crt`.
- The test sign-up used a generated `example.test` address and a random password; it is a dev-only test account and holds no
  personal data.
