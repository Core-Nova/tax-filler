#!/usr/bin/env bash
# Installs Umami (OP03): self-hosted, cookieless product analytics (deploy/platform/umami). Idempotent. Run by the owner
# once hosting and the privacy texts are signed off (deploy/platform/umami/README.md, "Open decisions"); no test or CI
# job runs it against the real cluster, and nothing in the repository calls it.
#   pnpm vm vm-k8s-umami.sh
# Order matters: the image starts with an account `admin` whose default password is public, so this script replaces that
# password (inside the pod, before anything is exposed) and only then applies the Ingress. Secrets live only in the
# git-ignored deploy/platform/umami/umami.env (mode 600, generated when missing, template umami.env.example) and in the
# Secret umami-secrets; they are never printed or put on a command line.
# Before the first run: `pnpm vm vm-umami-check.sh` (offline checks) and `pnpm k8s:mem` (about 290 Mi requested).
# KUBECONFIG decides the cluster (default: the VM's k3s).
set -euo pipefail
export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
U="$REPO/deploy/platform/umami"
ENV_FILE="$U/umami.env"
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
    printf 'APP_SECRET=%s\n' "$(random_secret 48)"
    printf 'POSTGRES_PASSWORD=%s\n' "$(random_secret 24)"
    printf 'UMAMI_ADMIN_PASSWORD=%s\n' "$(random_secret 24)"
    printf 'UMAMI_READER_USERNAME=%s\n' 'usage-reader'
    printf 'UMAMI_READER_PASSWORD=%s\n' "$(random_secret 24)"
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
  if ! kubectl get ns umami >/dev/null 2>&1 && [ "$((free_c - 1))" -lt "$MIN_FREE_GB" ]; then
    echo "not enough disk space for the Umami volume and images, stopping" >&2
    exit 1
  fi
}

# The Secret from a temporary env file (mode 600 in a 700 folder): no value appears in a process argument.
apply_secret() {
  local pw
  pw="$(env_value POSTGRES_PASSWORD)"
  umask 077
  {
    printf 'APP_SECRET=%s\n' "$(env_value APP_SECRET)"
    printf 'POSTGRES_PASSWORD=%s\n' "$pw"
    printf 'DATABASE_URL=postgresql://umami:%s@umami-postgres:5432/umami\n' "$pw"
  } >"$TMP/secret.env"
  kubectl -n umami create secret generic umami-secrets --from-env-file="$TMP/secret.env" \
    --dry-run=client -o yaml | kubectl apply -f -
}

# Signs in inside the pod with the image's default login and sets the password from umami.env. When the default no
# longer works the password was already replaced (a later run): nothing to do. The new password goes in on stdin.
# [verify] at the first install: POST /api/auth/login answers {token, user: {id}} and POST /api/users/<id> takes
# {password} (Umami 2.x API); if not, change the password in the UI before applying the Ingress by hand.
replace_default_password() {
  # shellcheck disable=SC2016 # the script runs inside the pod
  env_value UMAMI_ADMIN_PASSWORD | kubectl -n umami exec -i deploy/umami -- node -e '
    const base = "http://127.0.0.1:3000";
    const json = { "content-type": "application/json" };
    let input = "";
    process.stdin.on("data", (c) => (input += c));
    process.stdin.on("end", async () => {
      const login = await fetch(base + "/api/auth/login", { method: "POST", headers: json,
        body: JSON.stringify({ username: "admin", password: "umami" }) });
      if (login.status !== 200) { console.log("default login refused: the admin password was already replaced"); return; }
      const { token, user } = await login.json();
      const set = await fetch(base + "/api/users/" + user.id, { method: "POST",
        headers: { ...json, authorization: "Bearer " + token }, body: JSON.stringify({ password: input.trim() }) });
      if (set.status !== 200) { console.error("could not replace the admin password (status " + set.status + ")"); process.exit(1); }
      console.log("admin password replaced (value in umami.env)");
    });'
}

check_cluster
check_disk
make_env
kubectl apply -f "$U/namespace.yaml"
apply_secret
kubectl apply -k "$U"
kubectl -n umami rollout status deploy/umami-postgres --timeout=300s
kubectl -n umami rollout status deploy/umami --timeout=600s
replace_default_password
kubectl apply -k "$U/ingress"
kubectl -n umami wait --for=condition=Ready certificate/umami-tls --timeout=120s
echo "Umami UI: https://analytics.taxfiller.localhost  (account admin, password in $ENV_FILE; allow list as the admin panel)"
echo "Next (deploy/platform/umami/README.md, 'After the install'): website, view-only account, app-secrets.env, flag"
