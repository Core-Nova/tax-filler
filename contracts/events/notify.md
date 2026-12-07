# Notify contract: `notify.email.requested`

The only way a service asks for an email to be sent. notification-service owns the stream, the
templates (`services/notification-service/templates/`) and the SMTP provider; other services
publish this command and never send email themselves.

| | |
| --- | --- |
| Stream | `NOTIFY` (file storage, retention 24 h, subjects `notify.>`) |
| Subject | `notify.email.requested` |
| Message id | the `messageId`, also sent as the `Nats-Msg-Id` header (stream de-duplication, 120 s window) |
| Consumer | durable pull consumer `notification-service`, explicit ack, 5 deliveries with backoff |
| Code | `libs/messaging`: `NotifyContract`, `EmailRequested`, `JetStreamCommandPublisher` |

## Payload

```jsonc
{
  "messageId": "7f6c1b0e-6b0e-4f0e-9a52-0c1c2d3e4f50", // unique per email; 8 to 100 chars of A-Z a-z 0-9 . _ : -
  "template": "verify_email",                           // a folder under templates/; unknown names are refused
  "locale": "bg",                                       // "bg" or "en"
  "recipient": {
    "userId": "0f8fad5b-d9cb-469f-a165-70867728950e",   // stored in the message log
    "email": "user@example.com"                         // used to deliver; never stored, never logged
  },
  "params": {                                           // only the template's allowed params, all required
    "link": "https://app.taxfiller.localhost/verify-email?token=..."
  },
  "reason": "user.registered"                           // why, for the log; a short code, no personal data
}
```

### Parameters

`params` is checked against the template's `params.yaml`. A key that is not listed is refused, a
listed key that is missing is refused. Each param has a kind:

| kind | Accepts | Printed as |
| --- | --- | --- |
| `link` | `http` or `https` URL, up to 2048 characters, host in notification-service's allowed list, no credentials | as given |
| `first_name` | letters, spaces, `'`, `.`, `-`; 1 to 60 characters | as given |
| `date` | ISO date `yyyy-mm-dd` | `dd.mm.yyyy` |

There is no kind for amounts, identifiers (ЕГН, IBAN) or tax data. Do not put any in `params`,
in a template or in `reason`.

## Templates in place

| `template` | Params | Used by |
| --- | --- | --- |
| `verify_email` | `link` | identity-service, registration and resend |
| `welcome` | `first_name`, `link` | not wired yet |
| `password_reset` | `link` | identity-service, `POST /v1/password-reset/requests` (link to `<web app>/reset-password?token=...`, valid 30 minutes, single use; `reason` `password_reset.requested`) |
| `password_changed` | `date`, `link` | not wired yet |
| `delegation_invitation` | `link`, `date` | identity-service, `POST /v1/delegations/invitations` (PV10): link to `<web app>/accountant/invitations/accept?code=...`, `date` the last day the code works (7 days, single use); `recipient.userId` is the inviting client's id (the accountant may have no account yet); `reason` `delegation.invited` |
| `break_glass_opened` | `date`, `link` | identity-service, `POST /v1/admin/break-glass/{id}/token` (PV13): a support member opened the user's data in an approved break-glass session; `link` to `<web app>/data-access`; `reason` `breakglass.opened`; no ticket, reason or staff name in the message |
| `firm_invitation` | `link`, `date` | identity-service, `POST /v1/invites` (AX04): link to `<web app>/firm/invitations/accept?code=...`, `date` the last day the code works (7 days, single use); `recipient.userId` is the inviting member's id (the invited person may have no account yet); `reason` `firm.invited` |

## Outcomes

| Case | Result | Message log status |
| --- | --- | --- |
| Sent | acknowledged | `sent` (with provider id) |
| Same `messageId` again | acknowledged, nothing sent | unchanged |
| Unknown template, unsupported locale, param not allowed, missing or invalid, bad recipient | acknowledged, nothing sent, warning logged with a code | `refused` (with code) |
| Payload is not valid JSON of this shape, or `messageId` malformed | acknowledged, dropped, warning logged | none |
| Provider down | redelivered after 1 s, 5 s, 30 s, 2 min | `failed`, then `dead` after the 5th delivery |

The publisher gets no reply. A publisher that must know the email was sent reads nothing from this
service: it offers "send again" to the user instead (identity-service limits that to 1 a minute and
5 a day per account).

## Publishing

```kotlin
val publisher = JetStreamCommandPublisher(natsUrl, "identity-service", NotifyContract.streamSpec)
publisher.publish(NotifyContract.EMAIL_REQUESTED, command.messageId, json.writeValueAsBytes(command))
```

Publish after the database transaction that created the link has committed, so a rolled-back
request never sends mail. A publish that fails (NATS away) throws; the caller logs without personal
data and the user can ask for a new link.
