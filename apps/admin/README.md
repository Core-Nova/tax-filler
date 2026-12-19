# admin

The admin panel: a web app (React 18-style SPA on React 19, Vite, TypeScript, react-router) for people who run
the platform. It is separate from the taxpayer app: its own pod, its own OIDC client `taxfiller-admin`, its own
session cookie `tf_admin`, and it talks only to the `/api/admin/**` routes of the [BFF](../bff/README.md).
Contract and rules for agents: [SKILL.md](SKILL.md). It never shows tax data.

## Run on macOS, Linux or Windows

Port **8088**. Needs Node 22 and pnpm, `pnpm install` at the root, `pnpm infra:up`, identity-service (:8081),
admin-service (:8087) and the BFF started with `ADMIN_APP_ORIGIN=http://localhost:8088` (steps under "Run locally").
`pnpm dev:stack` starts the services; start the BFF by hand with that variable, then `pnpm --filter @taxfiller/admin dev`.
Container image: `docker build -f apps/admin/Dockerfile -t taxfiller/admin-web:dev .` from the root (Windows:
`pnpm vm docker-build-all.sh admin-web`). Set-up of the tools: [root README, Getting started](../../README.md#getting-started).

## Roles and sections

| Role      | May use                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------- |
| `ADMIN`   | everything                                                                                         |
| `SUPPORT` | Users only: find by exact email, status, resend verification, lock and unlock, sign out everywhere |
| `ANALYST` | Overview, Usage and Reports only, no users                                                         |

The left navigation lists only the sections the role may use (Overview, Feature flags, Users, Usage, Reports,
Email, System, Rule packs, Audit). System (PV22) lists the version and commit of every service with drift; Rule packs
(CY07) publishes and opens, closes or retires tax-engine rule pack versions, each change approved by a second admin; Email and Audit
show a short "Coming in phase" page until they are built. The BFF and the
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
pnpm --filter @taxfiller/admin depcruise    # layer rules and cycles (CE03), baseline in .dependency-cruiser-known-violations.json
pnpm --filter @taxfiller/admin build        # dist/
```

## Layout

```
src/app/         App, AppShell (session, routes)      src/pages/       one thin component per route
src/components/  shared UI                            src/api/http.ts  fetch with CSRF header, problem+json errors
src/features/<feature>/{components,hooks,api,model}   session, flags, users (X16), usage (X15, X17), system (PV22), packs (CY07)
src/styles/      global.css with the Indigo tokens (light, dark through prefers-color-scheme)
```

Image: `apps/admin/Dockerfile` (nginx-unprivileged, port 8080, build context is the repository root;
`scripts/docker-build-all.sh --push admin-web`); manifests in `deploy/k8s/base/apps/admin-web` and the Ingress
`taxfiller-admin` (host `admin.taxfiller.localhost`; address allow list in prod, see
[deploy/README.md](../../deploy/README.md)).

## Overview, Usage and Reports (X15, X17)

`src/features/usage`, ADMIN and ANALYST only (SUPPORT neither sees the tiles nor can open the sections; the BFF
refuses it too). Overview: stat tiles for today, 7 and 30 days (sign-ups, verified, returns started, first
answers, documents scanned, emails sent and failed). Usage: date range (default last 30 days, at most 366, same
rules as the BFF) and optional tax year; funnel bars relative to the first step with count and share of the
previous step; hand-rolled SVG lines for sign-ups and returns started with a hidden table as text alternative;
scanner results with shares; fields corrected as a share of fields confirmed. Reports: pick a month, totals per
metric (sum of the daily rows), "Download CSV" built in the browser (`taxfiller-usage-YYYY-MM.csv`, `day` plus
one numeric column per metric). All three have loading, empty ("No activity in this period") and error states.
Numbers use the `en-GB` locale. The error rate is not shown: no such metric exists yet. The Usage screen also has a
"Product analytics" card (OP03): page views and visitors for today, 7 and 30 days and the top route templates of 30 days,
from the summary's `analytics` field (self-hosted Umami through admin-service); when that is off, missing or down it says
the analytics source is unavailable and the counters above are unaffected.
