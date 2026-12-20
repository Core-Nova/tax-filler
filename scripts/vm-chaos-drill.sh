#!/usr/bin/env bash
set -euo pipefail
# OP12 chaos drills: kill a pod, a database primary or NATS in one environment, measure the recovery, check the alert.
# Run (any OS; see scripts/lib/linux-host.mjs). <namespace> is the application namespace; the data namespace is
# <namespace>-data (taxfiller-dev -> taxfiller-dev-data, taxfiller -> taxfiller-data):
#   pnpm vm vm-chaos-drill.sh pod  <namespace> [--deployment bff] [--dry-run]
#   pnpm vm vm-chaos-drill.sh db   <namespace> [--dry-run]
#   pnpm vm vm-chaos-drill.sh nats <namespace> [--dry-run]
# Options: --dry-run   resolve and print the targets and the plan, change nothing (read-only kubectl calls only)
#          --timeout S seconds to wait for recovery (default 300)
#          --stamp T   UTC time (YYYYMMDDTHHMMSSZ) that names the result and evidence files (chaos-drill.sh and
#                      chaos-drill.mjs pass theirs so all three write beside each other; default: now)
# Namespaces: taxfiller-dev (the dev environment, the normal target) and taxfiller (local-vm). prod and staging are REFUSED,
#          also for --dry-run, with no override (owner decision 2026-12-20). Wrapper with probes and checks: chaos-drill.sh.
# What each drill does:
#   pod   deletes one pod of a Deployment (default bff); times the way back to "all replicas ready, old pod gone"; a probe
#         requests https://<ingress host>/api/v1/me (any answer below 500 counts as served) every half second meanwhile and
#         counts failures; with 2 or more replicas the failures must be 0.
#   db    detects CloudNativePG (a Cluster resource in <ns>-data) or the plain PostgreSQL StatefulSet and says which; deletes
#         the primary pod (CNPG: the current primary, failover to a replica) or postgres-0; times the way to a Ready primary
#         that accepts connections.
#   nats  records JetStream streams, consumers and their backlog (monitoring port, through the API server), deletes nats-0,
#         times the way to a Ready pod, checks every stream and consumer is back and that backlog is delivered afterwards.
# Alert check: when Prometheus (namespace monitoring, service monitoring-prometheus) exists, the expected alert is looked
# up while waiting (pending counts) and after recovery (it must resolve); otherwise "monitoring not installed, alert check
# skipped". Result file: packages/e2e/chaos-results/drills/<UTC time>-<drill>-<namespace>.txt (git-ignored, key=value);
# beside it <same name>.evidence.log with what was measured (probe samples and counts by status code, the failure window,
# JetStream objects before and after, alert states). Counts, names and status codes only: no secrets or personal data.
# A dry run writes neither. CHAOS_OUTDIR overrides the folder (tests).
# Exit: 0 pass (or dry run), 1 drill failed, 2 refused or bad usage, 4 target not found.
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
OUTDIR="${CHAOS_OUTDIR:-$REPO/packages/e2e/chaos-results/drills}"
CA="${CHAOS_CA:-$REPO/deploy/k8s/local-ca.crt}"

KIND="${1:-}"
NS="${2:-}"
DRY=0
DEPLOY=bff
TIMEOUT=300
STAMP=""
DRAIN_TIMEOUT="${CHAOS_DRAIN_TIMEOUT:-120}"
ALERT_TIMEOUT="${CHAOS_ALERT_TIMEOUT:-180}"
PROM_PATH="/api/v1/namespaces/monitoring/services/monitoring-prometheus:9090/proxy/api/v1/alerts"
PROBE_FILE=""
PROBE_PID=""
ALERT_SEEN=""
START_MS=0
RECOVERY_MS=0
RESULT=()
FAILS=()

