#!/usr/bin/env bash
# Applies the local-vm overlay and waits for the data stores and the bucket Job. Idempotent.
# Run from Windows:
#   wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-data.sh | bash"
set -euo pipefail
export KUBECONFIG="$HOME/.kube/config"
REPO=/mnt/c/Users/fiher/coding/tax-filler
OVERLAY="$REPO/deploy/k8s/overlays/local-vm"

if [ ! -f "$OVERLAY/secrets.env" ]; then
  cp "$OVERLAY/secrets.env.example" "$OVERLAY/secrets.env"
  echo "created secrets.env from the example (development values)"
fi

# Jobs are immutable; recreate the bucket Job so re-applies always work.
kubectl -n taxfiller-data delete job seaweedfs-buckets --ignore-not-found --wait=true

kubectl apply -k "$OVERLAY"

for s in postgres redis nats seaweedfs mailpit; do
  kubectl -n taxfiller-data rollout status statefulset/$s --timeout=300s
done
kubectl -n taxfiller-data wait --for=condition=complete job/seaweedfs-buckets --timeout=300s
kubectl -n taxfiller-data logs job/seaweedfs-buckets | tail -3

kubectl -n cert-manager wait --for=condition=Ready certificate/taxfiller-local-ca --timeout=120s
kubectl -n taxfiller wait --for=condition=Ready certificate/taxfiller-tls --timeout=120s

# Serve the CA-issued certificate as ingress-nginx's default certificate, so https://taxfiller.localhost
# presents it even before any Ingress exists (an Ingress with tls.secretName taxfiller-tls also works).
if ! kubectl -n ingress-nginx get deploy ingress-nginx-controller -o jsonpath='{.spec.template.spec.containers[0].args}' | grep -q default-ssl-certificate; then
  kubectl -n ingress-nginx patch deploy ingress-nginx-controller --type=json \
    -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--default-ssl-certificate=taxfiller/taxfiller-tls"}]'
  kubectl -n ingress-nginx rollout status deploy/ingress-nginx-controller --timeout=300s
fi

# Export the public CA certificate (not installed into any trust store).
CA_OUT="$REPO/deploy/k8s/local-ca.crt"
kubectl -n cert-manager get secret taxfiller-local-ca -o jsonpath='{.data.ca\.crt}' | base64 -d > "$CA_OUT"
[ -s "$CA_OUT" ] || kubectl -n cert-manager get secret taxfiller-local-ca -o jsonpath='{.data.tls\.crt}' | base64 -d > "$CA_OUT"
echo "CA certificate: deploy/k8s/local-ca.crt"
kubectl get pods -A
