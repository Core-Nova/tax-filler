#!/usr/bin/env bash
# Installs GlitchTip (OP01): self-hosted, Sentry-compatible error tracking (deploy/platform/glitchtip). Idempotent. Run
# by the owner; no test or CI job runs it against the real cluster, and nothing in the repository calls it.
#   pnpm vm vm-k8s-glitchtip.sh
# Order matters: the Ingress is applied only after this script has created the only account (registration is closed
# anyway). Secrets live only in the git-ignored deploy/platform/glitchtip/glitchtip.env (mode 600, generated when
# missing, template glitchtip.env.example) and in the Secret glitchtip-secrets; they are never printed or put on a
# command line.
# Before the first run: `pnpm vm vm-glitchtip-check.sh` (offline checks) and `pnpm k8s:mem` (about 350 Mi requested).
# KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
G="$REPO/deploy/platform/glitchtip"
ENV_FILE="$G/glitchtip.env"
MIN_FREE_GB="${MIN_FREE_GB:-4}"
TMP="$(mktemp -d)"
chmod 700 "$TMP"
trap 'rm -rf "$TMP"' EXIT

random_secret() {
  openssl rand -base64 "$1" | tr -d '/+=\n'
}

make_env() {
  [ -f "$ENV_FILE" ] && return 0
  umask 077
  {
    printf 'SECRET_KEY=%s\n' "$(random_secret 48)"
    printf 'POSTGRES_PASSWORD=%s\n' "$(random_secret 24)"
    printf 'GLITCHTIP_ADMIN_EMAIL=%s\n' 'errors-admin@taxfiller.localhost'
    printf 'GLITCHTIP_ADMIN_PASSWORD=%s\n' "$(random_secret 24)"
  } >"$ENV_FILE"
  echo "created $ENV_FILE (git-ignored)"
}

# Reads one KEY=value line of the env file without sourcing it.
env_value() {
  grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2-
}

check_cluster() {
  if ! kubectl get priorityclass taxfiller-platform >/dev/null 2>&1; then
    echo "PriorityClass taxfiller-platform is missing (deploy/platform/priorityclasses)" >&2
    exit 1
  fi
  if ! kubectl get clusterissuer taxfiller-ca >/dev/null 2>&1; then
    echo "ClusterIssuer taxfiller-ca is missing (pnpm k8s:up installs cert-manager and the local CA)" >&2
    exit 1
  fi
}

check_disk() {
  local free_c
  free_c="$(df -BG --output=avail "$REPO" | tail -1 | tr -dc '0-9')"
  echo "free on the repository disk: ${free_c} GB"
  if ! kubectl get ns glitchtip >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
    echo "not enough disk space for the GlitchTip volumes and images, stopping" >&2
    exit 1
  fi
}

# The Secret from a temporary env file (mode 600 in a 700 folder): no value appears in a process argument.
apply_secret() {
  local pw
  pw="$(env_value POSTGRES_PASSWORD)"
  umask 077
  {
    printf 'SECRET_KEY=%s\n' "$(env_value SECRET_KEY)"
    printf 'POSTGRES_PASSWORD=%s\n' "$pw"
    printf 'DATABASE_URL=postgres://glitchtip:%s@glitchtip-postgres:5432/glitchtip\n' "$pw"
  } >"$TMP/secret.env"
  kubectl -n glitchtip create secret generic glitchtip-secrets --from-env-file="$TMP/secret.env" \
    --dry-run=client -o yaml | kubectl apply -f -
}

# createsuperuser reads the login from environment variables set inside the pod from stdin; an existing account is kept.
create_admin() {
  # shellcheck disable=SC2016 # the variables expand inside the pod, not here
  printf '%s\n%s\n' "$(env_value GLITCHTIP_ADMIN_EMAIL)" "$(env_value GLITCHTIP_ADMIN_PASSWORD)" |
    kubectl -n glitchtip exec -i deploy/glitchtip -- sh -c '
      read -r e; read -r p
      DJANGO_SUPERUSER_EMAIL="$e" DJANGO_SUPERUSER_PASSWORD="$p" ./manage.py createsuperuser --noinput >/dev/null 2>&1 \
        && echo "GlitchTip account created" || echo "GlitchTip account exists (or creation failed: see runbook 6.7)"'
}

check_cluster
check_disk
make_env
kubectl apply -f "$G/namespace.yaml"
apply_secret
kubectl apply -k "$G"
kubectl -n glitchtip rollout status deploy/glitchtip-postgres --timeout=300s
kubectl -n glitchtip rollout status deploy/glitchtip --timeout=600s
create_admin
kubectl apply -k "$G/ingress"
kubectl -n glitchtip wait --for=condition=Ready certificate/glitchtip-tls --timeout=120s
echo "GlitchTip UI: https://errors.taxfiller.localhost  (login in $ENV_FILE; allow list as the admin panel)"
echo "Next (runbook 6.7): organisation and project 'bff', then the DSN with the host glitchtip.glitchtip.svc into app-secrets.env"
