# Application manifests

One folder per component, all in namespace `taxfiller`, each applicable alone (`kubectl apply -k`):

- `identity-service/`, `tax-engine/`, `filing-service/`, `submission-service/`, `bff/`, `client/`: Deployment, Service, ConfigMap
- `document-service/`: the API (`document-service`, port 8085, readiness `/health/ready`) and the scan worker
  (one per scanned country, `document-worker-bg` for Bulgaria: own image `document-worker-bg` with only that country's
  OCR languages, `python -m docscan.worker`, no Service, `/metrics` on 9102 for the queue depth, CY14); ConfigMap
  `document-service-config`. A worker's egress is limited by `policies` to DNS, PostgreSQL, NATS and S3; only
  `monitoring` and `keda` may reach its metrics port. Images: `scripts/docker-build-all.sh --push document-service
  document-worker-bg`
- `notification-service/`: Deployment (port 8086, actuator probes), Service, ConfigMap; consumes `notify.email.requested`
  from NATS and sends over SMTP (Mailpit in the data namespace until a mail provider is chosen). Nothing may reach
  it (no ingress rule); egress is limited to DNS, PostgreSQL, NATS, Mailpit and identity-service (signing keys, the recipient's address) by `policies`. `/dev/templates`
  exists only under the `dev` Spring profile, which no manifest sets. Image:
  `scripts/docker-build-all.sh --push notification-service`
- `admin-web/`: Deployment, Service for the admin panel (static files, nginx); its Ingress is `ingress/admin-ingress.yaml`
- `admin-service/`: Deployment, Service, ConfigMap; not yet listed in `base/kustomization.yaml` (add it once the image is built and the first service reads flags from it)
- `audit-service/`: Deployment, Service, ConfigMap (port 8090, database `audit`); not yet listed in `base/kustomization.yaml` (add it with its overlay patches in `scripts/k8s-gen-overlays.mjs` and a NetworkPolicy hop from the BFF once the image is pushed)
- `practice-service/`: Deployment, Service, ConfigMap (port 8091, database `practice`, AX06; asks identity-service for portal invitations at `PRACTICE_IDENTITY_URL`)
- `work-service/`: Deployment, Service, ConfigMap (port 8092, database `work`, AX07)
- `conversation-service/`: Deployment, Service, ConfigMap (port 8093, database `conversation`, AX08); needs `CONVERSATION_BODY_KEYS` and `CONVERSATION_BODY_KEY_ACTIVE` in `app-credentials` and the optional secret `conversation-inbound` (`SIGNING_SECRET`)
- `compliance-service/`: Deployment, Service, ConfigMap (port 8094, database `compliance`, AX09); needs `COMPLIANCE_FIELD_KEYS` and `COMPLIANCE_FIELD_KEY_ACTIVE` in `app-credentials`
- `billing-service/`: Deployment, Service, ConfigMap (port 8096, database `billing`, AX10 firm invoicing and payments; reads engagement fees from practice-service at `BILLING_PRACTICE_URL`; the optional secret `billing-payments` (`WEBHOOK_SECRET`) signs the payment provider's webhook)
- `insights-service/`: Deployment, Service, ConfigMap (port 8095, database `insights`, AX12 read models fed by the firm events; set `INSIGHTS_REBUILD_ON_START=true` once to replay the streams)
- `kong/`: DB-less Kong, declarative config in `kong.yml` (ConfigMap generated with a hash suffix)
- `ingress/`: Ingress for `taxfiller.localhost` (TLS secret `taxfiller-tls`, class `nginx`), and `taxfiller-events` for the firm event stream `/api/firm/v1/events` (SSE: proxy buffering off, read and send timeouts of an hour; annotations are per Ingress, hence its own object)
- `policies/`: NetworkPolicies (default deny ingress plus the allowed hops). The firm services (practice, work, conversation, compliance, insights, billing) each have an `allow-to-<name>` policy: the BFF; Kong for the three provider webhooks (conversation, billing, practice); billing and conversation to practice, conversation to work, insights to billing; all six may fetch identity's keys. Their NATS and Redis hops are covered by `allow-from-taxfiller` in the data namespace. The firm services are listed in `kustomization.yaml` and have their overlay patches in `scripts/k8s-gen-overlays.mjs`; `INSIGHTS_BILLING_URL` is insights' read of invoice totals from billing. Their `*_FLAGS_ENABLED` are switched on only in `overlays/local-vm`; the generated environments keep the firm features off (404) until the owner turns them on.

Browser uploads: `../data/s3-ingress.yaml` exposes SeaweedFS S3 for the bucket `documents` only, at
`https://s3.<host>/documents/...` (own certificate `taxfiller-s3-tls` in the data namespace, NetworkPolicy
ingress-nginx -> seaweedfs:8333). `document-service-config` sets `S3_PUBLIC_ENDPOINT` to that host; upload URLs are
signed for it, server-side S3 calls keep `S3_ENDPOINT`.

Secrets come from the overlay: `data-credentials` and `app-credentials` (see the root README, section
"Kubernetes (k3s in the VM)").