say() { echo "$(date -u +%FT%TZ) chaos-drill: $*"; }
usage() {
  echo "usage: vm-chaos-drill.sh pod|db|nats <namespace> [--deployment NAME] [--dry-run] [--timeout S]" >&2
  exit 2
}
now_ms() { echo $(($(date +%s%N) / 1000000)); }
note() { RESULT+=("$1=$2"); }
fail() {
  FAILS+=("$1")
  say "CHECK FAILED: $1"
}

shift 2 2>/dev/null || usage
while [ $# -gt 0 ]; do
  case "$1" in
  --dry-run) DRY=1 ;;
  --yes-prod)
    echo "refused: --yes-prod was removed; chaos drills never run in prod (owner decision 2026-12-20)" >&2
    exit 2
    ;;
  --deployment)
    DEPLOY="${2:-}"
    shift
    ;;
  --timeout)
    TIMEOUT="${2:-}"
    shift
    ;;
  --stamp)
    STAMP="${2:-}"
    shift
    ;;
  *) usage ;;
  esac
  shift
done
case "$KIND" in pod | db | nats) ;; *) usage ;; esac
[[ "$TIMEOUT" =~ ^[0-9]{1,5}$ ]] || usage
[[ "$DEPLOY" =~ ^[a-z0-9-]{1,63}$ ]] || usage
[ -z "$STAMP" ] || [[ "$STAMP" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || usage

# ---- namespace guard: nothing below runs before this passes -------------------------------------------------------
# Owner decision 2026-12-20: drills run in dev (or the local-vm env), never in prod or staging; there is no override.
case "$NS" in
taxfiller | taxfiller-dev) ;;
*prod* | *staging*)
  echo "refused: namespace $NS: chaos drills never run in prod or staging (owner decision 2026-12-20); use taxfiller-dev" >&2
  exit 2
  ;;
*)
  echo "refused: namespace '$NS' is not a chaos target (taxfiller-dev, taxfiller)" >&2
  exit 2
  ;;
esac
DATA_NS="$NS-data"
kubectl get ns "$NS" "$DATA_NS" >/dev/null 2>&1 || {
  say "namespace $NS or $DATA_NS does not exist in this cluster"
  exit 4
}
STAMP="${STAMP:-$(date -u +%Y%m%dT%H%M%SZ)}"
RESULT_FILE="$OUTDIR/$STAMP-$KIND-$NS.txt"
EVIDENCE="$OUTDIR/$STAMP-$KIND-$NS.evidence.log"

# appends a titled section (body on stdin) to the evidence file; never called in a dry run
evidence() {
  mkdir -p "$OUTDIR"
  {
    echo "## $1 (vm-chaos-drill.sh, $(date -u +%FT%TZ))"
    cat
    echo
  } >>"$EVIDENCE"
}

# ---- helpers: pods, probe, alerts, result -------------------------------------------------------------------------
pod_uid() { kubectl -n "$1" get pod "$2" -o jsonpath='{.metadata.uid}' 2>/dev/null || true; }
pod_ready() { [ "$(kubectl -n "$1" get pod "$2" -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null || true)" = True ]; }
elapsed_s() { echo $((($(now_ms) - START_MS) / 1000)); }

# the first Running pod of Deployment $1 in namespace $2, empty when none
first_pod() { kubectl -n "$2" get pods -l "app=$1" --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}' 2>/dev/null || true; }

probe_loop() {
  local code
  while :; do
    code="$(curl -s -o /dev/null -m 3 -w '%{http_code}' --cacert "$CA" --resolve "$HOST:443:$ING_IP" "https://$HOST/api/v1/me" || true)"
    echo "$(date +%s.%N | cut -c1-14) ${code:-000}" >>"$PROBE_FILE"
    sleep 0.5
  done
}

stop_probe() {
  if [ -n "$PROBE_PID" ]; then
    kill "$PROBE_PID" 2>/dev/null || true
    wait "$PROBE_PID" 2>/dev/null || true
    PROBE_PID=""
  fi
  [ -z "$PROBE_FILE" ] || rm -f "$PROBE_FILE"
  return 0
}
trap stop_probe EXIT

