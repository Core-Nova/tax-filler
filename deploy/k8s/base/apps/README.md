# Application manifests

One folder per component, all in namespace `taxfiller`, each applicable alone (`kubectl apply -k`):

- `identity-service/`, `tax-engine/`, `filing-service/`, `submission-service/`, `bff/`, `client/`: Deployment, Service, ConfigMap
- `document-service/`: the API (`document-service`, port 8085, readiness `/health/ready`) and the scan worker
  (`document-worker`, same image, command `python -m docscan.worker`, no port, no Service); ConfigMap
  `document-service-config`. The worker's egress is limited by `policies` to DNS, PostgreSQL, NATS and S3; nothing
  may reach it. Image: `scripts/docker-build-all.sh --push document-service`
- `notification-service/`: Deployment (port 8086, actuator probes), Service, ConfigMap; consumes `notify.email.requested`
  from NATS and sends over SMTP (Mailpit in the data namespace until a mail provider is chosen). Nothing may reach
  it (no ingress rule); egress is limited to DNS, PostgreSQL, NATS and Mailpit by `policies`. `/dev/templates`
  exists only under the `dev` Spring profile, which no manifest sets. Image:
  `scripts/docker-build-all.sh --push notification-service`
- `admin-web/`: Deployment, Service for the admin panel (static files, nginx); its Ingress is `ingress/admin-ingress.yaml`
- `admin-service/`: Deployment, Service, ConfigMap; not yet listed in `base/kustomization.yaml` (add it once the image is built and the first service reads flags from it)
- `audit-service/`: Deployment, Service, ConfigMap (port 8090, database `audit`); not yet listed in `base/kustomization.yaml` (add it with its overlay patches in `scripts/k8s-gen-overlays.mjs` and a NetworkPolicy hop from the BFF once the image is pushed)
- `practice-service/`: Deployment, Service, ConfigMap (port 8091, database `practice`, AX06); not yet listed in `base/kustomization.yaml` (add it with its overlay patches, `PRACTICE_FLAGS_ENABLED`, and a NetworkPolicy hop from the BFF once the image is pushed)
- `work-service/`: Deployment, Service, ConfigMap (port 8092, database `work`, AX07); not yet listed in `base/kustomization.yaml` (add it with its overlay patches, `WORK_FLAGS_ENABLED`, and a NetworkPolicy hop from the BFF once the image is pushed)
- `conversation-service/`: Deployment, Service, ConfigMap (port 8093, database `conversation`, AX08); needs `CONVERSATION_BODY_KEYS` and `CONVERSATION_BODY_KEY_ACTIVE` in `app-credentials` and the optional secret `conversation-inbound` (`SIGNING_SECRET`); not yet listed in `base/kustomization.yaml` (add it with its overlay patches, `CONVERSATION_FLAGS_ENABLED`, a NetworkPolicy hop from the BFF and the gateway route for `/webhooks/mail/*` once the image is pushed)
- `compliance-service/`: Deployment, Service, ConfigMap (port 8094, database `compliance`, AX09); needs `COMPLIANCE_FIELD_KEYS` and `COMPLIANCE_FIELD_KEY_ACTIVE` in `app-credentials`; not yet listed in `base/kustomization.yaml` (add it with its overlay patches, `COMPLIANCE_FLAGS_ENABLED` and a NetworkPolicy hop from the BFF once the image is pushed)
- `billing-service/`: Deployment, Service, ConfigMap (port 8096, database `billing`, AX10 firm invoicing and payments; reads engagement fees from practice-service at `BILLING_PRACTICE_URL`; the optional secret `billing-payments` (`WEBHOOK_SECRET`) signs the payment provider's webhook); not yet listed in `base/kustomization.yaml` (add it with its overlay patches, `BILLING_FLAGS_ENABLED`, NetworkPolicy hops from the BFF and to practice-service and the gateway route for `/webhooks/payments/*` once the image is pushed)
- `insights-service/`: Deployment, Service, ConfigMap (port 8095, database `insights`, AX12 read models fed by the firm events; set `INSIGHTS_REBUILD_ON_START=true` once to replay the streams); not yet listed in `base/kustomization.yaml` (add it with its overlay patches, `INSIGHTS_FLAGS_ENABLED` and a NetworkPolicy hop from the BFF once the image is pushed)
- `kong/`: DB-less Kong, declarative config in `kong.yml` (ConfigMap generated with a hash suffix)
- `ingress/`: Ingress for `taxfiller.localhost` (TLS secret `taxfiller-tls`, class `nginx`), and `taxfiller-events` for the firm event stream `/api/firm/v1/events` (SSE: proxy buffering off, read and send timeouts of an hour; annotations are per Ingress, hence its own object)
- `policies/`: NetworkPolicies (default deny ingress plus the allowed hops). The firm services (practice, work, conversation, compliance, insights, billing) each have an `allow-to-<name>` policy: the BFF; Kong for the three provider webhooks (conversation, billing, practice); billing and conversation to practice, conversation to work, insights to billing; all six may fetch identity's keys. Their NATS and Redis hops are covered by `allow-from-taxfiller` in the data namespace. The firm services are still not listed in `kustomization.yaml`, so these policies and `INSIGHTS_BILLING_URL` (insights reads invoice totals from billing, `http://billing-service.taxfiller.svc:8096`) take effect, and need their overlay patches, when they are.

Browser uploads: `../data/s3-ingress.yaml` exposes SeaweedFS S3 for the bucket `documents` only, at
`https://s3.<host>/documents/...` (own certificate `taxfiller-s3-tls` in the data namespace, NetworkPolicy
ingress-nginx -> seaweedfs:8333). `document-service-config` sets `S3_PUBLIC_ENDPOINT` to that host; upload URLs are
signed for it, server-side S3 calls keep `S3_ENDPOINT`.

Secrets come from the overlay: `data-credentials` and `app-credentials` (see the root README, section
"Kubernetes (k3s in the VM)").
