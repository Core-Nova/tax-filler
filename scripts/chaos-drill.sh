#!/usr/bin/env bash
set -euo pipefail
# OP12 chaos drills in a NON-production environment (owner decision 2026-12-20: dev, never prod or staging).
# Runs on the Linux host (pnpm vm chaos-drill.sh ...; see scripts/lib/linux-host.mjs):
#   pnpm vm chaos-drill.sh dev up                  apply the dev overlay from this checkout, one replica of the drill set only
#   pnpm vm chaos-drill.sh dev pod [--deployment filing-service] [--dry-run]
#   pnpm vm chaos-drill.sh dev db  [--dry-run]
#   pnpm vm chaos-drill.sh dev nats [--dry-run]
#   pnpm vm chaos-drill.sh dev status              pods, restarts and readiness of both namespaces
#   pnpm vm chaos-drill.sh dev down                scale every workload of dev to zero (volumes and data are kept)
# <env> is dev (namespaces taxfiller-dev and taxfiller-dev-data) or local-vm (taxfiller, taxfiller-data; no up/down,
# scripts/vm-k8s-apps.sh owns it). prod and staging are REFUSED before anything else runs, also for a dry run.
# A drill wraps scripts/vm-chaos-drill.sh (the kill, the recovery timer and the JetStream checks) and adds:
#   - a probe through the ingress every 0.5 s on /api/v1/health and /api/v1/flags (alternating), written with timestamps,
#     summarised as requests, failures and the failure window;
#   - container restart counts of both namespaces before and after: a service that had to restart to reconnect shows here;
#   - db: the row count of flyway_schema_history in every service database before and after (the volume survived);
#   - nats: one sign-up through the ingress while NATS is down, then the identity outbox (rows still unpublished) and the
#     stream message counts, to show that an outbox-backed event is published after NATS returns. The sign-up uses ONE
#     fixed drill account per environment (chaos-drill-<env>@example.test; identity has no account deletion a script can
#     use without a signed-in session, so the account is reused instead of a new one per run) and a random password that
#     is sent on stdin, never on a command line; neither is printed or written. Only the first run in an environment
#     creates the account and its user.registered outbox row; later runs re-register it (a new verification link only).
# Evidence: everything a live drill measures is also written to
#   packages/e2e/chaos-results/drills/<UTC time>-<drill>-<namespace>.evidence.log
# beside the result file of vm-chaos-drill.sh (same time stamp, passed with --stamp): probe samples and counts by status
# code, the failure window, readiness samples, restarts before and after, data checks, service health, counts of known
# log lines, memory. Counts, names and status codes only (no addresses, passwords, tokens or log text). `up` writes
# <time>-up-<namespace>.evidence.log (time taken, memory). A dry run writes nothing.
# Environment: CHAOS_APPS (Deployments kept at one replica by up), CHAOS_DATA (data StatefulSets kept), KUBECONFIG, REPO;
# for tests: CHAOS_OUTDIR (evidence folder), CHAOS_STAMP (the time stamp), CHAOS_RUNNER (the runner script).
# Exit: 0 pass, 1 a check failed, 2 refused or bad usage, 4 environment or target missing.
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
export REPO LC_ALL=C
CA="${CHAOS_CA:-$REPO/deploy/k8s/local-ca.crt}"
KEEP_APPS="${CHAOS_APPS:-kong bff identity-service filing-service notification-service}"
KEEP_DATA="${CHAOS_DATA:-postgres redis nats mailpit}"
OUTDIR="${CHAOS_OUTDIR:-$REPO/packages/e2e/chaos-results/drills}"
RUNNER="${CHAOS_RUNNER:-$REPO/scripts/vm-chaos-drill.sh}"
PROBE_PATHS=(/api/v1/health /api/v1/flags)
# log lines counted per Deployment over the drill (the count only; the lines are not kept)
LOG_SIGNALS=("Failed to validate connection" "Connection refused" "outbox event not published"
  "verification email not published" "AuthenticationException" "AuthorizationError")