probe_total() { wc -l <"$PROBE_FILE" | tr -d ' '; }
# probe lines are "epoch code"; a status of 100 to 499 counts as served
probe_failed() { awk '$2 !~ /^[1-4][0-9][0-9]$/ { n++ } END { print n + 0 }' "$PROBE_FILE"; }

# the probe in the evidence file: counts by status code, the failure window (seconds after the fault), every sample
probe_evidence() {
  if [ -z "$PROBE_FILE" ] || [ ! -f "$PROBE_FILE" ]; then return 0; fi
  local t0="${START_MS:-0}"
  {
    echo "path: /api/v1/me through the ingress, every 0.5 s; requests=$(probe_total) failed=$(probe_failed)"
    awk '{ c[$2]++ } END { for (k in c) print "status " k ": " c[k] }' "$PROBE_FILE" | sort
    awk -v t0="$t0" '$2 !~ /^[1-4][0-9][0-9]$/ { if (!n++) a = $1; b = $1 }
      END { if (n && t0 > 0) printf "failure window: %.1f s to %.1f s after the fault\n", a - t0 / 1000, b - t0 / 1000;
            else if (n) printf "failure window: %.1f s long (before the fault started)\n", b - a; else print "failure window: none" }' "$PROBE_FILE"
    echo "samples (epoch seconds, status):"
    cat "$PROBE_FILE"
  } | evidence "ingress probe"
}

prom_available() { kubectl -n monitoring get svc monitoring-prometheus >/dev/null 2>&1; }

# "alertname state" lines for the alerts named in $1 (comma separated) in namespace $2
alert_states() {
  kubectl get --raw "$PROM_PATH" 2>/dev/null | python3 -c '
import json, sys
names, ns = sys.argv[1].split(","), sys.argv[2]
try:
    alerts = json.load(sys.stdin)["data"]["alerts"]
except Exception:
    sys.exit(0)
for a in alerts:
    lab = a.get("labels", {})
    if lab.get("alertname") in names and lab.get("namespace") == ns:
        print(lab["alertname"], a.get("state"))
' "$1" "$2" || true
}

# adds the states seen now to ALERT_SEEN (call about every 5 seconds while waiting)
sample_alerts() {
  [ "$PROM" = 1 ] || return 0
  local s
  while read -r s; do
    [ -z "$s" ] || case " $ALERT_SEEN " in *" $s "*) ;; *) ALERT_SEEN="$ALERT_SEEN $s" ;; esac
  done < <(alert_states "$ALERTS" "$ALERT_NS" | tr ' ' ':')
  return 0
}

# after recovery: waits until the expected alert is gone (resolved) and records what was seen
alert_report() {
  if [ "$PROM" != 1 ]; then
    note alert_check "monitoring not installed, alert check skipped"
    say "monitoring not installed, alert check skipped"
    echo "monitoring not installed (no service monitoring-prometheus in namespace monitoring): alert check skipped" | evidence "alert check"
    return 0
  fi
  local t0 left resolved=no
  t0="$(now_ms)"
  while :; do
    sample_alerts
    left="$(alert_states "$ALERTS" "$ALERT_NS")"
    if [ -z "$left" ]; then
      resolved=yes
      break
    fi
    [ $((($(now_ms) - t0) / 1000)) -lt "$ALERT_TIMEOUT" ] || break
    sleep 5
  done
  note alert_expected "$ALERTS ($ALERT_NS)"
  note alert_seen "${ALERT_SEEN:-none (outage shorter than the for-window of the rule or the scrape interval)}"
  note alert_resolved "$resolved"
  printf 'expected: %s in %s\nseen (name:state while waiting):%s\nresolved: %s\n' "$ALERTS" "$ALERT_NS" "${ALERT_SEEN:- none}" "$resolved" | evidence "alert check"
  say "alert check: expected $ALERTS, seen:${ALERT_SEEN:- none}, resolved: $resolved"
  [ "$resolved" = yes ] || fail "alert $ALERTS still active ${ALERT_TIMEOUT}s after recovery"
}

