# notification-service

The only service that sends email. Other services publish the command `notify.email.requested`
on the JetStream stream `NOTIFY` (retention 24 h); this service validates it, renders a template
and sends it over SMTP. Contract and rules for agents: [SKILL.md](SKILL.md). Command schema:
[contracts/events/notify.md](../../contracts/events/notify.md).

Port 8086, database `notification` (role `notification_svc`, created by `infra/postgres/init`).

## Run on macOS, Linux or Windows

Port **8086**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `notification`, NATS, Mailpit for the mails at http://localhost:8025). Every command runs from
the repository root; write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| Goal                                | Command                                                                                                                                                           |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run it with everything else (way A) | `pnpm dev:stack`, or `pnpm dev:stack -- --only notification` for this service alone                                                                               |
| Run it from Gradle                  | `./gradlew :services:notification-service:bootRun`                                                                                                                |
| Tests, ktlint, detekt, ArchUnit     | `./gradlew :services:notification-service:check` (needs `pnpm infra:up`)                                                                                          |
| Container image (way B)             | `docker build -f services/notification-service/Dockerfile -t taxfiller/notification-service:dev .`; on Windows `pnpm vm docker-build-all.sh notification-service` |
| Kubernetes (way C)                  | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                                                              |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## What is in it

```
src/main/kotlin/bg/taxfiller/notification/
  controller/  DevTemplateController (profiles dev, local only)
  service/     EmailDispatchService, EmailComposer, ParamValidator, TemplateRenderer, TemplateLinter
  repository/  TemplateRepository (classpath), MessageLogRepository (PostgreSQL)
  client/      EmailSender: SmtpEmailSender, LogOnlyEmailSender, RetryingEmailSender
  event/       EmailRequestedListener, EmailConsumerLifecycle (durable consumer on NOTIFY)
  entity/ dto/ model/ mapper/ config/
templates/     one folder per template, plus _layout/ (see below)
catalogue/     notifications.yaml: every event key of notify.requested (AX11, see below)
```

AX11 added `controller/NotificationController`, `service/` `NoticeRequestService`, `DeliveryService`,
`PreferenceService`, `DeviceTokenService`, `InboxService`, `SentService`, `NoticeCatalogueService`, `CatalogueLinter`, `service/channel/` (one adapter per
channel), `client/` `PushSender` (`ExpoPushSender`), `SmsSender`, `ViberSender`, `RecipientDirectory`,
`crypto/AesGcmTokenCipher`, `event/NotifyRequestedListener` and `repository/` for preferences, devices and deliveries.

## Catalogue

`catalogue/notifications.yaml` lists every key other services send with `notify.requested`: audience, allowed
channels and their defaults, the app path and the bg and en text. A new notice is a new entry, no code. Text is fixed
(no placeholders), says that something is waiting and links into the app; `CatalogueTest` fails on placeholders,
words that point at tax data, a lock-screen-unfriendly length or a link ref that is not an id. A key not listed is
refused and counted (`notification.refused`), never sent. Rules in [SKILL.md](SKILL.md).

Audience (V27): a key marked `restricted: true` (today `compliance.*`) is enforced, not only declared. The command's
optional `recipientAudience` (`member` or `contact`) must equal the key's audience on every key (else refused
`audience_mismatch`); a restricted key without it is refused `audience_undeclared` while the flag
`notifications.audience_strict` is on and counted `notification.audience.would_refuse` while it is off (the default, until the
publishers send the field). Code: `service/AudienceGuard`; tests `AudienceGuardTest`, `AudienceEnforcementTest`.

