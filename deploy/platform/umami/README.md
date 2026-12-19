# Umami: cookieless product analytics (OP03)

Umami 2 (image `ghcr.io/umami-software/umami:postgresql-v2.19.0`) with its own PostgreSQL (`postgres:17.6-alpine`) holds
aggregated page views of the app by **route template**, and admin-service shows page views, visitors and the top route
templates per period on the admin panel's **Usage** screen. **Written and validated offline; not installed**: the owner
runs the install script once hosting and privacy are signed off (see "Open decisions"). The BFF's sender
(`POST /api/analytics/view`) is built; the app does not call it yet (section "The sender"), so even after an install the
Usage panel shows zero until the app half lands.

**Nothing is collected or read until switched on twice**: the BFF sends and admin-service reads only when `UMAMI_URL`
and `UMAMI_WEBSITE_ID` are set **and** the flag `ops.product_analytics` (default off) is on. Otherwise the summary says
`analytics.status: off` and the Usage screen says the analytics source is unavailable; the counters are unaffected.

| File                                                   | What                                                                                                                                      |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `namespace.yaml`, `pvc.yaml`                           | namespace `umami` (Pod Security `restricted`), volume `umami-postgres` (2 Gi)                                                             |
| `postgres.yaml`                                        | PostgreSQL 17, one pod (Recreate), role and database `umami`, password from the Secret                                                    |
| `umami.yaml`                                           | Umami, one pod, telemetry and update check off, no client IP header; Service `umami` port 80                                              |
| `certificate.yaml`                                     | certificate for `analytics.taxfiller.localhost` (issuer `taxfiller-ca`)                                                                   |
| `networkpolicy.yaml`                                   | ingress and egress denied by default; database only from Umami; Umami only from ingress-nginx, admin-service and the BFF; egress DNS + DB |
| `ingress/`                                             | applied **last** by the installer: `analytics.taxfiller.localhost` (UI only) with the admin allow list                                    |
| `umami.env.example`                                    | template of the git-ignored `umami.env` (made by the installer, mode 600)                                                                 |
| `scripts/vm-k8s-umami.sh`, `scripts/vm-umami-check.sh` | install (owner) and offline checks                                                                                                        |

## Choices

- **Self-hosted, own PostgreSQL**, like GlitchTip (OP01): no third-party host, page-view aggregates kept apart from tax data
  (own credentials and volume, removed with the namespace). Umami 2 needs PostgreSQL (or MySQL); there is no SQLite mode.
- **No cookies, no personal data**: Umami sets no cookie. The sender sends route templates only, never an id,
  number, e-mail address, EGN or query string, and no user id; the BFF refuses anything else with 400. admin-service checks again (`RouteTemplateFilter`): a path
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
   `pnpm k8s:gen`: the BFF gets `UMAMI_URL` and `UMAMI_WEBSITE_ID` (`analyticsSenderPatch`), admin-service also the
   account (`analyticsReaderPatch`). The generator refuses the switch while the overlays do not deploy admin-service: its
   folder is in `deploy/k8s/base/apps/admin-service`, but it is not listed in `base/apps/kustomization.yaml` and not in
   `DEPLOYMENTS` of the generator (deploy/README.md, "Not yet in the base"). Owner, once, before step 4: list
   `admin-service` in `base/apps/kustomization.yaml` and in `DEPLOYMENTS` (wave 1) and in `scripts/k8s-gen-overlays.mjs`
   give it a replica count, then `pnpm k8s:gen`, `pnpm k8s:render`; only then the switch is accepted and the reader part
   applies. Before switching on, run `pnpm k8s:render:analytics`: it builds all three environments with the switch on into a
   scratch folder, validates them (kubeconform in the VM) and checks the built objects; the committed overlays stay as they are.
5. Turn on `ops.product_analytics` in the admin panel (Flags) for that environment.

Local development (no cluster): run Umami however you like, start the BFF with `UMAMI_URL` and `UMAMI_WEBSITE_ID` and
admin-service with `UMAMI_URL`, `UMAMI_WEBSITE_ID`, `UMAMI_USERNAME`, `UMAMI_PASSWORD` set; turn the flag on in the admin
panel.

### Unverified against a running image [verify]

Nothing below could be checked offline; all of it is isolated in `services/admin-service/.../client/UmamiAnalyticsClient.kt`
and `apps/bff/src/clients/umami.ts` (API) or in this folder (image):

- API: `POST /api/auth/login` answers `{token, user: {id}}`; `GET /api/websites/{id}/stats?startAt&endAt` (epoch ms) answers
  `{pageviews: {value}, visitors: {value}}` (bare numbers are read too); `GET /api/websites/{id}/metrics?...&type=url` answers
  `[{x, y}]` (`type=path` in later releases: change `PATH_METRIC`); a token stays valid between calls (the client signs in
  again once on 401); `POST /api/users/{id}` with `{password}` changes a password (installer).
