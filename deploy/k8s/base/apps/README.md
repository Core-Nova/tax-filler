# Application manifests

One folder per component, all in namespace `taxfiller`, each applicable alone (`kubectl apply -k`):

- `identity-service/`, `tax-engine/`, `filing-service/`, `submission-service/`, `bff/`, `client/`: Deployment, Service, ConfigMap
- `document-service/`: the API (`document-service`, port 8085, readiness `/health/ready`) and the scan worker
  (`document-worker`, same image, command `python -m docscan.worker`, no port, no Service); ConfigMap
  `document-service-config`. The worker's egress is limited by `policies` to DNS, PostgreSQL, NATS and S3; nothing
  may reach it. Image: `scripts/docker-build-all.sh --push document-service`
- `notification-service/`: Deployment, Service, ConfigMap; not yet listed in `base/kustomization.yaml` (add it, with `policies/` unchanged, once the image is built and the first publisher is deployed)
- `admin-web/`: Deployment, Service for the admin panel (static files, nginx); its Ingress is `ingress/admin-ingress.yaml`
- `admin-service/`: Deployment, Service, ConfigMap; not yet listed in `base/kustomization.yaml` (add it once the image is built and the first service reads flags from it)
- `kong/`: DB-less Kong, declarative config in `kong.yml` (ConfigMap generated with a hash suffix)
- `ingress/`: Ingress for `taxfiller.localhost` (TLS secret `taxfiller-tls`, class `nginx`)
- `policies/`: NetworkPolicies (default deny ingress plus the allowed hops)

Secrets come from the overlay: `data-credentials` and `app-credentials` (see the root README, section
"Kubernetes (k3s in the VM)").
