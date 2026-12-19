# Umami: cookieless product analytics (OP03)

Umami 2 (image `ghcr.io/umami-software/umami:postgresql-v2.19.0`) with its own PostgreSQL (`postgres:17.6-alpine`) holds
aggregated page views of the app by **route template**, and admin-service shows page views, visitors and the top route
templates per period on the admin panel's **Usage** screen. **Written and validated offline; not installed**: the owner
runs the install script once hosting and privacy are signed off (see "Open decisions"). Nothing sends page views to it
yet: the app's sender is a follow-up (below), so even after an install the Usage panel shows zero until that lands.

**Nothing is collected or read until switched on twice**: admin-service calls Umami only when `UMAMI_URL` and
`UMAMI_WEBSITE_ID` are set **and** the flag `ops.product_analytics` (default off) is on. Otherwise the summary says
`analytics.status: off` and the Usage screen says the analytics source is unavailable; the counters are unaffected.

| File                                                   | What                                                                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `namespace.yaml`, `pvc.yaml`                           | namespace `umami` (Pod Security `restricted`), volume `umami-postgres` (2 Gi)                                                    |
| `postgres.yaml`                                        | PostgreSQL 17, one pod (Recreate), role and database `umami`, password from the Secret                                           |
| `umami.yaml`                                           | Umami, one pod, telemetry and update check off, no client IP header; Service `umami` port 80                                     |
| `certificate.yaml`                                     | certificate for `analytics.taxfiller.localhost` (issuer `taxfiller-ca`)                                                          |
| `networkpolicy.yaml`                                   | ingress and egress denied by default; database only from Umami; Umami only from ingress-nginx and admin-service; egress DNS + DB |
| `ingress/`                                             | applied **last** by the installer: `analytics.taxfiller.localhost` (UI only) with the admin allow list                           |
| `umami.env.example`                                    | template of the git-ignored `umami.env` (made by the installer, mode 600)                                                        |
| `scripts/vm-k8s-umami.sh`, `scripts/vm-umami-check.sh` | install (owner) and offline checks                                                                                               |

## Choices

- **Self-hosted, own PostgreSQL**, like GlitchTip (OP01): no third-party host, page-view aggregates kept apart from tax data
  (own credentials and volume, removed with the namespace). Umami 2 needs PostgreSQL (or MySQL); there is no SQLite mode.
- **No cookies, no personal data**: Umami sets no cookie. The sender (follow-up) sends route templates only, never an id,
  number, e-mail address, EGN or query string, and no user id. admin-service checks again (`RouteTemplateFilter`): a path
  that is not a clean template is shown only as `(other)`.
- **Closed egress**: the NetworkPolicy lets Umami reach DNS and its own database, nothing else, so no setting can make it
  phone home. `DISABLE_TELEMETRY` and `DISABLE_UPDATES` are set as well.
- **No visitor addresses**: `CLIENT_IP_HEADER` is not set, so Umami sees only the in-cluster sender's address. Visitor
  counts are therefore not meaningful until the owner decides otherwise ("Open decisions"); the screen labels them an estimate.
- **UI host `analytics.taxfiller.localhost`** like `errors.` and `status-admin.`: behind the admin allow list (`ADMIN_ALLOW`
  in `scripts/k8s-gen-overlays.mjs`) and Umami's login. The collect endpoint is not exposed to browsers.
- **admin-service reads with a view-only account** over the Service `http://umami.umami.svc` and caches a result for 60 s.
- Sizes for one VM: Umami 192 Mi requested (limit 512 Mi), PostgreSQL 96 Mi (limit 256 Mi).

## Install (owner, after "Open decisions")

```bash
pnpm k8s:mem                          # about 290 Mi requested in all
pnpm vm vm-umami-check.sh             # offline: kustomize, kubeconform -strict, secret and privacy checks, Kyverno CLI
pnpm vm vm-k8s-umami.sh               # env file, Secret, workload, replace the default admin password, then the Ingress
```

### After the install

1. Sign in at https://analytics.taxfiller.localhost (account `admin`, password `UMAMI_ADMIN_PASSWORD` in `umami.env`).
2. Settings, Websites, Add: name `taxfiller`, domain the app's host. Copy the website id (a UUID).
3. Settings, Users, Add: `UMAMI_READER_USERNAME` / `UMAMI_READER_PASSWORD` from `umami.env`, role **view-only**, and give it
   access to the website (in Umami 2 through a team the website belongs to) [verify: how 2.19 grants a view-only user one website].
4. Put `UMAMI_WEBSITE_ID`, `UMAMI_USERNAME`, `UMAMI_PASSWORD` into the environment's `app-secrets.env` (Secret
   `app-credentials`, optional keys) and set `analytics: true` for that environment in `scripts/k8s-gen-overlays.mjs`, then
   `pnpm k8s:gen`. The generator refuses this while admin-service is not deployed (it is not in `base/apps` yet).
