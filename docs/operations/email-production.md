# E-mail in production (U14)

How outgoing e-mail must be set up before real users get mail: a separate sending subdomain, SPF, DKIM, DMARC, bounce
and complaint handling, unsubscribe headers, and a weekly check from staging. Today every environment sends through
Mailpit (`MAIL_PLACEHOLDER` in `scripts/k8s-gen-overlays.mjs`); nothing here is applied yet. All names below are
placeholders: `<domain>` is the product's registered domain, `<provider>` the mail provider. No real domain, key or
address belongs in this file or in the repository.

Open owner decisions: provider, region and domain are S22; the firm's own mail domain, MX and inbound provider are AF14.
Related: [Runbook](runbook.md) (rotate secrets) · [notification-service SKILL](../../services/notification-service/SKILL.md)
(U11 unsubscribe, U12 suppression) · [deploy/README.md](../../deploy/README.md) · [conversation-service](../../services/conversation-service/SKILL.md).

## 1. Two domains, two jobs

| Traffic                                                   | Domain                              | Sent by                                    | Notes                                                                    |
| --------------------------------------------------------- | ----------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| Product mail (verify, reset, reminders, digests, notices) | `mail.<domain>` (sending subdomain) | notification-service, one provider account | From `no-reply@mail.<domain>`; bounces return to `bounce.mail.<domain>`  |
| A firm's correspondence with its clients                  | the firm mail domain (AF14)         | conversation-service, the firm's mailbox   | Separate reputation and records; inbound MX lives here, never on `mail.` |

Rules: the sending subdomain has **no MX for people** (nothing reads mail there; the provider's bounce host is the only
MX under `bounce.mail.<domain>`). The apex `<domain>` carries no bulk mail, so a spam complaint about reminders cannot
damage the apex or the firm domain. Staging uses its own subdomain (`mail.staging.<domain>`) and a sandbox account, never
the production sender.

## 2. SPF

