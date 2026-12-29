#!/usr/bin/env bash
# Installs the single-node k3s cluster foundation on the Linux host (WSL 2 VM, OrbStack or Lima machine, or Linux itself). Idempotent.
# Run (any OS; see scripts/lib/linux-host.mjs):
#   pnpm vm vm-k8s-install.sh
set -euo pipefail

K3S_VERSION="${K3S_VERSION:-v1.34.13+k3s1}"
CERT_MANAGER_VERSION="${CERT_MANAGER_VERSION:-v1.20.5}"
INGRESS_NGINX_VERSION="${INGRESS_NGINX_VERSION:-controller-v1.14.5}"
REGISTRY_NAME=taxfiller-registry

log() { printf '\n== %s\n' "$*"; }

# 1. Local image registry (Docker container, port 5000)
log "registry"
if docker ps -a --format '{{.Names}}' | grep -qx "$REGISTRY_NAME"; then
  docker start "$REGISTRY_NAME" >/dev/null 2>&1 || true
else
  if ss -ltn | grep -qE ':5000\s'; then
    echo "port 5000 is already in use; free it first" >&2
    exit 1
  fi
  docker run -d --name "$REGISTRY_NAME" --restart=always -p 5000:5000 registry:2 >/dev/null
fi
docker update --restart=always "$REGISTRY_NAME" >/dev/null
for _ in $(seq 1 30); do
  curl -fsS http://localhost:5000/v2/ >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS http://localhost:5000/v2/_catalog
echo

# 2. k3s registries.yaml (written before k3s starts; restart k3s only if it changed)
log "registries.yaml"
sudo mkdir -p /etc/rancher/k3s
REG_TMP="$(mktemp)"
# shellcheck source=lib/k3s-registries.sh
. "${REPO:-$(git rev-parse --show-toplevel)}/scripts/lib/k3s-registries.sh"
MIRROR="" # the ghcr.io cache (S14, vm-ghcr-proxy.sh mirror-on) is kept when the owner has switched it on
if has_ghcr_mirror /etc/rancher/k3s/registries.yaml; then MIRROR=ghcr; fi
registries_yaml "$MIRROR" >"$REG_TMP"
REG_CHANGED=0
if ! sudo cmp -s "$REG_TMP" /etc/rancher/k3s/registries.yaml 2>/dev/null; then
  sudo install -m 0644 "$REG_TMP" /etc/rancher/k3s/registries.yaml
  REG_CHANGED=1
fi
rm -f "$REG_TMP"

# 3. k3s (pinned, Traefik disabled, kubeconfig readable by the current user)
log "k3s $K3S_VERSION"
INSTALLED=""
if command -v k3s >/dev/null 2>&1; then INSTALLED="$(k3s --version | awk 'NR==1{print $3}')"; fi
if [ "$INSTALLED" != "$K3S_VERSION" ]; then
  curl -sfL https://get.k3s.io | sudo INSTALL_K3S_VERSION="$K3S_VERSION" \
    INSTALL_K3S_EXEC="server --disable traefik --write-kubeconfig-mode 644" sh -
elif [ "$REG_CHANGED" = 1 ]; then
  sudo systemctl restart k3s
else
  sudo systemctl start k3s
fi
sudo systemctl enable k3s >/dev/null 2>&1 || true

mkdir -p "$HOME/.kube"
for _ in $(seq 1 60); do
  [ -f /etc/rancher/k3s/k3s.yaml ] && break
  sleep 2
done
sudo cp /etc/rancher/k3s/k3s.yaml "$HOME/.kube/config"
sudo chown "$(id -u):$(id -g)" "$HOME/.kube/config"
chmod 600 "$HOME/.kube/config"
export KUBECONFIG="$HOME/.kube/config"
if [ ! -e /usr/local/bin/kubectl ]; then sudo ln -sf /usr/local/bin/k3s /usr/local/bin/kubectl; fi

log "waiting for node Ready"
for _ in $(seq 1 90); do
  kubectl get nodes 2>/dev/null | grep -qw Ready && break
  sleep 2
done
kubectl wait --for=condition=Ready node --all --timeout=180s
kubectl get nodes -o wide

