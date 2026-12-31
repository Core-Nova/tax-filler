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
  "params": {                                           // only the template's allowed params; all required but its optional ones
    "link": "https://app.taxfiller.localhost/verify-email?token=..."
  },
  "reason": "user.registered"                           // why, for the log; a short code, no personal data
}
```

### Parameters

`params` is checked against the template's `params.yaml`. A key that is not listed is refused, a
listed key that is missing is refused, unless the template marks it `optional` (V15): a template's optional params are
given all together or not at all (one without the others is refused as missing), and the template prints them only in a
section that is left out when they are absent. Each param has a kind:

| kind | Accepts | Printed as |
| --- | --- | --- |
| `link` | `http` or `https` URL, up to 2048 characters, host in notification-service's allowed list, no credentials | as given |
| `first_name` | letters, spaces, `'`, `.`, `-`; 1 to 60 characters | as given |
| `date` | ISO date `yyyy-mm-dd` | `dd.mm.yyyy` |
| `code` | 6 to 8 digits: a one-time code the reader types (AC07) | as given |
| `version` | the version label of a legal document (V15): a letter or digit, then letters, digits, `.` or `-`; 1 to 32 characters | as given |

There is no kind for amounts, identifiers (ЕГН, IBAN) or tax data. Do not put any in `params`,
in a template or in `reason`.

## Templates in place