- Publish on `mail.<domain>` and on the bounce host: `v=spf1 include:<provider SPF host> -all`. One SPF record per name,
  at most 10 DNS lookups (count the provider's includes), end with `-all` once DMARC reports show no legitimate sender is
  missing (start with `~all` during the ramp in section 4).
- Alignment: DMARC needs the envelope sender (Return-Path) in the same organisational domain as From. Set the provider's
  custom return-path to `bounce.mail.<domain>`; otherwise SPF passes for the provider's domain and does not align.

## 3. DKIM

- Use the provider's CNAME or TXT selectors on `mail.<domain>` (`<selector>._domainkey.mail.<domain>`); the signing domain
  (`d=`) must be `mail.<domain>` (aligned), not the provider's domain.
- Key length 2048-bit RSA (1024 only if a DNS host cannot hold the longer TXT; split strings at 255 characters).
- Rotation every 6 months and at once after a suspected leak: publish the new selector, wait for DNS TTL, switch signing
  to it, keep the old selector published 7 days (mail in flight), then remove it. Use two selector names alternately
  (`<selector>-a`, `<selector>-b`). Record the date in the owner's calendar; the weekly check (section 8) proves signing
  works after every change.

## 4. DMARC

Record `_dmarc.mail.<domain>` (and `_dmarc.<domain>` for the apex, which should say `p=reject` as nothing legitimate
sends from it). Ramp, each step at least two weeks with clean aggregate reports:

| Step | Record                                                                        | Move on when                                               |
| ---- | ----------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1    | `v=DMARC1; p=none; rua=mailto:dmarc-reports@<report domain>; adkim=r; aspf=r` | every legitimate source shows SPF or DKIM pass and aligned |
| 2    | `v=DMARC1; p=quarantine; pct=25; rua=...` then `pct=100`                      | no legitimate mail quarantined for two weeks               |
| 3    | `v=DMARC1; p=reject; rua=...; sp=reject`                                      | steady state                                               |

- `rua` goes to a mailbox on a domain the owner controls and monitors (a report-processing service is optional; raw XML
  is hard to read). If it is a different domain from the one reported, that domain must publish
  `mail.<domain>._report._dmarc.<report domain> TXT "v=DMARC1"`.
- Report addresses are business mailboxes, not personal. No `ruf` (forensic reports contain message content).
- Add MTA-STS and TLS-RPT for the inbound firm domain at AF14 time (not for the send-only subdomain).

## 5. Bounces and complaints

The provider reports them to a webhook; a relay maps the provider format to
`POST /v1/webhooks/email-events` (signed with `NOTIFICATION_EMAIL_EVENTS_SECRET`), which fills the suppression list
(U12, flag `notifications.email_suppression`). Switch the flag on before the first real send. Targets: hard bounces
under 2 %, complaints under 0.1 % of delivered; above that, stop non-security mail and find the cause. Soft bounces change
nothing in the list; the provider retries. Provider-side suppression lists stay on as a second layer. The webhook stores
only address hashes, never addresses (CLAUDE.md, no personal data in logs).

## 6. List-Unsubscribe

U11 adds `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` to mail of optional categories
(reminders, digest), behind `notifications.email_unsubscribe`. Providers (Gmail, Yahoo) require one-click unsubscribe
and a spam-complaint rate under 0.3 % for bulk senders, so the flag is on before reminders go to real users. It needs
`NOTIFICATION_UNSUBSCRIBE_SECRET` and `NOTIFICATION_PUBLIC_BASE_URL` (a public HTTPS host). Security and transactional mail
carry no such header by design. If U11 is not yet merged when you read this, treat this section as the requirement.

## 7. Owner checklist

Decide (S22, AF14):

- [ ] Provider `<provider>`, its region (EU, as the SKILL says) and the data processing agreement.
- [ ] Registered domain `<domain>`; who controls its DNS and where the registrar login lives (password manager).
- [ ] Firm mail domain, MX and inbound provider (AF14), kept apart from `mail.<domain>`.
- [ ] DMARC report mailbox on `<report domain>` and who reads it weekly.

Do (DNS, at the provider and registrar):

- [ ] `mail.<domain>`: SPF TXT, 2 DKIM selectors, DMARC step 1 (section 4); custom return-path CNAME `bounce.mail.<domain>`.
- [ ] Same for `mail.staging.<domain>` with a separate provider sandbox/subaccount.
- [ ] Sandbox inbox on a reserved test domain (section 8) and its API token.
- [ ] Cluster Secrets (never committed): SMTP/API credentials for notification-service, `NOTIFICATION_EMAIL_EVENTS_SECRET`,
      `NOTIFICATION_UNSUBSCRIBE_SECRET`, `NOTIFICATION_ADDRESS_HASH_KEY`; set `MAIL_HOST`, `MAIL_PORT`, `MAIL_FROM`
      (`Tax Filler <no-reply@mail.<domain>>`) and open the egress policy for the provider's address
      (`deploy/k8s/base/apps/notification-service/deployment.yaml`, generator `configPatches`).
- [ ] Webhook relay from the provider to `/v1/webhooks/email-events`; flags `notifications.email_suppression` and
      `notifications.email_unsubscribe` on.
- [ ] Warm-up: start with the least risky traffic (security mail) at low volume and raise over two to four weeks.
- [ ] Calendar: DKIM rotation (6 months), DMARC step reviews, weekly check result.

## 8. Weekly sandbox check from staging

`scripts/mail-sandbox-check.mjs` (tests: `node --test scripts/mail-sandbox-check.test.mjs`) sends one synthetic message
through the staging notification path to a sandbox inbox and reads the receiving server's `Authentication-Results`.
It fails (exit 1) unless `spf`, `dkim` and `dmarc` all pass and the DKIM and SPF domains align with the From domain. Exit
2: the trigger refused or the message did not arrive in time; exit 3: configuration missing. Output is one JSON line
(token and verdicts only, no addresses or bodies). Recipients must be on a reserved test domain
(`.test`, `.example`, `.invalid`, `.localhost`, `example.com/net/org`); anything else is refused before a request is made.

The CronJob `mail-sandbox-check` exists in the **staging overlay only** (generator `mailCheckYaml`; Mondays 05:17 UTC) and is
**suspended**. To turn it on:

1. Build and push the image (once, and after script changes), in the VM:
   `docker build -f scripts/mail-sandbox-check/Dockerfile -t localhost:5000/taxfiller/mail-sandbox-check:dev .` and push it.
2. Create the Secret `mail-check-credentials` in `taxfiller-staging` with the keys below (see `deploy/README.md` for how
   secrets are kept; do not commit values):

   | Key                        | Meaning                                                                                                            |
   | -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
   | `MAIL_CHECK_TRIGGER_URL`   | staging endpoint that makes notification-service send the synthetic message (see gap below)                        |
   | `MAIL_CHECK_TRIGGER_TOKEN` | bearer token for it                                                                                                |
   | `MAIL_CHECK_INBOX_URL`     | sandbox inbox API: `GET <url>?subject=<token>` returns `{ "messages": [ { "raw": "<RFC 5322>" } ] }`, newest first |
   | `MAIL_CHECK_INBOX_TOKEN`   | bearer token for it (optional)                                                                                     |
   | `MAIL_CHECK_RECIPIENT`     | sandbox address on a reserved test domain, e.g. `check@sandbox.example`                                            |
   | `MAIL_CHECK_FROM_DOMAIN`   | expected From domain, `mail.staging.<domain>` (optional but recommended)                                           |

3. `kubectl -n taxfiller-staging patch cronjob mail-sandbox-check -p '{"spec":{"suspend":false}}'`; run once by hand with
   `kubectl -n taxfiller-staging create job --from=cronjob/mail-sandbox-check mail-check-manual`.
4. Staging is parked at 0 replicas by default (`pnpm k8s:unpark staging`); the check needs it up for the run, or the
   trigger fails with exit 2. Alert on a failed Job (monitoring, Y12) once alert routing exists.

Known gaps (not built; owner or a later item): (a) the staging trigger endpoint and the template `mail_sandbox_check` do not
exist yet: it needs a staging-only, token-protected way to enqueue one `notify.email.requested` for a sandbox recipient;
(b) the sandbox inbox API above is a thin adapter over whichever provider inbox is chosen (S22); (c) egress from the
`taxfiller-staging` namespace to the trigger and inbox hosts may need a NetworkPolicy entry (`scripts/lib/service-calls.mjs`);
(d) the image is not signed (Kyverno `verify-images` is audit-only everywhere).
