# ADR 0003: REST BFF, GraphQL in the BFF, or gateway federation

- **Status:** Rejected for GraphQL (GQ06, 2026-12-19, rule below); the REST BFF stays the API of record. Pilot removed on 2026-12-19.
- **Date:** 2026-12-18
- **Deciders:** project owner
- **Design doc:** phase GQ, items GQ01 to GQ06 ("UI · To-do")

> Pilot removed on 2026-12-19: the `bff.graphql` flag, `apps/bff/src/graphql`, `contracts/graphql`, the client's urql
> code, the GraphQL dependencies and `scripts/gq06-measure.mjs` are gone. Paths and commands named below describe the
> pilot as it was measured.

## Context

The client (`apps/client`, one Expo codebase for phone and web, [ADR 0001](0001-one-react-native-codebase.md)) calls
only the BFF (`apps/bff`). The BFF serves screen-shaped REST endpoints described in
[contracts/openapi/bff.yaml](../../contracts/openapi/bff.yaml) (134 paths) and
[contracts/openapi/bff-firm.yaml](../../contracts/openapi/bff-firm.yaml) (123 paths). Client types come from these files
through `@taxfiller/api-types` (openapi-typescript). Kong sits in front and verifies tokens, rate limits per route and
answers CORS. The question is whether GraphQL would serve a person on a slow phone network better, and at what cost.

### What a screen costs today

Counted from the code on 2026-12-18, for a signed-in taxpayer opening the app cold.

**Home** (`app/index.tsx`, `providers.tsx`, `FirmEntry`, `PortalEntry`, `features/home`): 7 requests in 4 sequential
round trips.

| Round trip | Requests                                                                         | Why it waits                                                               |
| ---------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1          | `GET /api/v1/me`                                                                 | The auth provider needs to know who is signed in                           |
| 2          | `GET /api/v1/flags`, `GET /api/v1/jurisdictions`, `GET /api/firm/v1/me`          | Flags and the default country follow the person; `FirmEntry` gates on `me` |
| 3          | `GET /api/portal/v1/home`                                                        | `PortalEntry` renders only after `FirmEntry` said "not a firm member"      |
| 4          | `GET /api/v1/home`, `GET /api/v1/cases` (`/jurisdictions` is a cache hit by now) | `SignedInHome` renders only after both gates                               |

Behind `GET /api/v1/home` the BFF makes 2 sequential rounds to filing-service (list the cases, then the interview, the
missing list and the documents in parallel: 4 calls). `GET /api/v1/cases` lists the cases again. So filing-service is
asked for the case list twice for one Home.

**One questionnaire step** (`features/questionnaire`): already one request. `PUT /api/v1/cases/{id}/answers/{key}`
saves the answer and returns the next step, one call to filing-service behind it. Opening the questionnaire is one
`GET .../interview` (plus `POST /api/v1/cases` when no case is remembered). A section break adds one
`GET .../review` (3 filing reads and 1 submission read in the BFF). Going back is one `GET .../interview?at=`.

The round trips on Home come from the client's gating order, not from REST. The questionnaire is at the floor
already: one round trip per answer.

### What already exists

- **Aggregation in the BFF.** `clients/downstream.ts` wraps every service call: connect and total deadlines, retries
  only for idempotent calls within a retry budget, `Retry-After`, trace headers. `services/fanOut.ts` runs the parts of
  a composed firm screen in parallel, each with its own deadline; a part that fails lands in `partial`, a 403 or 404
  of a secondary part only hides its sections. This is per-screen composition with partial results, which is what a
  GraphQL server gives.
- **Caching on the client.** TanStack Query (`api/query/queryClient.ts`) with stale times by kind: `live` 0 s,
  `list` 30 s, `reference` 10 min; refetch on focus and reconnect; one cache keyed by `api/query/keys.ts`, dropped
  when the person changes.
- **No HTTP caching.** Every `/api` answer is `Cache-Control: no-store` unless a route sets otherwise (page images are
  `private, max-age=300`). There are no conditional GETs (`If-None-Match`). Personal and tax data should stay this way.
- **No response compression** was found in the BFF, Kong or the ingress configuration. GQ06 confirmed it for the BFF itself: an answer to a request with `Accept-Encoding: gzip`
  carries no `Content-Encoding`. Kong OSS has no compression plugin. Fixed at the edge (GQ06 follow-up 2): ingress-nginx compresses JSON and text with gzip and brotli, event streams excluded ([settings](../../deploy/platform/ingress-nginx/README.md)); dev stack and the BFF stay uncompressed.