# waits until the command "$@" succeeds; sets RECOVERY_MS (relative to START_MS); false after TIMEOUT seconds
wait_until() {
  local i=0
  while ! "$@"; do
    [ "$(elapsed_s)" -lt "$TIMEOUT" ] || return 1
    i=$((i + 1))
    [ $((i % 5)) -ne 0 ] || sample_alerts
    sleep 1
  done
  RECOVERY_MS=$(($(now_ms) - START_MS))
}

finish() {
  local target="$1" secs verdict=PASS file="$RESULT_FILE"
  secs="$(awk -v ms="$RECOVERY_MS" 'BEGIN { printf "%.1f", ms / 1000 }')"
  [ "$RECOVERY_MS" -gt 0 ] || fail "no recovery within ${TIMEOUT}s"
  awk -v s="$secs" -v t="$target" 'BEGIN { exit !(s <= t) }' || fail "recovery ${secs}s is over the target ${target}s"
  [ "${#FAILS[@]}" -eq 0 ] || verdict=FAIL
  note evidence "$(basename "$EVIDENCE")"
  printf 'recovery: %ss (target %ss), started %s\nfailed checks: %s\nverdict: %s (result file %s)\n' \
    "$secs" "$target" "$START_UTC" "${FAILS[*]:-none}" "$verdict" "$(basename "$file")" | evidence "runner verdict"
  {
    echo "drill=$KIND"
    echo "namespace=$NS"
    echo "started_utc=$START_UTC"
    echo "recovered_utc=$(date -u +%FT%TZ)"
    echo "recovery_seconds=$secs"
    echo "target_seconds=$target"
    printf '%s\n' "${RESULT[@]}"
    echo "failed_checks=${FAILS[*]:-none}"
    echo "verdict=$verdict"
  } >"$file"
  say "$verdict: recovered in ${secs}s (target ${target}s); result file $file"
  [ "$verdict" = PASS ] || exit 1
}

begin_fault() {
  START_UTC="$(date -u +%FT%TZ)"
  START_MS="$(now_ms)"
}

# ---- drill 1: pod ---------------------------------------------------------------------------------------------------
plan_pod() {
  WANT="$(kubectl -n "$NS" get deploy "$DEPLOY" -o jsonpath='{.spec.replicas}' 2>/dev/null)" || {
    say "no Deployment $DEPLOY in $NS"
    exit 4
  }
  READY="$(kubectl -n "$NS" get deploy "$DEPLOY" -o jsonpath='{.status.readyReplicas}')"
  VICTIM="$(first_pod "$DEPLOY" "$NS")"
  HOST="$(kubectl -n "$NS" get ingress taxfiller -o jsonpath='{.spec.rules[0].host}' 2>/dev/null || true)"
  ING_IP="$(kubectl -n ingress-nginx get svc ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null || true)"
  say "drill pod: namespace $NS, Deployment $DEPLOY, replicas ${WANT:-0}, ready ${READY:-0}, pod to delete: ${VICTIM:-none}"
  say "ingress probe: host ${HOST:-none}, address ${ING_IP:-none}, path /api/v1/me"
  if [ "${WANT:-0}" = 0 ] || [ "${READY:-0}" = 0 ] || [ -z "$VICTIM" ]; then
    say "the Deployment is not serving (parked or crashing): nothing to measure"
    exit 4
  fi
  [ "$WANT" -ge 2 ] || say "only $WANT replica: requests WILL fail while the pod restarts; the probe is recorded, not judged"
  if [ -z "$HOST" ] || [ -z "$ING_IP" ]; then say "no ingress host or address: the request probe will be skipped"; fi
  say "plan: delete pod $VICTIM, wait until the old pod is gone and $WANT replicas are ready (target ${TARGET}s)"
}