PROBE_FILE=""
PROBE_PID=""
READY_FILE=""
READY_PID=""
CA_TMP=""
EVIDENCE=""
STAMP=""
ROWS_BEFORE=""
STREAMS_BEFORE=""
OUTBOX_BEFORE=""
OUTBOX_DURING=""
OUTBOX_AFTER=""
SIGNUP_CODE=""
FAILED=0

say() { echo "$(date -u +%FT%TZ) chaos: $*"; }
usage() {
  echo "usage: chaos-drill.sh dev|local-vm up|down|status|pod|db|nats [options of vm-chaos-drill.sh]" >&2
  exit 2
}

ENV_NAME="${1:-}"
ACTION="${2:-}"
[ $# -ge 2 ] || usage
shift 2

# ---- environment guard: nothing below runs before this passes -----------------------------------------------------
case "$ENV_NAME" in
dev)
  NS=taxfiller-dev
  HOST=dev.taxfiller.localhost
  ;;
local-vm)
  NS=taxfiller
  HOST=taxfiller.localhost
  ;;
*prod* | *staging*)
  echo "refused: chaos drills never run in prod or staging (owner decision 2026-12-20); use dev" >&2
  exit 2
  ;;
*)
  echo "refused: environment '$ENV_NAME' is not a chaos target (dev, local-vm)" >&2
  exit 2
  ;;
esac
DATA_NS="$NS-data"
case "$ACTION" in up | down | status | pod | db | nats) ;; *) usage ;; esac