- **Authorization.** Each service decides for itself: authorize on token `sub`, audit on `act`
  ([design considerations](../../skills/design/design-considerations/SKILL.md), section 4). The BFF checks only that a
  session exists and passes the right token (the acting token while an accountant acts). `@taxfiller/authz` holds the
  permission catalogue, `decide` and `toDecisionRecord`; the BFF uses it for role names and to shape the firm `me`
  answer, not to decide access to data. Services write the `audit.decision.v1` records.

## Options

**A. REST BFF, as now.** Screen-shaped endpoints. Fix the round trips where they are: one bootstrap answer for the
signed-in person (who, flags, firm membership, portal contact), and compression at the edge.

**B. GraphQL in the BFF.** GraphQL Yoga mounted in the BFF next to the REST routes (GQ02), resolvers calling the same
downstream clients with the caller's token. Persisted queries only, with depth and cost limits (GQ03). urql in the
client (GQ04). The schema as SDL in `contracts/graphql` (GQ05), linted and type-generated like the OpenAPI files.

**C. Federation at the gateway.** Each Kotlin service exposes a GraphQL subgraph; a router (Apollo Router, Cosmo or
Hive Gateway; Kong OSS cannot compose) joins them. The BFF would remain for the web session and the token exchange.

## Criteria

Slow phone network means a high round-trip time (about 300 to 600 ms) and low bandwidth. Round trips dominate; bytes
matter on large lists.

| Criterion                   | A. REST BFF                                                                                                     | B. GraphQL in the BFF                                                                                                                                                                                      | C. Gateway federation                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Round trips per screen      | Home 4 today; 2 with a bootstrap answer (or 1 if Home data joins it). Questionnaire step 1                      | Home 2 (the gates still need the person first unless one query carries all). Questionnaire step 1. Same floor as A                                                                                         | Same as B from the client; more hops inside (router → subgraph)                                                                    |
| Bytes per screen            | Whole screen shapes, some fields unused. Compression would cut far more than field selection                    | Only the fields asked for. Persisted query ids keep requests small. Response envelope adds little                                                                                                          | As B                                                                                                                               |
| Caching                     | TanStack Query per resource key, as now. HTTP caching possible per URL for non-personal data (`/jurisdictions`) | urql document cache or Graphcache (normalized); a second cache model to learn and to drop on person change. HTTP caching only with persisted queries over GET                                              | As B, plus the router's own cache rules                                                                                            |
| Per-field authorization     | Not needed: each endpoint relays what the service decided                                                       | Resolvers must not decide. Each resolver calls the owning service with the caller's token; a refusal becomes `null` plus an error for that field, like `fanOut`'s `partial`. No new place for access rules | Each subgraph decides for its own fields, which fits "every service checks for itself", but entity joins across services need care |
| Errors and refusals         | Problem codes per route (`case_changed`, `owner_in_person_required`), mapped once in `routes/problem.ts`        | Codes move into `errors[].extensions`; the client's error handling and the offline answer queue must be rewritten for it                                                                                   | As B, from several subgraphs                                                                                                       |
| Edge controls               | Kong rate limits and logs per route                                                                             | One `/graphql` route: per-operation limits move into the BFF (persisted ids, cost limits); CSRF needs Yoga's prevention plugin with the cookie session                                                     | Router replaces part of Kong's role                                                                                                |
| Contracts and types         | OpenAPI, Redocly lint, `contracts:check`, openapi-typescript                                                    | SDL in `contracts/graphql`, schema lint, graphql-codegen; two contracts while both APIs live                                                                                                               | One subgraph schema per service plus composition checks in CI                                                                      |
| Cost to build and run       | Small: one bootstrap endpoint, a gate change in the client, compression                                         | Medium: Yoga, persisted-query build step, limits, urql, codegen, error mapping, tests; screens moved one by one                                                                                            | Large: GraphQL in every Kotlin service, a router to run and secure, schema governance                                              |
| Fit with the monorepo rules | Fits                                                                                                            | Fits if resolvers stay thin and call services over HTTP                                                                                                                                                    | Services still talk over HTTP, but every service gets a second API surface and the BFF's role shrinks to session handling          |

## Decision (proposed)