run_pod() {
  local probing=0
  if [ -n "$HOST" ] && [ -n "$ING_IP" ]; then
    PROBE_FILE="$(mktemp)"
    probe_loop &
    PROBE_PID=$!
    probing=1
    sleep 3
    if [ "$(probe_failed)" != 0 ]; then
      say "the ingress probe fails before the fault ($(probe_failed) of $(probe_total)); not starting"
      probe_evidence
      exit 1
    fi
  fi
  begin_fault
  kubectl -n "$NS" delete pod "$VICTIM" --wait=false >/dev/null
  say "deleted pod $VICTIM"
  wait_until pod_recovered || true
  sleep 2
  note deployment "$DEPLOY"
  note replicas "$WANT"
  note pod_deleted "$VICTIM"
  printf 'Deployment %s in %s, replicas %s, pod deleted %s at %s\nready replicas after: %s\n' "$DEPLOY" "$NS" "$WANT" "$VICTIM" "$START_UTC" \
    "$(kubectl -n "$NS" get deploy "$DEPLOY" -o jsonpath='{.status.readyReplicas}' 2>/dev/null || true)" | evidence "pod drill"
  if [ "$probing" = 1 ]; then
    probe_evidence
    note probe_total "$(probe_total)"
    note probe_failed "$(probe_failed)"
    say "ingress probe: $(probe_failed) failed of $(probe_total)"
    if [ "$WANT" -ge 2 ] && [ "$(probe_failed)" != 0 ]; then fail "$(probe_failed) requests through the ingress failed with $WANT replicas"; fi
  else
    note probe_total skipped
    echo "skipped: no ingress host or address" | evidence "ingress probe"
  fi
  alert_report
  finish "$TARGET"
}

pod_recovered() {
  local ready
  kubectl -n "$NS" get pod "$VICTIM" >/dev/null 2>&1 && return 1
  ready="$(kubectl -n "$NS" get deploy "$DEPLOY" -o jsonpath='{.status.readyReplicas}')"
  [ "${ready:-0}" = "$WANT" ]
}

# ---- drill 2: database primary ------------------------------------------------------------------------------------
cnpg_cluster() {
  kubectl api-resources --api-group=postgresql.cnpg.io -o name 2>/dev/null | grep -qx 'clusters' || return 0
  kubectl -n "$DATA_NS" get clusters.postgresql.cnpg.io -o jsonpath='{.items[0].metadata.name}' 2>/dev/null || true
}

plan_db() {
  CLUSTER="$(cnpg_cluster)"
  if [ -n "$CLUSTER" ]; then
    DB_MODE="CloudNativePG cluster $CLUSTER"
    DB_POD="$(kubectl -n "$DATA_NS" get cluster "$CLUSTER" -o jsonpath='{.status.currentPrimary}')"
    DB_INSTANCES="$(kubectl -n "$DATA_NS" get cluster "$CLUSTER" -o jsonpath='{.spec.instances}')"
  else
    DB_MODE="plain PostgreSQL StatefulSet postgres (no CloudNativePG cluster in $DATA_NS)"
    DB_POD="$(kubectl -n "$DATA_NS" get pod postgres-0 -o jsonpath='{.metadata.name}' 2>/dev/null || true)"
    DB_INSTANCES=1
  fi
  say "drill db: detected: $DB_MODE"
  say "primary pod: ${DB_POD:-none}, instances: ${DB_INSTANCES:-?}"
  if [ -z "$DB_POD" ] || ! pod_ready "$DATA_NS" "$DB_POD"; then
    say "the primary pod is missing or not Ready: nothing to measure"
    exit 4
  fi
  [ -z "$CLUSTER" ] || [ "${DB_INSTANCES:-1}" -ge 2 ] || say "CNPG cluster with 1 instance: no replica to promote, the same pod restarts"
  say "plan: delete pod $DB_POD, wait for a Ready primary that answers pg_isready (target ${TARGET}s)"
}