# ---- evidence file ---------------------------------------------------------------------------------------------------
# picks the time stamp and the evidence file of this run (the runner names its result file with the same stamp)
open_evidence() {
  STAMP="${CHAOS_STAMP:-$(date -u +%Y%m%dT%H%M%SZ)}"
  [[ "$STAMP" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || usage
  EVIDENCE="$OUTDIR/$STAMP-$1-$NS.evidence.log"
  mkdir -p "$OUTDIR"
}

# appends a titled section (body on stdin) to the evidence file
evidence() {
  [ -n "$EVIDENCE" ] || return 0
  {
    echo "## $1 (chaos-drill.sh, $(date -u +%FT%TZ))"
    cat
    echo
  } >>"$EVIDENCE"
}

# app and data pods with their memory (kubectl top; needs metrics-server) and the memory the Linux host has left
memory_evidence() {
  {
    kubectl top pods -n "$NS" --no-headers 2>/dev/null || echo "kubectl top unavailable for $NS"
    kubectl top pods -n "$DATA_NS" --no-headers 2>/dev/null || echo "kubectl top unavailable for $DATA_NS"
    awk '/^MemAvailable:/ { a = $2 } /^MemFree:/ { f = $2 }
      END { printf "host memory available: %d MB\n", (a ? a : f) / 1024 }' /proc/meminfo 2>/dev/null || true
  } | evidence "memory $1 (pod cpu memory)"
}

# ---- up / down / status ----------------------------------------------------------------------------------------------
require_dev() {
  [ "$ENV_NAME" = dev ] || {
    echo "refused: '$ACTION' is for dev only; local-vm is applied by scripts/vm-k8s-apps.sh" >&2
    exit 2
  }
}

# "Kind name" of every Deployment and StatefulSet the dev overlay renders
workload_names() {
  kubectl kustomize "$REPO/deploy/k8s/overlays/dev" |
    awk '/^kind: (Deployment|StatefulSet)$/ { k = $2; next } k && /^  name: / { print $2; k = "" } /^---/ { k = "" }'
}

# writes build/chaos-dev/kustomization.yaml: the dev overlay with every workload outside the drill set at zero replicas
write_trimmed_overlay() {
  local dir="$1" name count keep=" $KEEP_APPS $KEEP_DATA "
  mkdir -p "$dir"
  {
    echo "# Generated by scripts/chaos-drill.sh up (OP12); not committed."
    echo "apiVersion: kustomize.config.k8s.io/v1beta1"
    echo "kind: Kustomization"
    echo "resources: [../../deploy/k8s/overlays/dev]"
    echo "patches:"
    echo "  - patch: '{\"apiVersion\":\"batch/v1\",\"kind\":\"Job\",\"metadata\":{\"name\":\"seaweedfs-buckets\",\"namespace\":\"$DATA_NS\"},\"\$patch\":\"delete\"}'"
    # Finding of the 2026-12-20 run: the :dev images in the registry predate the per-service NATS users (P06a) and connect
    # without a user, which the generated nats.conf refuses. CHAOS_NATS_AUTH=off (the default while that holds) starts
    # NATS as local-vm does (JetStream, no users) so the drill measures reconnects, not an authentication failure.
    if [ "${CHAOS_NATS_AUTH:-off}" = off ]; then
      echo "  - target: { kind: StatefulSet, name: nats }"
      echo "    patch: '[{\"op\":\"replace\",\"path\":\"/spec/template/spec/containers/0/args\",\"value\":[\"-js\",\"-sd\",\"/data\",\"-m\",\"8222\"]}]'"
    fi
    # Finding of the 2026-12-20 run: Kong 3.8 rejects the look-ahead in the webhook-mail route of kong.yml (the
    # expressions router has no look-around), so Kong crash-loops on the current checkout. The drill copy drops the
    # look-ahead (delivery-events then also matches webhook-mail; nothing in a drill posts there). Remove once fixed.
    if grep -q '(?!delivery-events\$)' "$REPO/deploy/k8s/overlays/dev/apps/kong.yml"; then
      sed 's/(?!delivery-events\$)//' "$REPO/deploy/k8s/overlays/dev/apps/kong.yml" >"$dir/kong.yml"
      echo "configMapGenerator:"
      echo "  - { name: kong-declarative-config, namespace: $NS, behavior: replace, files: [kong.yml] }"
    fi
    echo "replicas:"
    while read -r name; do
      count=0
      case "$keep" in *" $name "*) count=1 ;; esac
      echo "  - { name: $name, count: $count }"
    done < <(workload_names | sort -u)
  } >"$dir/kustomization.yaml"
}

run_db_init() {
  kubectl -n "$DATA_NS" get configmap postgres-init -o jsonpath='{.data.01-service-databases\.sh}' |
    kubectl -n "$DATA_NS" exec -i postgres-0 -c postgres -- sh >/dev/null 2>&1
}

do_up() {
  require_dev
  local dir="$REPO/build/chaos-dev" s t0
  t0="$(date +%s)"
  for s in data-credentials app-credentials nats-credentials; do
    kubectl -n "$NS" get secret "$s" >/dev/null 2>&1 || {
      say "secret $NS/$s is missing: run pnpm vm vm-k8s-env-secrets.sh dev first"
      exit 4
    }
  done
  write_trimmed_overlay "$dir"
  say "applying the dev overlay (kept: $KEEP_DATA | $KEEP_APPS; every other workload at 0)"
  kubectl apply -k "$dir" >/dev/null
  kubectl -n "$DATA_NS" rollout status statefulset/postgres --timeout=300s
  # on a fresh volume the image's temporary init server stops right after the readiness probe first passes: retry
  for s in 1 2 3 4 5 6 7 8 9 10; do
    if run_db_init; then break; fi
    [ "$s" -lt 10 ] || exit 1
    sleep 3
  done
  for s in $KEEP_DATA; do kubectl -n "$DATA_NS" rollout status "statefulset/$s" --timeout=300s; done
  for s in $KEEP_APPS; do kubectl -n "$NS" rollout status "deploy/$s" --timeout=400s; done
  open_evidence up
  printf 'kept: %s | %s (every other workload at 0)\nup took %d s (apply to every kept workload rolled out)\n' \
    "$KEEP_DATA" "$KEEP_APPS" "$(($(date +%s) - t0))" | evidence "up"
  memory_evidence "after up"
  say "evidence file $EVIDENCE"
  do_status
}

do_down() {
  require_dev
  local ns
  for ns in "$NS" "$DATA_NS"; do
    # a namespace without any StatefulSet (the app one) makes kubectl scale fail with "no objects": only scale what exists
    [ -z "$(kubectl -n "$ns" get deploy -o name)" ] || kubectl -n "$ns" scale deploy --all --replicas=0 >/dev/null
    [ -z "$(kubectl -n "$ns" get statefulset -o name)" ] || kubectl -n "$ns" scale statefulset --all --replicas=0 >/dev/null
  done
  say "every Deployment and StatefulSet in $NS and $DATA_NS is at 0 replicas (PVCs kept)"
}

do_status() {
  kubectl get ns "$NS" "$DATA_NS" >/dev/null 2>&1 || {
    say "namespace $NS or $DATA_NS does not exist"
    exit 4
  }
  kubectl -n "$NS" get pods -o wide
  kubectl -n "$DATA_NS" get pods -o wide
}

# ---- probe, restarts, database and outbox checks ---------------------------------------------------------------------
probe_loop() {
  local ip="$1" i=0 path code
  while :; do
    path="${PROBE_PATHS[$((i % ${#PROBE_PATHS[@]}))]}"
    code="$(curl -s -o /dev/null -m 2 -w '%{http_code}' --cacert "$CA" --resolve "$HOST:443:$ip" "https://$HOST$path" || true)"
    echo "$(date +%s.%N | cut -c1-14) $path ${code:-000}" >>"$PROBE_FILE"
    i=$((i + 1))
    sleep 0.5
  done
}

# every 2 s: the app pods that are not Ready (a service whose readiness includes the killed dependency shows here), as
# "epoch pod" lines; a sample where every pod was Ready is one "epoch -" line
ready_loop() {
  local t
  while :; do
    t="$(date +%s.%N | cut -c1-14)"
    kubectl -n "$NS" get pods --no-headers 2>/dev/null |
      awk -v t="$t" '{ split($2, r, "/"); if (r[1] != r[2]) { print t, $1; n++ } } END { if (!n) print t, "-" }' >>"$READY_FILE" || true
    sleep 2
  done
}

# the Deployments (pod name without the two hash parts) that were not Ready at some sample
ready_summary() {
  if [ -z "$READY_FILE" ] || ! awk '$2 != "-" { found = 1 } END { exit !found }' "$READY_FILE"; then
    echo none
    return 0
  fi
  awk '$2 != "-" { print $2 }' "$READY_FILE" | sed -E 's/-[a-z0-9]{8,10}-[a-z0-9]{5}$//' | sort | uniq -c |
    awk '{ printf "%s (%d samples) ", $2, $1 }'
  echo
}

ready_evidence() {
  [ -n "$READY_FILE" ] || {
    echo "skipped: no ingress address" | evidence "readiness samples"
    return 0
  }
  {
    echo "samples (every 2 s, namespace $NS): $(awk '{ print $1 }' "$READY_FILE" | sort -u | wc -l | tr -d ' ')"
    echo "not Ready at some sample: $(ready_summary)"
    echo "samples (epoch seconds, pod not Ready or - for all Ready):"
    cat "$READY_FILE"
  } | evidence "readiness samples"
}

# the local CA is git-ignored and absent in a fresh worktree: take the public CA certificate cert-manager put in the
# environment's TLS secret instead (exported, so vm-chaos-drill.sh uses the same file)
ensure_ca() {
  [ ! -s "$CA" ] || return 0
  CA="$(mktemp)"
  kubectl -n "$NS" get secret taxfiller-tls -o jsonpath='{.data.ca\.crt}' | base64 -d >"$CA" || true
  export CHAOS_CA="$CA"
  CA_TMP="$CA"
}

start_probe() {
  local ip
  ip="$(kubectl -n ingress-nginx get svc ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null || true)"
  [ -n "$ip" ] || {
    say "no ingress address: probe skipped"
    return 0
  }
  READY_FILE="$(mktemp)"
  ready_loop &
  READY_PID=$!
  PROBE_FILE="$(mktemp)"
  probe_loop "$ip" &
  PROBE_PID=$!
  sleep 3
}

# "requests failed first_fail_s last_fail_s" of the probe file (seconds relative to the first request; 2xx-4xx served)
probe_summary() {
  [ -n "$PROBE_FILE" ] || {
    echo "skipped"
    return 0
  }
  awk 'NR == 1 { t0 = $1 } { n++ } $3 !~ /^[1-4][0-9][0-9]$/ { if (!f++) a = $1 - t0; c[$3]++; b = $1 - t0 }
       END { printf "requests=%d failed=%d window_s=%.1f..%.1f codes=", n, f, a, b; for (k in c) printf "%s:%d,", k, c[k]; print "" }' "$PROBE_FILE"
}

# the probe in the evidence file: counts by path and status code, the failure window, every sample
probe_evidence() {
  [ -n "$PROBE_FILE" ] || {
    echo "skipped: no ingress address" | evidence "ingress probe"
    return 0
  }
  {
    echo "host $HOST, paths ${PROBE_PATHS[*]} alternating every 0.5 s; a status of 100 to 499 counts as served"
    echo "summary: $(probe_summary)"
    awk '{ c[$3]++; p[$2 " " $3]++ } END { for (k in c) print "status " k ": " c[k]; for (k in p) print "path " k ": " p[k] }' "$PROBE_FILE" | sort
    awk '$3 !~ /^[1-4][0-9][0-9]$/ { if (!n++) a = $1; b = $1 }
      END { if (n) printf "failure window: epoch %s to %s (%.1f s)\n", a, b, b - a; else print "failure window: none" }' "$PROBE_FILE"
    echo "samples (epoch seconds, path, status):"
    cat "$PROBE_FILE"
  } | evidence "ingress probe"
}

stop_probe() {
  if [ -n "$PROBE_PID" ]; then
    kill "$PROBE_PID" 2>/dev/null || true
    wait "$PROBE_PID" 2>/dev/null || true
    PROBE_PID=""
  fi
  if [ -n "$READY_PID" ]; then
    kill "$READY_PID" 2>/dev/null || true
    wait "$READY_PID" 2>/dev/null || true
    READY_PID=""
  fi
  return 0
}
cleanup() {
  stop_probe
  [ -z "$PROBE_FILE" ] || rm -f "$PROBE_FILE"
  [ -z "$READY_FILE" ] || rm -f "$READY_FILE"
  [ -z "$CA_TMP" ] || rm -f "$CA_TMP"
}
trap cleanup EXIT

# "namespace/deployment-or-sts restarts" per pod owner (pod names change on a kill, owners do not)
restarts() {
  local ns
  for ns in "$NS" "$DATA_NS"; do
    kubectl -n "$ns" get pods -o jsonpath='{range .items[*]}{.metadata.labels.app}{" "}{range .status.containerStatuses[*]}{.restartCount}{" "}{end}{"\n"}{end}' |
      awk -v ns="$ns" 'NF { s = 0; for (i = 2; i <= NF; i++) s += $i; r[$1] += s } END { for (k in r) print ns "/" k, r[k] }'
  done | sort
}

# "database rows" of flyway_schema_history in every service database (read-only)
db_rows() {
  kubectl -n "$DATA_NS" exec postgres-0 -c postgres -- sh -c '
    for d in $(psql -U "$POSTGRES_USER" -d postgres -tAc "select datname from pg_database where not datistemplate and datname <> current_database() order by 1"); do
      n=$(psql -U "$POSTGRES_USER" -d "$d" -tAc "select count(*) from flyway_schema_history" 2>/dev/null || echo none)
      echo "$d $n"
    done' 2>/dev/null || true
}

# "service=status" of /actuator/health of every running Kotlin service, through the API server (DB and NATS included
# where the service puts them in its health; the answer after a drill shows the service reconnected without a restart)
service_health() {
  local d port st
  for d in $KEEP_APPS; do
    case "$d" in kong | bff) continue ;; esac
    port="$(kubectl -n "$NS" get svc "$d" -o jsonpath='{.spec.ports[0].port}' 2>/dev/null || true)"
    [ -n "$port" ] || continue
    st="$(kubectl get --raw "/api/v1/namespaces/$NS/services/$d:$port/proxy/actuator/health" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("status"))' 2>/dev/null || echo unreachable)"
    printf '%s=%s ' "$d" "$st"
  done
  echo
}

