#!/usr/bin/env bash
# Lists objects of risky kinds in each per-app kustomization (k8s:down deletes exactly these).
export KUBECONFIG="$HOME/.kube/config"
R="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}/deploy/k8s/base/apps"
for a in identity-service tax-engine filing-service submission-service document-service notification-service bff client kong ingress policies; do
  kubectl kustomize "$R/$a" | grep -E '^kind: (Namespace|StatefulSet|PersistentVolumeClaim|Secret)$' | sed "s/^/$a: /"
done
echo render-done