| `template` | Params | Used by |
| --- | --- | --- |
| `verify_email` | `link`; optional (V15, all four or none): `terms_version`, `terms_link`, `privacy_version`, `privacy_link` | identity-service, registration and resend (a repeated sign-up of an unverified address, the admin resend). The optional params name the versions of the terms and the privacy notice the account accepted (its newest decision on each purpose is a consent), each `..._link` to `<web app>/legal/<document>`; an account with no consent on record gets the e-mail without them |
| `welcome` | `first_name`, `link` | not wired yet |
| `password_reset` | `link` | identity-service, `POST /v1/password-reset/requests` (link to `<web app>/reset-password?token=...`, valid 30 minutes, single use; `reason` `password_reset.requested`) |
| `password_changed` | `date`, `link` | identity-service (U06): after a completed password reset and after a change while signed in (`POST /v1/users/me/password`, G17a); to the account's address; `date` the day (Europe/Sofia), `link` to `<web app>/account/security`; `reason` `password.changed` |
| `email_change_confirm` | `link`, `date` | identity-service, `POST /v1/users/me/email-change` (U06, G17a): to the NEW address only, and only when no other account has it; `link` to `<web app>/account?emailChange=<token>` (32 random bytes, only the SHA-256 stored, 24 hours, single use, a newer request ends it; confirming needs the same account signed in); `date` the last day it works (Europe/Sofia); `recipient.userId` the account's id; `reason` `email_change.requested` |
| `email_changed_notice` | `date`, `link` | identity-service, `POST /v1/users/me/email-change/confirm` (U06, G17a): to the OLD address after the change; `date` the day, `link` to `<web app>/account/security`; no param carries the new address, so the message cannot show it; `reason` `email.changed` |
| `new_sign_in` | `date`, `link` | identity-service (U07): a sign-in from a device (coarse browser and system label) the account has not used before, not the first ever; `reason` `sign_in.new_device`; no device, address or place in the message |
| `two_factor_changed` | `date`, `link` | identity-service (U07): second factor switched on or recovery codes replaced; `reason` `two_factor.changed`. Disabling has no endpoint yet |
| `sign_in_method_changed` | `date`, `link` | identity-service (GS07): sign-in with Google was linked to or unlinked from the account; `reason` `sign_in_method.linked` or `sign_in_method.unlinked`; one wording for both, no provider account, address or name in the message; `link` to `<web app>/account/security` |
| `document_ready` | `link` | filing-service (U08): a scanned document waits for checking; at most one an hour per person; `messageId` `document_ready-<documentId>`; to the contact e-mail of the case's details, none if absent; `link` to `<web app>/documents`; `reason` `document.waiting`; no document type or value |
| `return_unfinished` | `link` | filing-service (U09): an open case unchanged for 3 days and again for 10 days (not after 30); `messageId` `return_unfinished_first\|second-<caseId>-<last change in epoch seconds>`; `reason` `return.unfinished_3d` or `return.unfinished_10d`; link only |
| `deadline_reminder` | `date`, `link` | filing-service (O07, flag `email.deadline_reminders`): an open return, at 30, 7 and 1 days before the filing deadline (configurable), once per case and offset; `date` the deadline from tax-engine's rule pack (`[verify]`), `link` to `<web app>/return`; `messageId` `deadline-<n>d-<caseId>-<date>`; `reason` `return.deadline_<n>d`; category `reminders` (can be unsubscribed from); no amounts or return content |
| `documents_requested` | `link` | notification-service itself (N12, flag `email.accountant_network`), from filing-service's event `case.documents_requested`, not from this command: an accountant acting for the client asked for documents; one mail per request (`messageId` `documents_requested-<requestId>`); to the client's address from identity-service, in the language of the client's notification preferences (else `bg`); `link` to `<web app>/documents`; `reason` `case.documents_requested`; category `transactional`; never the kinds asked for, the notes or the accountant's name |
| `return_awaiting_approval` | `link` | notification-service itself (N13, flag `email.accountant_network`), from filing-service's event `case.awaiting_approval`: the accountant sent the return to the client for approval; nothing when the client moved it; one mail per event (`messageId` `return_awaiting_approval-<eventId>`); address and language as above; `link` to `<web app>/approval`; `reason` `case.awaiting_approval`; category `transactional`; no amounts or return content |
| `plan_purchase_confirmed` | `date`, `start_date`, `withdrawal_date`, `link`, `terms_link`; optional, all four or none: `request_version`, `request_date`, `ack_version`, `ack_date` | notification-service itself (V14, ЗЗП чл. 50, 55, 57 `[verify]`), from billing-service's `billing.plan.purchased.v1`: confirmation of a paid plan contract on a durable medium; no flag of its own (billing-service publishes behind `billing.withdrawal`); one mail per purchase (`messageId` `plan_purchase_confirmed-<purchaseId>`); address from identity-service, language from the notification preferences (else `bg`); dates in Europe/Sofia, `withdrawal_date` the last day to withdraw, `link` to `<web app>/account` (the online withdrawal function), `terms_link` to `<web app>/legal/terms` (the model withdrawal form); with an early start the express request and the acknowledgement with their text versions and days; `reason` `billing.plan.purchased.v1`; category `transactional` (cannot be unsubscribed from); no amount |
| `plan_withdrawal_received` | `date`, `time`, `statement_version`, `link`; optional: `refund_date`; optional, all four or none: `consumer_name`, `plan`, `contract_date`, `email` | notification-service itself (V14, ЗЗП чл. 52а, 55 `[verify]`), from billing-service's `billing.plan.withdrawn.v1`: the withdrawal statement was received; `date` and `time` when it was received (Europe/Sofia), `statement_version` its text's version; the four statement params repeat the statement itself, as ЗЗП чл. 52а, ал. 5 asks: `consumer_name` the name the person gave, `plan` the plan's key, `contract_date` the day of the contract, `email` the address this mail goes to (absent only for a statement of a text before 2027-01); `refund_date` (only when `refundDue`) the day received plus `taxfiller.notification.plan-mail.refund-days` (14), refund by the means of payment used; one mail per purchase (`messageId` `plan_withdrawal_received-<purchaseId>`); `link` to `<web app>/account`; `reason` `billing.plan.withdrawn.v1`; category `transactional`; no amount |
| `delegation_invitation` | `link`, `date` | identity-service, `POST /v1/delegations/invitations` (PV10): link to `<web app>/accountant/invitations/accept?code=...`, `date` the last day the code works (7 days, single use); `recipient.userId` is the inviting client's id (the accountant may have no account yet); `reason` `delegation.invited` |
| `break_glass_opened` | `date`, `link` | identity-service, `POST /v1/admin/break-glass/{id}/token` (PV13): a support member opened the user's data in an approved break-glass session; `link` to `<web app>/data-access`; `reason` `breakglass.opened`; no ticket, reason or staff name in the message |
| `firm_invitation` | `link`, `date` | identity-service, `POST /v1/invites` (AX04): link to `<web app>/firm/invitations/accept?code=...`, `date` the last day the code works (7 days, single use); `recipient.userId` is the inviting member's id (the invited person may have no account yet); `reason` `firm.invited` |
| `portal_invitation` | `link`, `date` | identity-service, `POST /v1/contact-invites` (asked by practice-service): link to `<web app>/portal/invitations/accept?code=...`, `date` the last day the code works (7 days, single use); `recipient.userId` is the inviting member's id (the contact may have no account yet); `reason` `portal.invited` |
| `firm_join_existing` | `link` | identity-service (AF56, `SelfSignupEventRecorder`): to a verified account whose address signed up on a firm's public page; link to `<web app>/firms/<slug>/join` (sign in and join); no account change, no name; `reason` `firm.self_signup_existing`; category `transactional` |
| `client_claim_invitation` | `link`, `date` | identity-service, `POST /v1/workspaces/{id}/clients/{taxpayerId}/invite` (AC06): link to `<web app>/claim?code=...` where the managed taxpayer signs up with the contact address and the account becomes theirs; `date` the last day the code works (7 days, single use, a new invite replaces it); `recipient.userId` is the inviting member's id (the client has no account yet); `reason` `client.claim_invited` |
| `client_approval_request` | `link`, `date` | identity-service, `POST /v1/workspaces/{id}/clients/{taxpayerId}/approval-links` (AC07, flag `accountant.client_approval_link`): to the managed client's contact address, link to `<web app>/approve/<token>` (7 days, single use, bound to one version of the return, a newer link revokes it), `date` the last day it works; `recipient.userId` is the managed taxpayer's id (no account); `reason` `approval_link.sent`; category `transactional`; no amounts, name or return content |
| `approval_code` | `code` | identity-service, `POST /v1/approval-links/code` (AC07): the 6-digit code the link page asks for, to the same address; valid 10 minutes, at most one a minute and five per link; `recipient.userId` the managed taxpayer's id; `reason` `approval_link.code`; category `security` |
| `terms_changed` | `date`, `link`, `close_link` | identity-service (V07, flag `email.terms_changed`): an hourly job, 14 days before any new version of `terms`, or a material one of `privacy` (docs/legal/versions.yaml, with `effective`), applies, up to that day; to every account with a verified address that has not accepted that version, once per account, document and version (`legal_change_notice`); `date` the day it applies to that account, never sooner than 14 days after the e-mail (V16: an account told late gets the later day; new terms are asked for only after one calendar month from the e-mail), `link` to `<web app>/legal/<document>`, `close_link` (V16) to `<web app>/account`, where the account is deleted, which ends the contract; `messageId` `terms_changed-` and 32 hex characters of SHA-256 over document, version and account; `reason` `legal.terms_changed`; category `transactional`; one wording for both documents and for a material or a small change, with the reader's three choices of ЗЗП чл. 147б, ал. 2 and 3 (accept, end the contract free of charge, or write within one month that they stay on the old terms); no name or content of the change |
| `accountant_terms_changed` | `date`, `link` | identity-service (V46, flag `email.terms_changed`): the same job, 30 days before a material new version of `accountant-terms` or `data-processing-addendum` applies, up to that day; to every active partner of a firm that has not accepted that version and, for `accountant-terms`, to every individual accountant who has not (not a rejected or downgraded one), once per account, document and version (`legal_change_notice`); `date` the day it applies to that reader, never sooner than 30 days after the e-mail; `link` to `<web app>/legal/<document>`; `messageId` `accountant_terms_changed-` and 32 hex characters as for `terms_changed`; `reason` `legal.terms_changed`; category `transactional`; one wording for both documents; no name, firm or content of the change |
| `account_inactivity_warning` | `date`, `link` | identity-service (V17, flag `privacy.inactivity_purge`, off): a job every 6 hours warns each account unused (no sign-in, no session refresh) for `inactive-account.period-days` minus `warning-days` [proposals: 730 and 30 days], once per warning (`inactivity_warning`, claimed in the transaction that writes the request to the identity outbox); only active accounts with a verified address, no staff role, no active firm membership and no unclaimed managed client; `date` the first day the account may be deleted (Europe/Sofia; never before the whole period, never sooner than `warning-days` after the e-mail), `link` to `<web app>/account` (signing in keeps the account; the data can be downloaded there); a sign-in cancels the warning; `reason` `account.inactivity_warning`; category `transactional`; no activity date, name or content |
| `draft_deletion_warning` | `date`, `link` | notification-service from filing-service's `case.draft_expiring` (V17, flag `privacy.draft_purge` at the publisher): a taxpayer's own unfinished return unchanged for `draft.period-days` minus `warning-days` [proposals: 365 and 30 days]; the address from identity-service at send time; `messageId` `draft_deletion_warning-<eventId>`; `date` the first day the return may be deleted, `link` to `<web app>/return`; any change cancels the warning; `reason` `case.draft_expiring`; category `transactional`; no year, status or content |