Settings of this path (environment): `NOTIFICATION_NOTICES_ENABLED` (consumer and delivery timer),
`NOTIFICATION_WEB_BASE`, `NOTIFICATION_APP_SCHEME`, `NOTIFICATION_PUSH_PROVIDER` (`log` or `expo`), `EXPO_PUSH_URL`,
`EXPO_ACCESS_TOKEN` (optional), `NOTIFICATION_SMS_PROVIDER` and `NOTIFICATION_VIBER_PROVIDER` (`log`, `dev` or `http` with `NOTIFICATION_SMS_URL`/`_TOKEN`, `NOTIFICATION_VIBER_URL`/`_TOKEN`; AF22),
`NOTIFICATION_TOKEN_KEYS` and `NOTIFICATION_TOKEN_KEY_ACTIVE` (`kid:base64` of 32 bytes; empty = a public development
key, refused behind an https issuer, where registering a device then answers 503 `push_unavailable`),
`NOTIFICATION_FLAGS_ENABLED` (e.g. `firm.notifications`, `notifications.push`). Push (O06): `NOTIFICATION_PUSH_PROVIDER=expo` and
the flag `notifications.push` send through Expo; the default `log` never calls it; the receipts timer reads
`taxfiller.notification.push-receipts.interval-ms` (see SKILL.md, "Push through Expo"; code `service/PushReceiptService`,
`client/ExpoPushSender`, table `push_ticket`, migration `V7`). No provider credential is in the repository.

Accountant-network e-mails to the client (N12, N13; [SKILL.md](SKILL.md), "Case events to the client"): consumers of
`case.documents_requested` and `case.awaiting_approval` on the FILING stream (`NOTIFICATION_CASE_MAIL_ENABLED`, default on);
a mail goes out only with `email.accountant_network` in `NOTIFICATION_FLAGS_ENABLED`. Code: `service/CaseMailService`,
`event/CaseMailListener`, `config/CaseMailConfig`, templates `documents_requested` and `return_awaiting_approval`.

Paid plan confirmations (V14; [SKILL.md](SKILL.md), "Paid plan confirmations"): consumers of `billing.plan.purchased.v1` and
`billing.plan.withdrawn.v1` on the BILLING stream (`NOTIFICATION_PLAN_MAIL_ENABLED`, default on; the dates' zone and the refund
period are `taxfiller.notification.plan-mail.zone` and `.refund-days`). Legally required service messages: category `transactional`,
no flag of their own (billing-service publishes behind `billing.withdrawal`). The withdrawal receipt repeats the statement
(name, plan, day of the contract, address) with the day and time received; no amount. Code: `service/PlanMailService`,
`mapper/PlanMailMapper`, `event/PlanMailListener`, `config/PlanMailConfig`, templates `plan_purchase_confirmed`, `plan_withdrawal_received`
and, since V42, `plan_contract_ended` (event `billing.plan.ended.v1`).

Notices to a person's own account (O05; [SKILL.md](SKILL.md), "Notices to a person's own account"): consumers of
`user.verified`, `document.extracted` and `identity.grant.created.v1` / `revoked.v1` (`NOTIFICATION_ACCOUNT_EVENTS_ENABLED`,
default on) and the approval notice on the case-mail consumer; a notice is made only with `notifications.account_events` in
`NOTIFICATION_FLAGS_ENABLED`. Catalogue audience `account`. Code: `service/AccountNoticeService`, `mapper/AccountEventMapper`,
`event/AccountEventListener`, `config/AccountEventConfig`.

The recipient's address is asked from identity-service at send time (`client/HttpRecipientDirectory`, wired in
`config/RecipientDirectoryConfig`; rules in [SKILL.md](SKILL.md)): `NOTIFICATION_IDENTITY_URL` (default `http://localhost:8081`;
empty switches lookups off) and `NOTIFICATION_SERVICE_CLIENT_SECRET` (the same value as in identity-service; the development
default is refused behind an https issuer).

Not done yet: phone numbers (identity-service has none, so SMS and Viber are skipped as `no_phone`), a chosen SMS and Viber vendor (the `http` provider is generic), a relay from the chosen provider's bounce format to the neutral webhook, the deployment's token
key secret and flag setting, and the preferences in the M14 export.

## Preferences per person (AF20)