db_primary_now() {
  if [ -n "$CLUSTER" ]; then
    kubectl -n "$DATA_NS" get cluster "$CLUSTER" -o jsonpath='{.status.currentPrimary}' 2>/dev/null || true
  else
    echo postgres-0
  fi
}

db_recovered() {
  local p
  p="$(db_primary_now)"
  [ -n "$p" ] || return 1
  [ "$(pod_uid "$DATA_NS" "$p")" != "$DB_UID" ] || [ "$p" != "$DB_POD" ] || return 1
  [ -n "$(pod_uid "$DATA_NS" "$p")" ] || return 1
  pod_ready "$DATA_NS" "$p" || return 1
  kubectl -n "$DATA_NS" exec "$p" -c postgres -- pg_isready -q >/dev/null 2>&1
}

run_db() {
  DB_UID="$(pod_uid "$DATA_NS" "$DB_POD")"
  begin_fault
  kubectl -n "$DATA_NS" delete pod "$DB_POD" --wait=false >/dev/null
  say "deleted pod $DB_POD"
  wait_until db_recovered || true
  note db_mode "$DB_MODE"
  note pod_deleted "$DB_POD"
  note primary_after "$(db_primary_now)"
  say "primary after: $(db_primary_now)"
  printf 'mode: %s\ninstances: %s\npod deleted: %s at %s\nprimary after: %s (Ready, answers pg_isready: %s)\n' "$DB_MODE" "${DB_INSTANCES:-?}" \
    "$DB_POD" "$START_UTC" "$(db_primary_now)" "$([ "$RECOVERY_MS" -gt 0 ] && echo yes || echo no)" | evidence "db drill"
  alert_report
  finish "$TARGET"
}

# ---- drill 3: NATS ------------------------------------------------------------------------------------------------
# "S<TAB>stream<TAB>messages" and "C<TAB>stream<TAB>consumer<TAB>pending" lines of the JetStream monitoring endpoint
jsz_flat() {
  kubectl get --raw "/api/v1/namespaces/$DATA_NS/services/nats:8222/proxy/jsz?accounts=true&streams=true&consumers=true" 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(3)
for acct in d.get("account_details") or []:
    for s in acct.get("stream_detail") or []:
        print("S\t%s\t%d" % (s["name"], s.get("state", {}).get("messages", 0)))
        for c in s.get("consumer_detail") or []:
            print("C\t%s\t%s\t%d" % (s["name"], c["name"], c.get("num_pending", 0) + c.get("num_ack_pending", 0)))
'
}

names_of() { awk -F'\t' '$1 == "S" { print "S " $2 } $1 == "C" { print "C " $2 "/" $3 }' "$1" | sort; }
# consumers of file $1 (before) that had a backlog and still have one in file $2 (after): "stream/consumer"
stuck_of() {
  awk -F'\t' 'NR == FNR { if ($1 == "C" && $4 > 0) b[$2 "/" $3] = 1; next } $1 == "C" && $4 > 0 && b[$2 "/" $3] { print $2 "/" $3 }' "$1" "$2"
}

plan_nats() {
  NATS_POD="$(kubectl -n "$DATA_NS" get pod nats-0 -o jsonpath='{.metadata.name}' 2>/dev/null || true)"
  say "drill nats: StatefulSet nats in $DATA_NS, pod ${NATS_POD:-none}"
  if [ -z "$NATS_POD" ] || ! pod_ready "$DATA_NS" "$NATS_POD"; then
    say "nats-0 is missing or not Ready: nothing to measure"
    exit 4
  fi
  BEFORE="$(mktemp)"
  AFTER="$(mktemp)"
  trap 'stop_probe; rm -f "$BEFORE" "$AFTER"' EXIT
  jsz_flat >"$BEFORE" || {
    say "JetStream monitoring (nats:8222/jsz) does not answer through the API server"
    exit 4
  }
  say "JetStream before: $(grep -c '^S' "$BEFORE" || true) streams, $(grep -c '^C' "$BEFORE" || true) consumers, backlog $(awk -F'\t' '$1 == "C" { n += $4 } END { print n + 0 }' "$BEFORE") message(s)"
  say "plan: delete pod $NATS_POD, wait for Ready and /jsz, check streams and consumers return, backlog drains (up to ${DRAIN_TIMEOUT}s)"
}