**Keep the REST BFF as the API of record (option A) and fix the Home round trips there.** Build GQ02 to GQ05 as a
**read-only pilot behind a feature flag** (proposed name `bff.graphql`, default off): Yoga in the BFF serving two
screens, the taxpayer Home and the firm Today screen, with persisted queries only, depth and cost limits, urql in the
client for those two screens, and the SDL in `contracts/graphql`. No mutations go through GraphQL in the pilot; the
questionnaire, uploads and every change stay on REST. **Reject federation (option C)** for now: it puts a second API
on every service and a router to run, to solve a problem the BFF already solves.

Reasons:

- The worst screen (Home) loses its round trips to the client's gating order. A REST bootstrap answer removes two of
  the four; GraphQL would need the same change to do better.
- The most frequent action (answering a question) is already one round trip. GraphQL cannot improve it.
- Authorization stays in the services either way. GraphQL adds no access rules, but it adds error shapes, an edge
  route without per-route limits, and a second cache model.
- Bytes are more likely won by compression than by field selection. That needs measuring, not assuming.

## What GQ06 must measure

Three builds of the same screens: **REST today**, **REST improved** (bootstrap answer and compression), and
**GraphQL pilot**. Same data (seeded test data, no personal data), same device class.

- **Network profiles:** a throttled slow phone profile (about 400 ms round trip, 400 kbit/s down) and a normal one;
  the phone app on a real device on the LAN with throttling, and the web app in a throttled browser.
- **Per screen** (Home cold and warm, firm Today, opening the questionnaire, one answer, a section break):
  requests, sequential round trips, request and response bytes (compressed and not), time until the screen is usable
  (p50 and p75 over at least 20 runs).
- **BFF and services:** downstream calls per screen, BFF p95 latency and CPU per request, memory.
- **Caching:** client cache hits on a return to Home within 30 s and after 10 min; what a refetch on focus costs.
- **Authorization parity:** the same refusals for a delegate, an accountant acting, and a stranger; the same
  decision records written by the services (no more, no fewer).
- **Build cost:** lines added, new dependencies, CI time added by the schema and persisted-query checks.

**Confirm this decision** if GraphQL saves less than one round trip or less than 300 ms at p75 on the slow profile
over **REST improved** on Home and Today. **Reverse it** (move screens to GraphQL one by one, REST kept for changes
and files) if GraphQL beats REST improved by at least one round trip and 300 ms at p75 on both screens, without a
regression on the questionnaire step and with authorization parity. These thresholds are a proposal for the owner to
confirm before GQ06 runs.

## Consequences

- A small REST change comes first: one bootstrap answer for the signed-in person, and `FirmEntry` and `PortalEntry`
  read it instead of making their own sequential calls. This is worth doing whatever GQ06 finds.
- The pilot adds a second contract (`contracts/graphql`) and a second client library while it lives. If GQ06 confirms
  REST, the pilot is removed with its flag.
- No authorization rule moves into the BFF in any option.

## Alternatives considered

- **GraphQL for everything at once:** rewrites the offline answer queue, the error handling and every screen before
  any measurement. Rejected.
- **Federation at the gateway (option C):** see above. Rejected for now; to be revisited only if several clients
  outside this app need to query services directly.
- **tRPC or a typed RPC between client and BFF:** would remove the OpenAPI contract the other tooling relies on and
  does not change round trips. Not pursued.

## GQ06 result

**Status of this section: a recommendation.** The decision, and any removal of the flag or the pilot code, is the
owner's. Nothing was removed.

### Where and how it was measured

- **Measured 2026-12-18 (UTC), repository HEAD 4a00097c**, by `scripts/gq06-measure.mjs` (test:
  `scripts/gq06-measure.test.mjs`; run `pnpm gq06:measure`).
- **BFF only, services stubbed, loopback.** The dev stack on ports 8080 to 8090 could not be used: its
  `/api/v1/flags` answer has no `bff.graphql` flag (the route is 404 there), turning it on means changing that
  stack, and a session on it needs a sign-in that creates a user. So the script started the BFF in-process the way the
  BFF tests do (`apps/bff/test/graphqlHarness.ts` and `finishHarness.ts`: fake filing, firm and tax-engine
  services, a signed-in cookie session) on a free port, over real HTTP. The flag list is the dev stack's real public
  `/api/v1/flags` body with `bff.graphql` set on.
- **What is real and what is not.** Requests, round trips and the envelope (headers, CSP, the GraphQL wrapper) are
  real. Body sizes come from synthetic fixtures with the shape of the real answers (3 returns, one question with 4
  choices, Bulgarian and English labels), so absolute byte counts are indicative. Loopback times with stubbed services
  are only indicative and noisy (the BFF is the only thing timed); do not read them as network time.
