# libs/messaging

Event plumbing for services: the delivered `Message` type, idempotent handling (a redelivery is
acknowledged without running the handler again), an in-memory bus for tests and single-process use,
and the NATS JetStream implementation (`Bus`, `DurableConsumer`). Commands are published with
`CommandPublisher` / `JetStreamCommandPublisher` (message id header, lazy connection).
`NotifyContract` defines stream `NOTIFY`, subject `notify.email.requested` and payload
`EmailRequested` (see [contracts/events/notify.md](../../contracts/events/notify.md)).
`FlagsContract` defines stream `FLAGS`, subject `flags.changed` and payload `FlagsChanged` (flag key, environment, revision; never a value).
`ErasureEvents` (`user.deleted`, `user.erasure_completed` on stream `IDENTITY`) with payloads
`UserDeleted` and `ErasureCompleted` (M14).
`IdentityEvents` also names `user.login_failed` with payload `LoginFailed` and `LoginFailureReason` codes (D17; no personal data).
A transactional outbox for any service: `OutboxStore` / `JdbcOutboxStore` (table `outbox_event`, the
service's own migration; pass a transaction-aware data source so `add` joins the caller's transaction)
and `OutboxRelay` (row id as message id, capped exponential backoff, purge after 7 days), driven through
a `TransactionRunner`. `ConsumerRunner` connects in the background, ensures the stream and runs one
`DurableConsumer` until closed (services wrap it in their lifecycle).
Never log message data: events can carry personal data.

- Build and test: `.\gradlew.bat :libs:messaging:build` (needs `pnpm infra:up`, NATS on localhost:4222)
- Source: `src/main/kotlin/bg/taxfiller/messaging`
- Configuration: the NATS address is given by the service that uses it (local default
  `nats://localhost:4222`, see the [repository README](../../README.md)).