## Attachments and meeting invitations (AF16)

The mail request inside notification-service has `attachments` (additive, default none): `filename`, `contentType` and
`content` as text, attached as they are. Only notification-service itself sets it (the meeting invitation below); the
command `notify.email.requested` of other services does not offer it. Nothing personal or tax related goes in an attachment.

The command `notify.calendar_invite.requested` (stream NOTIFY, schema in `contracts/asyncapi/events.yaml`) is sent by
work-service (flag `firm.calendar`) for each person of a meeting: `method` `REQUEST` (invitation or update) or `CANCEL`.
notification-service (flag `firm.notifications`, durable `notification-calendar-invite`) looks the address up in identity
at send time (never stored, never in the command), uses the template `meeting_invite` or `meeting_cancelled` in the
language of the person's preferences and attaches `invite.ics` (`text/calendar; method=REQUEST|CANCEL; charset=UTF-8`).
The iCalendar object follows RFC 5545: `UID` `<meetingId>@calendar.taxfiller`, `SEQUENCE` (raised by work-service on a
change of title, time, zone, place or link), `DTSTART;TZID=Europe/Sofia` with a generated `VTIMEZONE`, `ORGANIZER`,
`ATTENDEE;RSVP=TRUE` with `PARTSTAT`, `VALARM` per reminder, lines folded at 75 octets and text escaped.
Idempotent by `messageId` (`mi-` and 32 hex characters of a digest of meeting, person, version and method).

