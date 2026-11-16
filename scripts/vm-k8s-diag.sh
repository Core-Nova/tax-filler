#!/usr/bin/env bash
# Prints the state of pods that are not Ready, with their recent events and logs.
export KUBECONFIG="$HOME/.kube/config"
kubectl get pods -A --no-headers | awk '$3 !~ /^([0-9]+)\/\1$/ && $4 != "Completed" {print $1, $2, $3, $4, $5}' | while read -r ns pod ready status restarts; do
  echo "== $ns/$pod ready=$ready status=$status restarts=$restarts"
  kubectl -n "$ns" describe pod "$pod" | sed -n '/Events:/,$p' | tail -8
  kubectl -n "$ns" logs "$pod" --tail=8 2>&1 | tail -8
done
echo diag-done