# 4. cert-manager (official release manifest)
log "cert-manager $CERT_MANAGER_VERSION"
kubectl apply -f "https://github.com/cert-manager/cert-manager/releases/download/${CERT_MANAGER_VERSION}/cert-manager.yaml"
for d in cert-manager cert-manager-cainjector cert-manager-webhook; do
  kubectl -n cert-manager rollout status deploy/$d --timeout=300s
done

# 5. ingress-nginx (official cloud manifest: Service type LoadBalancer, served by k3s ServiceLB)
log "ingress-nginx $INGRESS_NGINX_VERSION"
# Re-applying would reset the controller args (default certificate, set by vm-k8s-data.sh), so skip if present.
if kubectl -n ingress-nginx get deploy ingress-nginx-controller -o jsonpath="{.spec.template.spec.containers[0].image}" 2>/dev/null | grep -q ":${INGRESS_NGINX_VERSION#controller-}@"; then
  echo "ingress-nginx ${INGRESS_NGINX_VERSION} already installed"
else
  kubectl apply -f "https://raw.githubusercontent.com/kubernetes/ingress-nginx/${INGRESS_NGINX_VERSION}/deploy/static/provider/cloud/deploy.yaml"
  kubectl -n ingress-nginx wait --for=condition=complete job --all --timeout=300s
fi
kubectl -n ingress-nginx rollout status deploy/ingress-nginx-controller --timeout=300s
# Response compression (GQ06, A-GZIP): the controller ConfigMap, applied every run (idempotent, no restart needed).
kubectl apply -f "${REPO:-$(git rev-parse --show-toplevel)}/deploy/platform/ingress-nginx/controller-config.yaml"
echo "waiting for the LoadBalancer address"
for _ in $(seq 1 60); do
  IP="$(kubectl -n ingress-nginx get svc ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null || true)"
  [ -n "$IP" ] && break
  sleep 2
done
echo "ingress-nginx LoadBalancer: ${IP:-none}"

# 6. Port holder. ServiceLB publishes 80/443 with iptables rules only, so no process listens on them
# and the localhost forwarding of WSL (or OrbStack) never opens them on the host. A tiny systemd service holds listening
# sockets on 80 and 443; traffic is still DNAT-ed to ingress-nginx before it reaches these sockets.
log "port holder (80/443 -> host localhost forwarding)"
sudo tee /usr/local/bin/taxfiller-port-holder.py >/dev/null <<'PY'
import socket
import time

held = []
for port in (80, 443):
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(("0.0.0.0", port))
    s.listen(8)
    held.append(s)
while True:
    time.sleep(3600)
PY
sudo tee /etc/systemd/system/taxfiller-port-holder.service >/dev/null <<'UNIT'
[Unit]
Description=Hold listening sockets on 80 and 443 so WSL or OrbStack forwards them to the host localhost
After=network.target

[Service]
ExecStart=/usr/bin/python3 /usr/local/bin/taxfiller-port-holder.py
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now taxfiller-port-holder >/dev/null 2>&1
sudo systemctl restart taxfiller-port-holder
sleep 2
ss -ltn | grep -E ':(80|443)\s' || true

# 7. metrics-server (Y03). Diagnosis: the kubelet answers /metrics/resource in 9 to 12 s while the VM is
# busy (pods starting, load 4 on a small VM), longer than the 10 s scrape timeout of the packaged
# metrics-server, so every scrape fails ("timeout to access kubelet") and the readiness probe says
# "no metrics to serve", also after a k3s restart. Network and TLS are fine (5 ms). Fix: scrape
# timeout 40 s, resolution 60 s. k3s rewrites its packaged manifest on restart, so patch here
# (idempotent; this script runs after every install and k3s restart).
log "metrics-server (kubectl top)"
if ! kubectl -n kube-system get deploy metrics-server -o jsonpath='{.spec.template.spec.containers[0].args}' | grep -q kubelet-request-timeout; then
  kubectl -n kube-system patch deploy metrics-server --type=json -p='[
   {"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-request-timeout=40s"},
   {"op":"replace","path":"/spec/template/spec/containers/0/args/4","value":"--metric-resolution=60s"}]'
  kubectl -n kube-system rollout status deploy/metrics-server --timeout=180s
fi
for _ in $(seq 1 40); do
  kubectl top nodes >/dev/null 2>&1 && break
  sleep 5
done
kubectl top nodes || echo "metrics-server is still warming up; retry 'kubectl top nodes' in a minute"

log "done"
kubectl get pods -A
