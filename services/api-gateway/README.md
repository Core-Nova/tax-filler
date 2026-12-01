# api-gateway

Not built yet; see [SKILL.md](SKILL.md).

Planned: the edge: Kong in DB-less mode doing routing, JWT verification and rate limiting. Until then Kong runs from the declarative config in `deploy/k8s/base/apps/kong` (see [deploy/k8s/base/apps](../../deploy/k8s/base/apps/README.md)).

When code lands, replace this page with build, run, test and configuration instructions and keep the
[code guidelines](../../docs/engineering/code-guidelines.md) layout.

## Run on macOS, Linux or Windows

There is nothing to run locally in way A: the apps call the BFF and the services directly. Kong runs only in the
Kubernetes set-up (way C), from `deploy/k8s/base/apps/kong`; start it with `pnpm k8s:up` on any OS, see the
[root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host).