- Collect: `POST /api/send` with `{type: "event", payload: {website, hostname, url, screen}}` records a page view without
  `language`, `referrer` or `title`; the two fixed browser-like User-Agents of the BFF are not classed as bots, and Umami
  derives a mobile or desktop device from them and the screen size.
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

## The sender

### Built: the BFF half

`POST /api/analytics/view` with body `{route}` (contract `contracts/openapi/bff.yaml`, `recordPageView`; code and rules in
`apps/bff/SKILL.md`, section "Product analytics"):

- **Accepts a route template only**: `/`, or segments that are lower-case words (`tax-years`) or placeholders (`[id]`,
  `[...rest]`, `:id`), at most 120 characters; no query string, fragment, trailing `/`, route group (`(tabs)`) or special
  route (`+not-found`). Any other body, or any field besides `route`, is 400 and nothing is forwarded. The rule
  (`apps/bff/src/models/pageView.ts`) is admin-service's `RouteTemplateFilter`, stricter at the edges; change both together.
- **Sends only when all hold**: `UMAMI_URL` and a UUID `UMAMI_WEBSITE_ID` are set, the request has neither `DNT: 1` nor
  `Sec-GPC: 1`, and `ops.product_analytics` is on. Otherwise **204** and no network call, so the app needs no knowledge of
  the configuration. A down or refusing Umami is also 204 (`bff_analytics_views_total{outcome="failed"}`); the route is
  never logged. Over the limit (per session, else per client address; 60 per minute by default) it is 429 with `Retry-After`.
- **Sends** website id, the app's host name, the template and a fixed screen size, with one fixed User-Agent per device
  class (`phone` / `desktop`, derived from the request's User-Agent, which is not passed on). No client address, cookie,
  user or session id, referrer, title, language, trace header or request id.
- Signed in or signed out, no CSRF token needed (like `/api/v1/estimate`).
- The flag is now `client: true`, so the app can read it from `GET /api/v1/flags` and skip the call while it is off.
- Deployment: this folder's NetworkPolicy admits the BFF pods; `analytics: true` in `scripts/k8s-gen-overlays.mjs` hands
  the BFF `UMAMI_URL` and the optional Secret key `UMAMI_WEBSITE_ID` (still refused as a whole while admin-service is not
  deployed; `pnpm k8s:render:analytics` previews the BFF part alone).

### Built: the app half (apps/client)

`src/features/analytics/` (`PageViewTracker` in the root layout; README of apps/client, section "Product analytics"):

- **Template, not address**: `routeTemplate(useSegments())` drops route groups, keeps placeholders, joins with `/`
  (`/cases/[id]`, start page `/`) and gives null for anything the BFF would refuse; its rule is a copy of the BFF's,
  and `apps/client/test/pageViews.test.tsx` keeps the BFF test's table row for row. Never `usePathname()`, the address,
  search params or an id.
- **Once per screen**: one `POST /api/analytics/view` with `{route}` when the template changes (the same template twice
  in a row is one call; coming back after another screen counts again), through `Api.pageView`: one try, no retry, no
  queue, every answer (also 429) and failure ignored, and a failure does not show the offline banner.
- **Gates (all must hold)**: web only (`usePageViews.native.ts` does nothing on iOS and Android); `ops.product_analytics`
  on; neither `navigator.doNotTrack === "1"` nor `navigator.globalPrivacyControl === true`; and the cookie choice allows
  the existing consent purpose `analytics` (`cookies.consent_banner`, V09). The consent gate was applied because that
  purpose already exists: so today **nothing is sent unless `cookies.consent_banner` is on too and the person said yes**.
  If the owner settles decision 3 as "no consent needed", remove the `useConsentAllows('analytics')` line in
  `usePageViews.ts` (and its tests); the consent panel keeps offering `analytics` until `CONSENT_PURPOSES` changes.
- **Nothing stored** on the device (no storage, cookie or id); the session cookie goes to the BFF as on every call and
  the BFF passes none of it on.

### What remains (owner)

1. Decisions 1 to 4 above, in particular 3 (consent or not; see the gate above) and whether the phone app counts at all.
2. The notice texts (section above) and the versions in `docs/legal/versions.yaml`; the cookie notice names no analytics
   purpose yet although the consent panel offers `analytics`.
3. The install (section "Install") and a `UMAMI_WEBSITE_ID`; then turn on `ops.product_analytics` per environment.

## Kyverno

The image prefix `ghcr.io/umami-software/umami:` is in `deploy/platform/kyverno/policy-src/image-registries.yaml`
(`postgres:` was already there); the namespace `umami` is an Audit namespace of the generated policies (`KYVERNO_EXTRA_AUDIT`
in `scripts/k8s-gen-overlays.mjs`).

## Removal

Turn `ops.product_analytics` off first, then
`kubectl delete -k deploy/platform/umami/ingress; kubectl delete -k deploy/platform/umami` (the volume goes with the
namespace; `umami.env` stays until deleted).