- **Runs:** 30 timed passes per arm after 5 warm-up passes. The firm `me` and portal `home` calls answer 200 and 404
  for a taxpayer (stubs), and `portalHome` is `not_found` in GraphQL for the same reason: the same partial result as
  REST.
- **Bytes:** request line, headers and body plus response line, headers and body, as sent; "with gzip" replaces each
  response body by its gzip size (the BFF sends none today).
- **Slow profile** (about 400 ms round trip, 400 kbit/s) is a model from the measured bytes: per round one round trip
  plus the time to move that round's bytes; TCP and TLS set-up are left out. Bytes do not vary between runs, so p50 and
  p75 of the model are the same number.
- **REST improved is a model**, not a build: one bootstrap answer replacing `me`, `flags`, firm `me` and portal
  `home` (its size is the sum of theirs, an upper bound), then `home`, `cases` and `jurisdictions` in one round.
- **GraphQL arms:** the client's gating order (`me`; `flags`, `jurisdictions` and firm `me`; then the
  `HomeScreen` persisted query in place of portal home, home and cases), and a best case where only the flag is read
  before `HomeScreen`.
- **Not measured:** firm Today, the questionnaire section break, cold and warm client cache, real devices, a throttled
  browser, BFF CPU and memory, authorization parity, build cost. The questionnaire step has no GraphQL arm: the pilot is
  read-only and the schema has no interview field, so the step stays on REST in every option.

### Results

Measured 2026-12-18 at commit 4a00097c; in-process BFF with stubbed services (BFF only); 30 runs after 5 warm-up passes per arm.

### Home

| Arm                                                                                 | Requests | Round trips | Request bytes | Response bytes | With gzip bytes | Loopback ms (median / p75 / p95) | Slow profile ms (raw / gzip) |
| ----------------------------------------------------------------------------------- | -------: | ----------: | ------------: | -------------: | --------------: | -------------------------------- | ---------------------------- |
| REST today (client gating order)                                                    |        7 |           4 |           880 |           6428 |            6300 | 14.0 / 18.0 / 27.3               | 1746 / 1726                  |
| REST improved (model: bootstrap answer, then home, cases, jurisdictions)            |        4 |           2 |           500 |           6428 |            5919 | n/a (model)                      | 939 / 918                    |
| GraphQL, client gating order (me, flags + jurisdictions + firm me, then HomeScreen) |        5 |           3 |           843 |           5230 |            4963 | 7.9 / 13.6 / 22.2                | 1321 / 1299                  |
| GraphQL, best case (flags, then HomeScreen)                                         |        2 |           2 |           464 |           2971 |            2381 | 13.2 / 21.0 / 37.7               | 869 / 848                    |

### One questionnaire step (REST only: the pilot has no GraphQL field for it)

| Arm                                  | Requests | Round trips | Request bytes | Response bytes | With gzip bytes | Loopback ms (median / p75 / p95) | Slow profile ms (raw / gzip) |
| ------------------------------------ | -------: | ----------: | ------------: | -------------: | --------------: | -------------------------------- | ---------------------------- |
| REST: open a step (GET interview)    |        1 |           1 |           171 |           1461 |            1259 | 0.6 / 0.7 / 1.0                  | 433 / 425                    |
| REST: answer a step (PUT answers/R1) |        1 |           1 |           295 |           1461 |            1383 | 0.6 / 0.6 / 1.3                  | 435 / 428                    |

Decision input: best-case GraphQL saves 0 round trip(s) and 71 ms on the slow profile (gzip bodies) over REST improved -> no-go.

### Against the thresholds

- Confirm REST if GraphQL saves less than one round trip or less than 300 ms at p75 on the slow profile over REST
  improved on Home. Best-case GraphQL has **2 round trips against 2** (saves 0) and is **71 ms faster** on the model
  with gzip (70 ms without): both savings are below the thresholds. With the client's gating order GraphQL has 3 round
  trips, one more than REST improved.
- GraphQL does beat REST today (4 round trips, 1746 ms modelled, down to 2 and 869 ms), but a bootstrap answer takes
  most of that: REST improved is 939 ms, and the remaining gap is field selection (6.4 kB against 3.0 kB uncompressed
  on Home), which gzip narrows (5.9 kB against 2.4 kB).
- The questionnaire step is one request and one round trip either way (about 435 ms on the slow profile, nearly all
  of it the round trip), so it cannot show a difference.