# "unpublished=N retried=N" of the identity outbox (read-only, counts only)
outbox_state() {
  kubectl -n "$DATA_NS" exec postgres-0 -c postgres -- sh -c \
    'psql -U "$POSTGRES_USER" -d identity -tA -F" " -c "select count(*) filter (where published_at is null), count(*) filter (where attempts > 0) from outbox_event"' 2>/dev/null |
    awk 'NF == 2 { print "unpublished=" $1 " retried=" $2 }'
}

# total messages per JetStream stream: "STREAM count" lines
stream_counts() {
  kubectl get --raw "/api/v1/namespaces/$DATA_NS/services/nats:8222/proxy/jsz?accounts=true&streams=true" 2>/dev/null |
    python3 -c 'import json,sys
for a in json.load(sys.stdin).get("account_details") or []:
    for s in a.get("stream_detail") or []:
        print(s["name"], s.get("state", {}).get("messages", 0))' 2>/dev/null | sort || true
}

# messages Mailpit of the data namespace holds (the count only; addresses and contents are not read out)
mailpit_total() {
  kubectl get --raw "/api/v1/namespaces/$DATA_NS/services/mailpit:8025/proxy/api/v1/messages?limit=1" 2>/dev/null |
    python3 -c 'import json,sys; print(json.load(sys.stdin).get("total"))' 2>/dev/null || echo unknown
}

