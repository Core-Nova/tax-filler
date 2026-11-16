# libs/messaging

Event plumbing for services: the delivered `Message` type, idempotent handling (a redelivery is
acknowledged without running the handler again), an in-memory bus for tests and single-process use,
and the NATS JetStream implementation (`Bus`, `DurableConsumer`). Commands are published with
`CommandPublisher` / `JetStreamCommandPublisher` (message id header, lazy connection).
`NotifyContract` defines stream `NOTIFY`, subject `notify.email.requested` and payload
`EmailRequested` (see [contracts/events/notify.md](../../contracts/events/notify.md)).
`FlagsContract` defines stream `FLAGS`, subject `flags.changed` and payload `FlagsChanged` (flag key, environment, revision; never a value).
Never log message data: events can carry personal data.

- Build and test: `.\gradlew.bat :libs:messaging:build` (needs `pnpm infra:up`, NATS on localhost:4222)
- Source: `src/main/kotlin/bg/taxfiller/messaging`
- Configuration: the NATS address is given by the service that uses it (local default
  `nats://localhost:4222`, see the [repository README](../../README.md)).
