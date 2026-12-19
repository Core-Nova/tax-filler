# Chaos checks (Q09)

What happens to a person when one thing behind the app is down, slow or backed up, and which of it is checked by a test that
runs without a live stack. The drills that kill real pods, the database and NATS in k3s are separate (OP12, below).

## What is covered

| Layer                | Fault                                                                              | Check                                                                                                                                                                                                   | Where                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BFF to each service  | down (connection refused), slow (accepts the call, never answers), 500, 503        | one route per service answers fast with 502 / 504 and its documented code; a clean problem; at most `maxAttempts`                                                                                       | `apps/bff/test/chaos.test.ts` (fake network in `chaosHarness.ts`)                                                                                                |
| BFF composed screens | one of the joined services fails                                                   | Today (insights, work, conversation), Workflows (work), Home (filing documents) and Review (submission) still answer with the healthy parts and name what is missing                                    | same                                                                                                                                                             |
| BFF deadlines        | a service that never answers                                                       | the call ends at its connect or total deadline (`DOWNSTREAM_*`, per service `DOWNSTREAM_SERVICE_TIMEOUTS_MS`); idempotent calls are retried within a budget, changes are not                            | `apps/bff/test/downstream.test.ts`, `downstreamApp.test.ts`, `integration/signInOverSockets.test.ts`                                                             |
| Client               | the BFF says 502, 503 or 504                                                       | Home says so in a notice, keeps Continue, Documents and Account, and works again on "Try again"; each BFF failure code has its own text in both languages; "Who saw my data" shows its notice and retry | `apps/client/test/chaosDegrade.test.tsx`; the offline banner: `connectionBanner.test.tsx`, `offlineQueue.test.ts`, `offlineSave.test.tsx`, `retryPolicy.test.ts` |
| Event backlog        | the bus is away while services write events                                        | rows stay in the outbox with growing backoff, nothing is lost; when the bus returns the backlog drains oldest first, in batches, once each                                                              | `libs/messaging` `OutboxRelayTest` (all services with an outbox use `OutboxRelay`)                                                                               |
| Event consumers      | a handler that fails, a message that is never acknowledged, the same message twice | redelivery with backoff, give-up after `maxDeliveries`, duplicates acknowledged without running the handler                                                                                             | `libs/messaging` `integration/NatsMessagingIntegrationTest` (needs the containers)                                                                               |

### What the BFF promises (bff.yaml "Errors")

| Service does            | Taxpayer routes (`/api/v1`) | Admin and firm routes      |
| ----------------------- | --------------------------- | -------------------------- |
| refuses the connection  | 502 `upstream_error`        | 502 `upstream_unavailable` |
| does not answer in time | 504 `upstream_timeout`      | 504 `upstream_timeout`     |
| answers 500 or 503      | 502 `upstream_error`        | 502 `upstream_error`       |

The body is a problem document with `type`, `title`, `status`, `code` and `requestId` only: no stack, no message of the service, no
data. A screen that only needs part of its answer from a service says so (`partial`, a section marked `unavailable`, or a smaller
view) and returns 200.

### Gaps the checks found and fixed

- A timeout inside the services that return an outcome (Home, jurisdictions, estimate, account, review, data access, finish) was a
  502 `upstream_error`; it is now 504 `upstream_timeout` as documented (`attempt` in `upstreamOutcome.ts`, `up` in `appShared.ts`,
  `relay` and `failureOf`).
- A refused connection on a taxpayer route that the global error handler catches (cases list), and on `/api/v1/help` and
  `/api/v1/notifications`, said `upstream_unavailable` where the contract says `upstream_error`; the default code now follows the
  route family (`upstreamFailure` in `routes/problem.ts`).
- The client had no text for `upstream_timeout` or `upstream_unavailable` (it read as "Something went wrong") and the Home screen
  showed "Start" with no word when the stages could not be read. Both are fixed (`home-load-failed`, `home-retry`).

### Known limits

- The relay publishes oldest first, but a row that failed is passed over until its backoff ends: if the bus returns earlier, the
  rows behind it go first (`a row inside its backoff is passed over` in `OutboxRelayTest`). Consumers deduplicate by message id and
  must not depend on the order across a failure.
- A service that sends its headers and then stalls the body is cut at the total deadline, but this is not simulated here (the fake
  returns no response at all).
- The checks use the BFF's real HTTP clients over a fake `fetch`; they say nothing about the services' own timeouts, connection
  pools or the ingress. The Playwright chaos suite (`packages/e2e/tests/chaos`, `vm-chaos-service.sh`, `vm-chaos-db.sh`) covers a
  service scaled to zero and a slow database against the running stack.

## How to run

```powershell
pnpm --filter @taxfiller/bff exec vitest run test/chaos.test.ts       # about a minute, no ports used
pnpm --filter @taxfiller/client exec vitest run test/chaosDegrade.test.tsx
.\gradlew.bat :libs:messaging:test --tests "*OutboxRelayTest*" --max-workers=1
```

The tests need no running service and no sleep: deadlines are a few milliseconds, the retry wait is a no-op and the outbox clock is
moved by the test. To cover a new service, add one route that depends on it to `DEPENDENT` in `chaos.test.ts` (and its port to
`SERVICES` in `chaosHarness.ts`); a screen that joins services gets its own `describe` with the healthy answers of the others.

## Manual drills that remain (OP12)

Not run yet on any environment; see [the runbook, section 10](../operations/runbook.md#10-chaos-drills-op12) for the runner and the
result table.

1. Delete a pod of the BFF, filing and document services (`pnpm vm vm-chaos-drill.sh pod <namespace> --deployment <name>`): with two
   replicas no request may fail; with one, record how long the ingress sends requests to the terminating pod.
2. Kill the database primary (`... db <namespace>`): do the services reconnect without a restart, and what do the screens show
   meanwhile (502 `upstream_error`, retry works after recovery).
3. Kill NATS (`... nats <namespace>`): outbox rows must pile up and then drain, consumers must resume, the firm event stream and
   the portal chat must reconnect (the BFF starts without NATS and connects later).
4. Make a service slow, not dead (a database under load, `vm-chaos-db.sh`): check the 504 answers and that retries do not turn a
   slow service into a storm (retry budget `DOWNSTREAM_RETRY_BUDGET_RATIO`).
5. Check on a phone: aeroplane mode on Home, Documents and the interview, then back online; the offline banner and queued answers
   (MB06) must clear without a restart.