Mute a client or a thread, "urgent only" per firm, the firm's defaults for the grid and a daily e-mail digest; rules in
[SKILL.md](SKILL.md). Tables (migration `V5`): `notification_mute`, `notification_firm_mode`, `notification_firm_default`,
`notification_digest`, and the delivery status `held`. Code: `controller/ControlsController` (controls and firm defaults),
`service/` `DeliveryPolicy`, `ControlsService`, `FirmDefaultsService`, `DigestService` (with `DigestComposer`),
`repository/ControlsRepositories` and `DigestRepository`, `mapper/ControlsDtoMapper`, template `templates/notification_digest`.
Flag `notifications.digest` in `flags/registry.yaml` (off by default; switch on with `NOTIFICATION_FLAGS_ENABLED`); the
sweep runs every `taxfiller.notification.digest.interval-ms` (default 60000) on every replica and is safe to run on all of them.
Catalogue entries can say `urgent: true` or `mention: true`.
Every member key says `updates: team` or `updates: clients` (AF45): the tab of the firm's Updates the in-app notice is listed
under; the inbox item carries it as `audience` (`all` for a key with none). `CatalogueTest` checks that no member key lacks it. Tests: `DeliveryPolicyTest`, `ControlsRoutingTest`,
`ControlsApiTest`, `DailyDigestTest`, `CountsParamTest`.

The nine keys of the individual client journey (AF61: `practice.lead.self_signup`, `practice.proposal.to_sign`,
`work.request.item_rejected`, `work.request.missing`, `work.request.item_available`, `work.return.filed`,
`billing.invoice.issued`, `case.tax_to_pay`, `case.refund_due`) are catalogue entries like the others and have no flag of their own
(a key nobody sends does nothing). SMS and Viber carry only the fixed `notice` line of `catalogue/texts.yaml` and a link; Viber is
offered on `work.return.filed` and `case.tax_to_pay`, off until the person opts in.
Two keys are `locked`: `practice.proposal.contract_confirmed` and `practice.proposal.withdrawal_received` (V44), the confirmation of a
private person's contract with a firm and the receipt of a withdrawal. They are not sent while `firm.notifications` is off for the
firm, so switch that on before `firm.proposals`.
A catalogue `link` may list alternatives separated by `|` (`/portal/poas/{poaId} | /portal/proposals/{proposalId}`): the
first whose refs the command carries is used, none sends the person to the audience home.

## The portal's Notifications page (AF61)

Behind the flag `portal.notices_page` (default off, 404 when off): `GET /v1/notifications/sent?limit=&before=` (what was sent to the
caller, one item per command with its channels and delivery status, newest first, paged by `before`) and
`GET /v1/notifications/catalogue?audience=contact|account&locale=bg|en` (the texts and channel defaults of one portal audience; member
keys are never returned). Code: `controller/NotificationController`, `service/SentService`, `service/NoticeCatalogueService`,
`config/NoticesPageFlagGate` (in `FlagConfig`), `DeliveryRepository.sentGroups` (migration `V10`, an index). Test `NoticesPageTest`.

## Suppression list and unsubscribe (U11, U12)

Rules in [SKILL.md](SKILL.md). Settings (environment, all blank by default, set from secrets, never committed):
`NOTIFICATION_EMAIL_EVENTS_SECRET` (signature of `POST /v1/webhooks/email-events`; blank refuses every call),
`NOTIFICATION_ADDRESS_HASH_KEY` (key of the address hashes on the suppression list; blank: nothing is recorded or checked, the
webhook answers 503), `NOTIFICATION_UNSUBSCRIBE_SECRET` (key of the unsubscribe tokens; blank: no header, no link) and
`NOTIFICATION_PUBLIC_BASE_URL` (where a mail reader reaches the service, default `http://localhost:8086`). Two flags in
`flags/registry.yaml`, both off by default: `notifications.email_suppression` (the senders check the list) and
`notifications.email_unsubscribe` (preferences API, unsubscribe link, `List-Unsubscribe` headers, stored choices applied); switch them on
with `NOTIFICATION_FLAGS_ENABLED`. Tables (migration `V4`): `email_suppression`, `email_event`, `email_preference`. Code:
`controller/EmailController`, `service/` `EmailEventService`, `SuppressionService`, `EmailSendPolicy`, `UnsubscribeService`,
`EmailPreferenceService`, `crypto/EmailHmac`. Tests: `EmailSuppressionTest`, `EmailEventsUnconfiguredTest`, `EmailUnsubscribeTest`,
`TemplateCategoryTest`, `UserErasureCoverageTest`.