nats_recovered() {
  [ "$(pod_uid "$DATA_NS" nats-0)" != "$NATS_UID" ] || return 1
  pod_ready "$DATA_NS" nats-0 || return 1
  jsz_flat >"$AFTER" 2>/dev/null
}

nats_drained() { [ -z "$(stuck_of "$BEFORE" "$AFTER")" ]; }

# JetStream before and after in the evidence file: "S stream messages" and "C stream consumer pending" lines
jsz_evidence() {
  {
    echo "pod deleted: nats-0 at $START_UTC"
    echo "streams before=$(grep -c '^S' "$BEFORE" || true) after=$(grep -c '^S' "$AFTER" || true)"
    echo "consumers before=$(grep -c '^C' "$BEFORE" || true) after=$(grep -c '^C' "$AFTER" || true)"
    echo "missing after the restart: ${1:-none}"
    echo "backlog not drained: $(stuck_of "$BEFORE" "$AFTER" | tr '\n' ' ')"
    echo "before:"
    tr '\t' ' ' <"$BEFORE"
    echo "after:"
    tr '\t' ' ' <"$AFTER"
  } | evidence "JetStream"
}

run_nats() {
  local missing t0
  NATS_UID="$(pod_uid "$DATA_NS" nats-0)"
  begin_fault
  kubectl -n "$DATA_NS" delete pod "$NATS_POD" --wait=false >/dev/null
  say "deleted pod $NATS_POD"
  wait_until nats_recovered || true
  note streams_before "$(grep -c '^S' "$BEFORE" || true)"
  note consumers_before "$(grep -c '^C' "$BEFORE" || true)"
  missing="$(comm -23 <(names_of "$BEFORE") <(names_of "$AFTER") | tr '\n' ',')"
  if [ -n "$missing" ]; then fail "JetStream objects missing after restart: $missing"; fi
  t0="$(now_ms)"
  while ! nats_drained && [ $((($(now_ms) - t0) / 1000)) -lt "$DRAIN_TIMEOUT" ]; do
    sleep 3
    jsz_flat >"$AFTER" 2>/dev/null || true
  done
  note streams_after "$(grep -c '^S' "$AFTER" || true)"
  note consumers_after "$(grep -c '^C' "$AFTER" || true)"
  note backlog_not_drained "$(stuck_of "$BEFORE" "$AFTER" | tr '\n' ',' | sed 's/,$//')"
  if ! nats_drained; then say "WARNING: backlog not drained for: $(stuck_of "$BEFORE" "$AFTER" | tr '\n' ' ') (is their worker running?)"; fi
  jsz_evidence "$missing"
  alert_report
  finish "$TARGET"
}

# ---- main ---------------------------------------------------------------------------------------------------------
case "$KIND" in
pod)
  TARGET="${CHAOS_TARGET_S:-90}"
  ALERTS=TaxfillerServiceDown
  ALERT_NS="$NS"
  ;;
db)
  TARGET="${CHAOS_TARGET_S:-120}"
  ALERTS=TaxfillerStatefulSetDown
  ALERT_NS="$DATA_NS"
  ;;
nats)
  TARGET="${CHAOS_TARGET_S:-90}"
  ALERTS=TaxfillerStatefulSetDown
  ALERT_NS="$DATA_NS"
  ;;
esac
PROM=0
if prom_available; then PROM=1; fi
if [ "$PROM" = 1 ]; then say "Prometheus found: alert $ALERTS in $ALERT_NS will be checked"; else say "monitoring not installed, alert check skipped"; fi

"plan_$KIND"
if [ "$DRY" = 1 ]; then
  say "dry run: nothing was changed"
  exit 0
fi
say "STARTING the fault in $NS now"
"run_$KIND"
