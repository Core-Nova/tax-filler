# admin

The admin panel: a web app (React 18-style SPA on React 19, Vite, TypeScript, react-router) for people who run
the platform. It is separate from the taxpayer app: its own pod, its own OIDC client `taxfiller-admin`, its own
session cookie `tf_admin`, and it talks only to the `/api/admin/**` routes of the [BFF](../bff/README.md).
Contract and rules for agents: [SKILL.md](SKILL.md). It never shows tax data.

## Roles and sections

| Role      | May use                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------- |
| `ADMIN`   | everything                                                                                         |
| `SUPPORT` | Users only: find by exact email, status, resend verification, lock and unlock, sign out everywhere |
| `ANALYST` | Usage and Reports only, no users                                                                   |

The left navigation lists only the sections the role may use (Overview, Feature flags, Users, Usage, Reports,
Email, System, Audit). A section a later phase builds shows a short "Coming in phase" page. The BFF and the
upstream services check roles again, so hiding a link is a convenience, not the control.

## Run locally

```bash
pnpm infra:up                                   # Redis (and the rest)
# identity-service on :8081, admin-service on :8087 (flags), the BFF with the admin origin set:
ADMIN_APP_ORIGIN=http://localhost:8088 pnpm --filter @taxfiller/bff start    # port 8080
pnpm --filter @taxfiller/admin dev                                           # http://localhost:8088
```

Open http://localhost:8088. The dev server proxies `/api` to the BFF (`ADMIN_BFF_URL`, default
`http://localhost:8080`), so the browser sees one origin and the BFF's rule "answer only to
`ADMIN_APP_ORIGIN`" holds. Sign-in redirects to identity (client `taxfiller-admin`; the second factor is
enforced by identity) and back to `/api/admin/auth/callback`.

```bash
pnpm --filter @taxfiller/admin test         # vitest + Testing Library
pnpm --filter @taxfiller/admin typecheck
pnpm --filter @taxfiller/admin build        # dist/
```

## Layout

```
src/app/         App (session, gate, routes)          src/pages/       one thin component per route
src/components/  AppShell and shared UI               src/api/http.ts  fetch with CSRF header, problem+json errors
src/features/<feature>/{components,hooks,api,model}   session, flags, users (X16)
src/styles/      global.css with the Indigo tokens (light, dark through prefers-color-scheme)
```

Image: `apps/admin/Dockerfile` (nginx-unprivileged, port 8080, build context is the repository root;
`scripts/docker-build-all.sh --push admin-web`); manifests in `deploy/k8s/base/apps/admin-web` and the Ingress
`taxfiller-admin` (host `admin.taxfiller.localhost`; address allow list in prod, see
[deploy/README.md](../../deploy/README.md)).