- Authorization parity was not measured. Firm Today was not measured; the Home result gives no reason to expect it to
  clear a threshold that Home does not.

**Recommendation: no-go.** Keep the REST BFF as the API of record and fix Home with a bootstrap answer and compression.
Do not migrate screens to GraphQL. Status stays "Proposed - measured" until the owner decides.

### GQ06 decision (10 runs, 2026-12-19)

**Rule:** go only if GraphQL cuts requests or bytes by at least 30% against REST on phone-size web with no worse time;
otherwise no-go. **Method:** the same in-process script as above (`pnpm gq06:measure`, now with p90), 10 timed runs
after 3 warm-up passes per arm at commit 0aee4fe2. `https://prod.taxfiller.localhost` did not answer from the host, so
it could not be used. A browser spec at 375x812 was not written: the script already counts what the client requests,
and the pilot has no GraphQL field for a questionnaire step. Bytes are wire bytes with gzip bodies; time is loopback
median / p90 plus the modelled slow profile (400 ms round trip, 400 kbit/s). Synthetic fixtures; loopback time is noise.

| Home, arm                          | Requests | Bytes (gzip) | Loopback ms median / p90 | Slow profile ms (gzip) |
| ---------------------------------- | -------: | -----------: | ------------------------ | ---------------------: |
| REST today                         |        7 |         6147 | 11.6 / 25.5              |                   1723 |
| GraphQL, client gating order       |        5 |         4810 | 10.1 / 28.6              |                   1296 |
| GraphQL, best case (flags + query) |        2 |         2230 | 18.6 / 50.9              |                    845 |
| REST improved (model)              |        4 |         5771 | n/a                      |                    915 |

Against REST today: the client's gating order cuts requests by 29% and gzip bytes by 22%, under the 30% bar. The best
case cuts requests by 71% and bytes by 64% but is not what the client does (it still needs `me` and firm `me` first) and
its loopback time is worse (median 18.6 against 11.6 ms; p90 50.9 against 25.5). The questionnaire step is one request
either way (1 request, about 1.3 kB gzip, about 430 ms slow profile) and has no GraphQL arm, so it cannot favour GraphQL.
A REST bootstrap answer plus compression gets 4 requests and 915 ms without a second contract.

**Decision: no-go. Status Rejected.** Follow-ups are the to-dos under "Follow-up to-dos" (bootstrap answer, compression,
removal of the pilot).

### Follow-up to-dos

If the owner confirms **no-go** (recommended):

1. (Done, `GET /api/v1/bootstrap`: Home needs 2 requests in 1 round trip before its own data, from 5 in 3; with `/home` and `/cases` 4 requests in 2 round trips, from 7 in 4. `test/bootstrap.test.tsx`.) Build the REST bootstrap answer (`me`, flags, firm membership, portal contact) and change `FirmEntry` and
   `PortalEntry` to read it: Home from 4 round trips to 2. Worth doing whatever is decided.
2. Compression: gzip or brotli at Kong or the ingress for JSON answers (the BFF sends none; Kong and the ingress were
   not checked), then re-measure Home with `scripts/gq06-measure.mjs` against the dev stack.
3. (Done 2026-12-19: pilot removed.) Remove the pilot: the `bff.graphql` flag (packages/flags and the client's flag definition), `apps/bff/src/graphql`
   and its tests, the persisted-operation build step, `contracts/graphql` and its checks (GQ05), the urql client, cache
   and generated files in `apps/client` (GQ04), the Yoga, urql and graphql-codegen dependencies, and the docs that
   describe them. Mark this ADR "Accepted: REST BFF".
4. (Done 2026-12-19: the script was removed; the numbers above stay.) Keep `scripts/gq06-measure.mjs` only if the REST arms stay useful for the bootstrap re-measurement; otherwise
   remove it with the pilot.

If the owner chooses **go** instead:

1. Measure what is still open before any migration: firm Today, the section break, cache behaviour, BFF CPU and
   memory, and authorization parity for a delegate, an acting accountant and a stranger; run the script against a
   dev stack with the flag on and a real network profile.
2. Move screens one by one behind `bff.graphql` (Home first, then firm Today), REST kept for changes, uploads and files.
3. Rewrite the client's error handling and the offline answer queue before any mutation moves; decide per-operation
   rate limits at the BFF in place of Kong's per-route limits.
4. Add compression at the edge in any case, and drop `bff.graphql` from the flag list once every screen is moved.