5. Turn on `ops.product_analytics` in the admin panel (Flags) for that environment.

Local development (no cluster): run Umami however you like and start admin-service with `UMAMI_URL`, `UMAMI_WEBSITE_ID`,
`UMAMI_USERNAME`, `UMAMI_PASSWORD` set; turn the flag on in the admin panel.

### Unverified against a running image [verify]

Nothing below could be checked offline; all of it is isolated in `services/admin-service/.../client/UmamiAnalyticsClient.kt`
(API) or in this folder (image):

- API: `POST /api/auth/login` answers `{token, user: {id}}`; `GET /api/websites/{id}/stats?startAt&endAt` (epoch ms) answers
  `{pageviews: {value}, visitors: {value}}` (bare numbers are read too); `GET /api/websites/{id}/metrics?...&type=url` answers
  `[{x, y}]` (`type=path` in later releases: change `PATH_METRIC`); a token stays valid between calls (the client signs in
  again once on 401); `POST /api/users/{id}` with `{password}` changes a password (installer).
- Image: user id 1001, starts with a read-only root file system (only `/tmp` and `/app/.next/cache` writable; if not, find
  the path in the pod log and add an `emptyDir`), runs its migrations with `DATABASE_URL`, answers `GET /api/heartbeat`,
  honours `DISABLE_TELEMETRY` and `DISABLE_UPDATES`, and the default login is `admin` / `umami`.

## Open decisions (owner)

1. **Hosting**: Umami in the cluster as written (default), or not at all.
2. **Visitors**: keep no visitor address (default: visitor numbers are not meaningful) or let the BFF pass the client
   address to Umami (`CLIENT_IP_HEADER`), which gives daily-hashed visitor estimates and country/city lookups (more data;
   needs the notice sentence below and a DPIA line).
3. **Legal basis and consent**: route-template page counts without cookies and without the address are argued to need no
   consent (no access to the terminal device beyond what the page view needs) [verify with counsel]; if the owner prefers
   consent, the sender is gated on a consent purpose as well as the flag.
4. **Retention**: Umami keeps data until deleted; decide a period (for example 13 months) and a monthly cleanup job.

## Owner follow-up: notice texts (not changed here)

The notices in `docs/legal` are not edited by this item. Before `ops.product_analytics` is turned on for real users, the
privacy notice (both languages, section 2, and section 4 if a processor is involved) and the cookie notice (which today
says no analytics) need a sentence such as:

> "We count which screens of the app are opened, by screen type only (for example 'case review'), with our own
> self-hosted analytics tool. It sets no cookies, stores no IP address and no identifier of you or your case, and the
> counts are used only in aggregate to improve the service."

Bulgarian text, legal basis (legitimate interest, Art. 6(1)(f)) and retention to be written with the owner; raise the
versions in `docs/legal/versions.yaml` in the same change.

## Follow-up: the app's sender (apps/client, not in this item)

Plan for the item that adds the sender (it also adds the BFF to `networkpolicy.yaml` here and sets the flag `client: true`):

1. **BFF route** `POST /api/analytics/view` with body `{route}` only: zod-validates `route` against the same template rule
   as admin-service (`/`, lower-case words, `[param]`, `:param`; at most 120 characters), answers 204 always (also when off),
   and forwards to Umami `POST /api/send` (`{type: "event", payload: {website, hostname, url: route, language}}`
   [verify]) from the server, with a fixed User-Agent and **no** client address, cookie, referrer, title or user id; only
   when `ops.product_analytics` is on and `UMAMI_WEBSITE_ID` is set. Rate-limited per session.
2. **Client** (`src/features/analytics/`): one hook on Expo Router's navigation state that takes the **route template**
   from the matched route file (`useSegments()` joined, for example `/cases/[id]`), never `usePathname()` and never
   search params; sends one call per screen change, fire-and-forget, no retries, no queue.
3. **Gates**, all required: the flag `ops.product_analytics` (from the BFF's client flags), `navigator.doNotTrack === "1"`
   or `navigator.globalPrivacyControl === true` (web) turns it off, and, if the owner chooses consent (decision 3), the
   consent purpose. Native apps send only with the flag (and consent if chosen).
4. **Tests**: a route with an id gives its template; DNT and GPC send nothing; flag off sends nothing; the BFF drops a body
   with anything but `route`, refuses a non-template route, and never forwards an address.

## Kyverno

The image prefix `ghcr.io/umami-software/umami:` is in `deploy/platform/kyverno/policy-src/image-registries.yaml`
(`postgres:` was already there); the namespace `umami` is an Audit namespace of the generated policies (`KYVERNO_EXTRA_AUDIT`
in `scripts/k8s-gen-overlays.mjs`).

## Removal

Turn `ops.product_analytics` off first, then
`kubectl delete -k deploy/platform/umami/ingress; kubectl delete -k deploy/platform/umami` (the volume goes with the
namespace; `umami.env` stays until deleted).
