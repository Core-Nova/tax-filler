#!/usr/bin/env bash
# Installs the local Git server (namespace gitea) and prepares it for the GitOps flow. Idempotent.
#   - applies the cluster PriorityClasses and deploy/platform/gitea, waits for the pod
#   - creates the admin user "taxfiller-admin" (random password) once; the password lives only in the
#     Secret gitea/gitea-admin and in the git-ignored file deploy/platform/gitea/admin.env
#   - creates the organisation "taxfiller", the private repository taxfiller/tax-filler and the
#     read-only user "argocd" (password in the git-ignored deploy/platform/gitea/argocd-reader.env)
#   wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/.../scripts/vm-k8s-gitea.sh | REPO=/mnt/c/... bash"
set -euo pipefail
export KUBECONFIG="$HOME/.kube/config"
REPO="${REPO:-/mnt/c/Users/fiher/coding/tax-filler}"
CA="${CA:-/mnt/c/Users/fiher/coding/tax-filler/deploy/k8s/local-ca.crt}"
G="$REPO/deploy/platform/gitea"
HOST=git.taxfiller.localhost

kubectl apply -k "$REPO/deploy/platform/priorityclasses"
kubectl apply -k "$G"
kubectl -n gitea rollout status deploy/gitea --timeout=400s
kubectl -n gitea wait --for=condition=Ready certificate/gitea-tls --timeout=120s

pod() { kubectl -n gitea get pod -l app=gitea -o jsonpath='{.items[0].metadata.name}'; }
rand() { openssl rand -hex 16; }
user_exists() { kubectl -n gitea exec "$(pod)" -- gitea admin user list 2>/dev/null | awk 'NR>1{print $2}' | grep -qx "$1"; }

if [ ! -f "$G/admin.env" ]; then
  printf 'GITEA_ADMIN_USER=taxfiller-admin\nGITEA_ADMIN_PASSWORD=%s\n' "$(rand)" > "$G/admin.env"
fi
if [ ! -f "$G/argocd-reader.env" ]; then
  printf 'GITEA_READER_USER=argocd\nGITEA_READER_PASSWORD=%s\n' "$(rand)" > "$G/argocd-reader.env"
fi
# shellcheck disable=SC1091
. "$G/admin.env"; . "$G/argocd-reader.env"

if ! user_exists "$GITEA_ADMIN_USER"; then
  kubectl -n gitea exec "$(pod)" -- gitea admin user create --admin --username "$GITEA_ADMIN_USER" \
    --password "$GITEA_ADMIN_PASSWORD" --email admin@taxfiller.localhost --must-change-password=false
fi
if ! user_exists "$GITEA_READER_USER"; then
  kubectl -n gitea exec "$(pod)" -- gitea admin user create --username "$GITEA_READER_USER" \
    --password "$GITEA_READER_PASSWORD" --email argocd@taxfiller.localhost --must-change-password=false
fi
kubectl -n gitea create secret generic gitea-admin --from-env-file="$G/admin.env" \
  --dry-run=client -o yaml | kubectl apply -f - >/dev/null

# API calls through the ingress, verified against the local CA.
IP="$(kubectl -n ingress-nginx get svc ingress-nginx-controller -o jsonpath='{.spec.clusterIP}')"
api() { # method path [json]
  curl -sS --cacert "$CA" --resolve "$HOST:443:$IP" -u "$GITEA_ADMIN_USER:$GITEA_ADMIN_PASSWORD" \
    -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} -o /dev/null -w '%{http_code}' "https://$HOST/api/v1$2"
}
echo "org: $(api POST /orgs '{"username":"taxfiller","visibility":"private"}') (201 created, 422 exists)"
echo "repo: $(api POST /orgs/taxfiller/repos '{"name":"tax-filler","private":true,"default_branch":"main"}') (201 created, 409 exists)"
echo "reader: $(api PUT "/repos/taxfiller/tax-filler/collaborators/$GITEA_READER_USER" '{"permission":"read"}') (204 added)"
echo "gitea ready: https://$HOST"