# the one fixed drill account of this environment (identity offers no deletion a script can use without a signed-in
# session, so the account is reused instead of a new one per run); never printed or written to the evidence file
drill_account() { echo "chaos-drill-$ENV_NAME@example.test"; }

# one sign-up through the ingress (the first in an environment fires identity user.registered through the outbox; a
# repeat only asks for a new verification link); the body goes on stdin, not on the command line; prints the status only
sign_up() {
  local ip
  ip="$(kubectl -n ingress-nginx get svc ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].ip}')"
  printf '{"email":"%s","password":"%sAa1!","acceptTerms":true}' "$(drill_account)" "$(openssl rand -hex 16)" |
    curl -s -o /dev/null -m 20 -w '%{http_code}' --cacert "$CA" --resolve "$HOST:443:$ip" \
      -H 'content-type: application/json' -X POST --data-binary @- "https://$HOST/api/v1/auth/register" || echo 000
}

# waits until nats-0 of the data namespace is gone or not Ready (the kill took effect), at most 30 s
wait_nats_down() {
  local i
  for i in $(seq 1 60); do
    [ "$(kubectl -n "$DATA_NS" get pod nats-0 -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null || true)" = True ] || return 0
    [ "$i" -lt 60 ] && sleep 0.5
  done
  return 1
}

