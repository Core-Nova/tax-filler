#!/usr/bin/env bash
# Removes k3s and the local registry container. Leaves Docker Compose alone.
set -uo pipefail
if [ -x /usr/local/bin/k3s-uninstall.sh ]; then sudo /usr/local/bin/k3s-uninstall.sh; else echo "k3s not installed"; fi
docker rm -f taxfiller-registry 2>/dev/null && echo "registry removed" || echo "registry not present"
sudo rm -f /etc/rancher/k3s/registries.yaml
rm -f "$HOME/.kube/config"
echo "done (registry images are gone with the container; Docker Compose untouched)"
