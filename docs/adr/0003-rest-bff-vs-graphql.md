# ADR 0003: REST BFF, GraphQL in the BFF, or gateway federation

- **Status:** Proposed (to be confirmed or reversed by the measurement in GQ06)
- **Date:** 2026-12-18
- **Deciders:** project owner
- **Design doc:** phase GQ, items GQ01 to GQ06 ("UI · To-do")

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
- **No response compression** was found in the BFF, Kong or the ingress configuration. [verify in GQ06]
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