# "count" of the Deployment's log lines since $1 that contain each of LOG_SIGNALS (counts only, the lines are not kept)
log_signals() {
  local d logs p n
  for d in $KEEP_APPS; do
    logs="$(kubectl -n "$NS" logs "deploy/$d" --all-containers --since-time="$1" 2>/dev/null || true)"
    for p in "${LOG_SIGNALS[@]}"; do
      n="$(grep -cF -- "$p" <<<"$logs" || true)"
      echo "$d \"$p\": ${n:-0}"
    done
  done
}

# ---- one drill -------------------------------------------------------------------------------------------------------
report_restarts() {
  local before="$1" after="$2" changed
  changed="$(join -a2 -e 0 -o 0,1.2,2.2 "$before" "$after" | awk '$3 > $2 { print $1 " +" $3 - $2 }' | tr '\n' ' ')"
  say "container restarts during the drill: ${changed:-none}"
  {
    echo "changed during the drill: ${changed:-none}"
    echo "after (namespace/app restarts):"
    cat "$after"
  } | evidence "container restarts after"
  if [ -n "$changed" ]; then FAILED=1; fi
}

run_nats_event() {
  if wait_nats_down; then
    SIGNUP_CODE="$(sign_up)"
    OUTBOX_DURING="$(outbox_state)"
    say "sign-up while NATS is down: HTTP $SIGNUP_CODE; identity outbox now: $OUTBOX_DURING"
  else
    say "NATS did not go down within 30 s: sign-up skipped"
  fi
}