| `template` | Params | Used by |
| --- | --- | --- |
| `meeting_invite` | `date`, `link`, `accept_link`, `decline_link` | notification-service, from `notify.calendar_invite.requested` (`REQUEST`); `date` the start in the meeting's zone; `accept_link` and `decline_link` the one-click answer links (signed, single use, valid until a day after the meeting; the page asks nothing and posts the token to work-service); `reason` `calendar.invited`; category `transactional` |
| `meeting_cancelled` | `date`, `link` | the same (`CANCEL`); `reason` `calendar.cancelled` |

The title of a meeting is sealed in work-service. It travels only in this command (24 hours of stream retention) so the
mail can show it; it is never logged and never in an event. Answers by e-mail (an iTIP `REPLY` from the mail client) are
not read: that needs the inbound mail of AF14. Until then a calendar program's Accept button does not update the meeting;
the links in the mail do.

Reminders are not mail of their own: work-service sends `notify.requested` with the keys `work.meeting.reminder` (members)
and `work.meeting.reminder_contact` (portal contacts), refs `meetingId` only.

## The recipients' audience on `notify.requested` (V27)

`notify.requested` carries account ids, never a role, so notification-service cannot tell a firm member from a portal
contact by itself. The publisher declares it in the optional field `recipientAudience` (`member` or `contact`; schema
`NotifyRequested` in `contracts/asyncapi/events.yaml`), one value for every recipient of the command (a command that
reaches both kinds is two commands). notification-service checks it against the key's catalogue `audience`:

| Command | Key not `restricted` | `restricted` key (today `compliance.*`, members only) |
| --- | --- | --- |
| `recipientAudience` equals the key's audience | sent | sent |
| `recipientAudience` differs (or is not a known code) | refused `audience_mismatch` | refused `audience_mismatch` |
| no `recipientAudience` | sent, as before V27 | flag `notifications.audience_strict` on: refused `audience_undeclared`; off (default): sent and counted `notification.audience.would_refuse{reason=audience_undeclared}` |

A refused command is acknowledged (never retried), counted in `notification.refused{reason}`, logged with the event id,
key and code only, and leaves no delivery record. Publishers fill it from what they already know about the recipient
(the firm's member list or the client group's portal contacts); `libs/messaging` `NotifyRequested` has the field and
every publisher (billing, compliance, conversation, practice and work) sends it. `notifications.audience_strict` stays off until
the `notification.audience.would_refuse` metric has been watched and shows no undeclared notice.

## Texts: `notify.sms.requested` (AF21)

The text command, on the same stream: `{messageId, template, locale, recipient: {userId, phone}, params, reason}` (schema
`TextRequested` in `contracts/asyncapi/events.yaml`). `template` is a `command` text of notification-service's
`catalogue/texts.yaml` (today `verify_phone`, param `code`, 6 to 8 digits); `phone` is E.164, used to deliver only. Sent by
identity-service for the phone verification code (after the commit, no outbox); handled with durable
`notification-sms-requested` while `notifications.sms` is on. Texts carry no names, amounts or tax data: notices by SMS or
Viber are always the fixed "new message from your accountant" and a link.

## Outcomes

| Case | Result | Message log status |
| --- | --- | --- |
| Sent | acknowledged | `sent` (with provider id) |
| Same `messageId` again | acknowledged, nothing sent | unchanged |
| Unknown template, unsupported locale, param not allowed, missing or invalid, bad recipient | acknowledged, nothing sent, warning logged with a code | `refused` (with code) |
| Payload is not valid JSON of this shape, or `messageId` malformed | acknowledged, dropped, warning logged | none |
| Same `messageId` while another delivery is sending it | not acknowledged (`MessageBusyException`), redelivered later by the queue; at most one reaches the provider (60 s lease, `message_log.claimed_until`) | unchanged |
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
