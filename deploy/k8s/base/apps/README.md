# Per-service app manifests (placeholder)

Another task adds the application manifests here, one folder each, and lists them in
`../kustomization.yaml` (the commented `apps/...` lines):

- `identity-service/`
- `tax-engine/`
- `filing-service/`
- `bff/`
- `client/`
- `kong/`
- `ingress/` (Ingress for `taxfiller.localhost`, TLS secret `taxfiller-tls`, class `nginx`)

All go in namespace `taxfiller`. Data credentials are in the secret `data-credentials` (same name
in `taxfiller` and `taxfiller-data`); data services are reachable as `postgres.taxfiller-data`,
`redis.taxfiller-data`, `nats.taxfiller-data`, `seaweedfs.taxfiller-data:8333`,
`mailpit.taxfiller-data:1025`. Images come from `localhost:5000/<name>:<tag>`.