check_nats_event() {
  local i state
  for i in $(seq 1 30); do
    state="$(outbox_state)"
    [ "$state" != "${state#unpublished=0 }" ] && break
    [ "$i" -lt 30 ] && sleep 2
  done
  OUTBOX_AFTER="$state"
  say "identity outbox after recovery: $state"
  case "$state" in unpublished=0*) ;; *) FAILED=1 ;; esac
}

# yes when the sign-up during the outage added an unpublished outbox row (a new account), else why not
registered_written() {
  local a b
  a="$(sed -nE 's/^unpublished=([0-9]+).*/\1/p' <<<"$OUTBOX_BEFORE")"
  b="$(sed -nE 's/^unpublished=([0-9]+).*/\1/p' <<<"$OUTBOX_DURING")"
  if [ -n "$a" ] && [ -n "$b" ] && [ "$b" -gt "$a" ]; then
    echo "yes (the drill account was new: its user.registered row waited in the outbox)"
  else
    echo "no (the drill account existed already: a repeat sign-up writes no user.registered row, the outbox check then shows only that nothing is stuck)"
  fi
}

# the data the drill must not change or must deliver, before the fault (db: flyway rows; nats: outbox, streams, Mailpit)
drill_before() {
  case "$ACTION" in
  db)
    ROWS_BEFORE="$(db_rows)"
    printf '%s\n' "$ROWS_BEFORE" | evidence "flyway_schema_history rows before (database rows)"
    ;;
  nats)
    STREAMS_BEFORE="$(stream_counts)"
    OUTBOX_BEFORE="$(outbox_state)"
    say "identity outbox before: $OUTBOX_BEFORE"
    printf 'identity outbox: %s\nmailpit messages: %s\nstream messages (stream count):\n%s\n' \
      "$OUTBOX_BEFORE" "$(mailpit_total)" "$STREAMS_BEFORE" | evidence "before (nats)"
    ;;
  esac
}

db_after() {
  local rows_after verdict=unchanged
  rows_after="$(db_rows)"
  if [ -n "$rows_after" ] && [ "$ROWS_BEFORE" = "$rows_after" ]; then
    say "database contents: flyway history of $(echo "$rows_after" | wc -l) databases unchanged ($(echo "$rows_after" | tr '\n' ' '))"
  else
    say "database contents CHANGED: before [$ROWS_BEFORE] after [$rows_after]"
    verdict=CHANGED
    FAILED=1
  fi
  printf 'verdict: %s\nafter (database rows):\n%s\n' "$verdict" "$rows_after" | evidence "flyway_schema_history rows after"
}

