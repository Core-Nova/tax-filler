# Deployment

Kubernetes manifests (Kustomize) for the single-node k3s cluster in the WSL 2 VM.

| Path | What it holds |
| --- | --- |
| `k8s/base/namespaces.yaml`, `k8s/base/kustomization.yaml` | Namespaces and the base kustomization |
| `k8s/base/cert-manager/` | Certificate issuers (self-signed CA chain) |
| `k8s/base/data/` | PostgreSQL, Redis, NATS, SeaweedFS, Mailpit and their network policy |
| [k8s/base/apps/](k8s/base/apps/README.md) | One folder per application, Kong, ingress, network policies |
| `k8s/overlays/local-vm/` | The overlay that is applied; secrets come from git-ignored `.env` files created from the `.example` files |

Bring-up, checks and the resource budget are described in the [repository README](../README.md),
section Kubernetes. Scripts: [scripts/README.md](../scripts/README.md). Index of every document:
[docs/README.md](../docs/README.md).
