# conversation-service

The firm's conversations (AX08): shared and personal mailboxes with per-mailbox inbound addresses, the mail
provider's signed inbound webhook, triage items (assign, snooze, file to a client, done, priority, bulk), threads,
messages and client chat with portal contacts, and team comments with @mentions on records of any service, on the
record pattern of [libs/records](../../libs/records/README.md). Subjects, addresses, message bodies and comment text
are sealed at rest; the firm's own e-mail to clients (sent here over SMTP, the approved exception to notification-service)
and message templates with placeholders filled per client; triage items made tasks in work-service (`work.create_task`).
Contract: [openapi/conversation.yaml](../../contracts/openapi/conversation.yaml); rules and what is built:
[SKILL.md](SKILL.md).

## Run, build, test

Port **8093**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `conversation`,
NATS). On a PostgreSQL volume created before this service existed, create the database and role once with
`pnpm vm vm-service-db.sh conversation`. Write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| What                                   | Command                                                                                                                 |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Run it with everything else            | `pnpm dev:stack`, or `pnpm dev:stack -- --only conversation`                                                            |
| Run from Gradle                        | `./gradlew :services:conversation-service:bootRun` (set `CONVERSATION_FLAGS_ENABLED=firm.conversation` to switch it on) |
| Build, tests, ktlint, detekt, ArchUnit | `./gradlew :services:conversation-service:check` (needs `pnpm infra:up`: PostgreSQL)                                    |
| Image (build context: repository root) | `docker build -f services/conversation-service/Dockerfile -t taxfiller/conversation-service:dev .`                      |

Tests use the local database `conversation` (role `conversation_svc`), each JVM in a throwaway schema; the NATS
consumers, the outbox relay, the snooze sweep and the mail schedule sweep are switched off and driven by the tests; the
firm's e-mail goes to a fake mail server and template names come from a fake practice.

## Configuration

| Property / variable                                                       | Default                                                                            | Meaning                                                                                                       |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `CONVERSATION_DB_URL`, `CONVERSATION_DB_USER`, `CONVERSATION_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/conversation`, `conversation_svc`, `dev-service` | Database                                                                                                      |
| `NATS_URL`                                                                | `nats://localhost:4222`                                                            | JetStream (outbox relay, consumers)                                                                           |
| `CONVERSATION_CONSUMERS_ENABLED`                                          | `true`                                                                             | Consumers of the identity member events and practice's client and portal access events                       |
| `CONVERSATION_OUTBOX_RELAY_ENABLED`                                       | `true`                                                                             | Publishes `conversation.*` events and `audit.decision.v1` from the outbox                                     |
| `CONVERSATION_INBOUND_SECRET`                                             | empty (every inbound call refused)                                                 | HMAC key shared with the mail provider (`X-Signature` over `X-Timestamp`, `.` and the body). Never logged     |
| `CONVERSATION_INBOUND_MAX_BYTES`                                          | `1048576`                                                                          | Largest webhook body (413 above)                                                                              |
| `CONVERSATION_INBOUND_DOMAIN`                                             | `inbound.taxfiller.localhost`                                                      | Domain of the inbound addresses (`in+<token>@<domain>`)                                                       |
| `CONVERSATION_BODY_KEYS`, `CONVERSATION_BODY_KEY_ACTIVE`                  | empty (development key, refused behind https)                                      | AES-256 keys sealing subjects, addresses and bodies (`kid:base64,...`) and the one new values use             |
| `CONVERSATION_SNOOZE_SWEEP_ENABLED`                                       | `true`                                                                             | Wakes snoozed triage items every minute                                                                       |
| `CONVERSATION_FLAGS_ENABLED`                                              | empty                                                                              | Flags on for everyone here, e.g. `firm.conversation` (default off: 404)                                       |
| `CONVERSATION_COMMENT_RECORDS`                                            | the local work and practice record routes (`work:job=http://localhost:8092/v1/jobs,...`) | Who is asked whether a caller may read a commented record (`service:type=<URL>`, the caller's token forwarded) |
| `CONVERSATION_SMTP_HOST`, `CONVERSATION_SMTP_PORT`, `CONVERSATION_SMTP_USER`, `CONVERSATION_SMTP_PASSWORD` | `localhost`, `1025` (Mailpit), empty | SMTP server the firm's e-mail goes out through (`spring.mail.*`) |
| `CONVERSATION_MAIL_SCHEDULE_ENABLED` | `true` | Sends scheduled firm e-mail whose time has come, every minute |
| `CONVERSATION_MESSAGE_ID_DOMAIN` | `mail.taxfiller.localhost` | Domain of the sent mail's `Message-ID` |
| `CONVERSATION_PRACTICE_URL` | `http://localhost:8091` | practice-service, asked for the names a template's `{{client}}` and `{{entity}}` take (the caller's token forwarded) |
| `CONVERSATION_FLAGS_ENABLED` flag `portal.return_documents` | off | A chat message may carry `about` (`work:request_item:<uuid>`, "Ask about this", AF58); off, it is ignored on write and never returned |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                                    | `http://localhost:8081/...`                                                        | Token verification                                                                                            |

## Layout

`controller/` (mailboxes, triage, threads, messages, comments, the inbound webhook, `RecordEndpoints`,
`RequestProblems`), `service/` (query, command, transition, the record loader, mailbox create and rules, triage
commands and bulk, thread tagging, thread rules and counters, thread access, messages and chat, comments and the
record-owner check, the inbound webhook, the snooze sweep, sealed fields, the access projection), `repository/`
(`JdbcRecordRepository` over `mailbox`, `triage_item`, `thread`, `message`; comments, the member directory, sealed
content, mailbox tokens, inbound messages, the sweep's read), `client/` (`HttpRecordReads`: asks a record's owner),
`crypto/` (AES-GCM body cipher and keys, the webhook HMAC), `entity/`, `dto/`, `model/` (record kinds and state
machines, caller, ports, inbound mail, comments), `mapper/`, `event/` (outbox events, consumers, relay and sweep
timers), `config/`. Slice C adds `MailController`, `TemplateController`, `MailService` (create, template fill),
`MailSendService` (send with its committed claim, schedule sweep), `MailSendClaims` (`mail_send_claim`), `MailDelivery`, `OutboundRules` (mail and template rules, placeholders),
`TriageTasks` (`to-task`), `client/SmtpMailSender` and `client/HttpClientNames`. Migrations:
`src/main/resources/db/migration/` (`V1` slice A, `V2` threads' subject index and comments, `V3` mail and templates, `V14` the send claim).

## Deployment

`deploy/k8s/base/apps/conversation-service/` holds a ConfigMap, Deployment and Service (port 8093); the body keys come
from `app-credentials` (`CONVERSATION_BODY_KEYS`, `CONVERSATION_BODY_KEY_ACTIVE`, generated from the overlays'
`app-secrets.env.example`) and the provider secret from the optional Secret `conversation-inbound`. Not yet listed in
`deploy/k8s/base/apps/kustomization.yaml`: list it, add its overlay patches in `scripts/k8s-gen-overlays.mjs`, a
NetworkPolicy hop from the BFF, hops to work-service and practice-service (the comment owner check and template names) and to the SMTP server
(Mailpit in `taxfiller-data` locally), the gateway
route `/webhooks/mail/*`, then `pnpm k8s:gen`, once the image is
pushed. The cluster's PostgreSQL creates the `conversation` database on a new volume
(`deploy/k8s/base/data/postgres.yaml`); an existing one needs it created by hand.