nats_after() {
  local streams_after
  check_nats_event
  streams_after="$(stream_counts)"
  say "stream messages before: $(echo "$STREAMS_BEFORE" | tr '\n' ' ')"
  say "stream messages after:  $(echo "$streams_after" | tr '\n' ' ')"
  {
    echo "account: the fixed drill account of $ENV_NAME (address and password are not recorded)"
    echo "sign-up while NATS was down: HTTP ${SIGNUP_CODE:-not sent (NATS did not go down)}"
    echo "identity outbox before: $OUTBOX_BEFORE; after the sign-up: ${OUTBOX_DURING:-n/a}; after recovery: $OUTBOX_AFTER"
    echo "user.registered written during the outage: $(registered_written)"
    echo "mailpit messages after: $(mailpit_total)"
    echo "stream messages after (stream count):"
    echo "$streams_after"
  } | evidence "nats: sign-up, outbox, streams, mail"
}

# what the wrapper measures after the runner: probe, readiness, restarts, data checks, health, logs, memory
drill_after() {
  local before="$1" after="$2" since="$3" health not_ready
  stop_probe
  say "ingress probe ($HOST ${PROBE_PATHS[*]}): $(probe_summary)"
  probe_evidence
  say "app pods not Ready at some point (sampled every 2 s): $(ready_summary)"
  ready_evidence
  restarts >"$after"
  report_restarts "$before" "$after"
  if [ "$ACTION" = db ]; then db_after; fi
  if [ "$ACTION" = nats ]; then nats_after; fi
  health="$(service_health)"
  not_ready="$(kubectl -n "$NS" get pods --no-headers | awk '{ split($2, r, "/"); if (r[1] != r[2]) print $1 }' | tr '\n' ' ')"
  say "service health after: $health"
  say "not Ready now: $not_ready"
  printf 'actuator health: %s\nnot Ready now: %s\n' "$health" "${not_ready:-none}" | evidence "service health after"
  log_signals "$since" | evidence "log lines since $since (Deployment \"text\": count)"
  memory_evidence after
}

do_drill() {
  local before after since drill_rc=0 dry=0 a
  for a in "$@"; do [ "$a" != --dry-run ] || dry=1; done
  kubectl get ns "$NS" "$DATA_NS" >/dev/null 2>&1 || {
    say "namespace $NS or $DATA_NS does not exist (dev: run 'chaos-drill.sh dev up' first)"
    exit 4
  }
  ensure_ca
  if [ "$dry" = 1 ]; then
    bash "$RUNNER" "$ACTION" "$NS" "$@" || drill_rc=$?
    exit "$drill_rc"
  fi
  open_evidence "$ACTION"
  printf 'drill %s in %s (%s and %s), host %s, stamp %s\nkept: %s | %s\n' "$ACTION" "$ENV_NAME" "$NS" "$DATA_NS" "$HOST" \
    "$STAMP" "$KEEP_DATA" "$KEEP_APPS" | evidence "drill"
  before="$(mktemp)"
  after="$(mktemp)"
  restarts >"$before"
  evidence "container restarts before (namespace/app restarts)" <"$before"
  memory_evidence before
  start_probe
  drill_before
  since="$(date -u +%FT%TZ)"
  bash "$RUNNER" "$ACTION" "$NS" "$@" --stamp "$STAMP" &
  local drill_pid=$!
  if [ "$ACTION" = nats ]; then run_nats_event; fi
  wait "$drill_pid" || drill_rc=$?
  sleep 15 # let readiness probes of the clients see the restored dependency
  drill_after "$before" "$after" "$since"
  rm -f "$before" "$after"
  printf 'runner exit code: %s\nwrapper checks failed: %s\n' "$drill_rc" "$([ "$FAILED" = 0 ] && echo no || echo yes)" | evidence "wrapper verdict"
  say "evidence file $EVIDENCE"
  [ "$drill_rc" = 0 ] && [ "$FAILED" = 0 ] || exit 1
}

case "$ACTION" in
up) do_up ;;
down) do_down ;;
status) do_status ;;
*) do_drill "$@" ;;
esac