Every template says what it is for in `params.yaml`: `category: security | transactional | reminders`.

## Templates

`templates/<name>/` holds `bg.html`, `bg.txt`, `en.html`, `en.txt`, `subject.yaml` (`bg:` and `en:`
subjects) and `params.yaml` (the `category:` and the allowed parameters, each with a `kind` of `link`, `first_name` or
`date` or `counts` (digest only: lines of a count, a tab and a catalogue label), `code` or `version` (a legal document's
version label, V15) and a `sample` used for previews and tests). `templates/_layout/` is the shared frame:
600 px single column, one Indigo `#4338CA` button, no images, footer per language.

- Placeholders are `{{name}}`. Every placeholder must be in `params.yaml`, and every param must
  appear in every body (html and txt, both languages). A param with `optional: true` (V15) may be left out (a
  template's optional params come together or not at all) and appears only inside a section
  `{{#name}}...{{/name}}`, printed when it is given and dropped when not; the subject has no optional part. In HTML a button is
  `<a class="btn" href="{{link}}">Label</a>`; the layout inlines the button style.
- Values in HTML are escaped. Links must be http(s) on a host from `allowed-link-hosts`.
- No amounts, identifiers or tax data: only links, first names and dates exist as parameter kinds,
  and the build test fails on keys or words such as amount, egn, iban, income.
- A new template is a new folder; no code changes.

Preview while editing (start with `--spring.profiles.active=dev`):
`http://localhost:8086/dev/templates` lists them, `/dev/templates/verify_email/bg` renders HTML,
add `?format=txt` for plain text.

## Run and test

```
pnpm infra:up                                         # PostgreSQL, NATS, Mailpit
.\gradlew.bat :services:notification-service:bootRun --args="--spring.profiles.active=dev"
.\gradlew.bat :services:notification-service:test     # needs the infra above
```

Mail lands in Mailpit at http://localhost:8025. Settings (environment): `NOTIFICATION_DB_URL`,
`NOTIFICATION_DB_USER`, `NOTIFICATION_DB_PASSWORD`, `NATS_URL`, `MAIL_HOST`, `MAIL_PORT`,
`MAIL_FROM`, `NOTIFICATION_LINK_HOSTS` (comma separated), `NOTIFICATION_SENDER` (`smtp` or `log`).

## Container and cluster

`Dockerfile` (build context: the repository root; Temurin 21, uid 10001). Build and push in the VM:
`scripts/docker-build-all.sh --push notification-service`. Manifests:
[deploy/k8s/base/apps/notification-service](../../deploy/k8s/base/apps/README.md): Deployment on 8086 with
actuator probes, database `notification`, NATS and SMTP from the ConfigMap. SMTP is the Mailpit of the data
namespace in every environment until a mail provider is chosen (`MAIL_PLACEHOLDER` in
`scripts/k8s-gen-overlays.mjs`). Nothing may reach the pod (NetworkPolicy); its egress is DNS, PostgreSQL, NATS,
Mailpit and identity-service only. `/dev/templates` needs the `dev` Spring profile, which no manifest sets.

## Behaviour worth knowing

- Idempotent by `messageId`: the `message_log` row is the guard; a redelivery of a sent, refused or
  dead message does nothing.
- A delivery holds a 60 s lease on the message (`claimed_until`): an overlapping delivery of the same id (replica, redelivery,
  duplicate publish) gets `MessageBusyException` and is retried later, so one e-mail leaves. One duplicate remains possible and is
  accepted: a crash after the provider took the mail and before `sent` was written is sent again after the lease (notices: after
  10 minutes). `IdempotentDeliveryTest` covers both.
- A refused request (unknown template, bad locale, parameter not allowed, bad link) is logged as
  `refused` and acknowledged: retrying cannot help.
- A provider failure is retried in process (3 attempts, doubling waits), then the message returns
  to the queue (10 deliveries with growing waits, nearly four hours; phone codes 5, two and a half minutes), then it is marked `dead`.
- `message_log` stores template, locale, user id, status, provider id, attempt count and times.
  No email address and no body, ever. Logs carry message ids and codes only.
