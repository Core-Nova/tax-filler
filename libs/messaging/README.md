# libs/messaging

NATS JetStream helpers shared by services: `Bus` (connect, ensure a stream), `DurableConsumer`
(pull consumer with backoff and idempotency), `CommandPublisher` / `JetStreamCommandPublisher`
(publish with a message id, lazy connection) and `NotifyContract` (stream `NOTIFY`, subject
`notify.email.requested`, payload `EmailRequested`; see `contracts/events/notify.md`).

Test: `.\gradlew.bat :libs:messaging:test` (needs `pnpm infra:up`, NATS on localhost:4222).
