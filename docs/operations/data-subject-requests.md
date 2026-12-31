# Data-subject requests (V20)

How to handle a request from a person about their own data when it arrives by e-mail or through support: access,
rectification, erasure, restriction, objection, portability and withdrawal of consent. This is an operating procedure and
engineering reference, **not legal advice**. Every statement of law carries `[verify]` unless
[the legal review of December 2026](../legal/legal-review-2026-12.md) cites a primary source for it; then the source id
(S1) is given. Counsel confirms the legal parts before the first real user.

Closes gap G10 (rights part) of the [DPIA draft](../legal/dpia-draft.md) once it has been exercised and answers finding
PN2 of the legal review. Related: [Privacy notice](../legal/privacy-notice.en.md) (section 8, "Your rights and how to use
them") · [Breach runbook](breach-runbook.md) · [Runbook](runbook.md) · [Backup and restore](backup-restore.md).

No personal data goes into the tracker, into this file or into a chat tool. Use the request id. The request itself stays in
the mailbox or the support system.

## 1. Rules for every request

1. **Log it the day it arrives** in the tracker (section 5). The clock starts when the request is received (S1, Art. 12(3)),
   not when identity is confirmed; if identity needs checking, ask on the first working day.
2. **Deadline: one month** from receipt. It can be extended by two further months where needed, given the complexity and
   number of requests; the person is told of the extension and the reasons within the first month (S1, Art. 12(3);
   privacy notice section 8). Aim to answer in [20] days so that the extension stays the exception.
3. **No form is required.** A request in any words, in Bulgarian or English, counts. Support does not ask the person to use
   a template [verify].
4. **Free of charge** as a rule; a fee or a refusal for manifestly unfounded or excessive requests is a decision for the
   owner with counsel [verify] (S1, Art. 12(5)).
5. **Answer to the person**, not to a third party, unless the person has authorised it in writing [verify]. A firm acting for
   a client is not enough on its own: the app itself says export and deletion must be done by the person, not through an accountant.
6. Where the request concerns a firm's client records, the firm is the controller of those records (legal review PN19, S20):
   pass the request to the firm within [2] working days, tell the person that you did, and keep the tracker row open until the
   firm has answered or the person has been told whom to ask.
7. If the request shows a breach (someone else got the data), open the [breach runbook](breach-runbook.md) at once.

### 1.1 Who does what

| Role             | Task                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| Support          | Receives, logs, verifies identity (section 2), points to self-service, drafts the answer, closes the row. |
| On-call engineer | Does what only an engineer can: manual changes in services, checks that erasure reached every service.    |
| Owner            | Decides on refusals, extensions, fees, anything unusual; signs the answer to a refusal.                   |
| Counsel          | Advises on a refusal or an exception to erasure before the answer goes out.                               |

## 2. Identity verification

Collect no more data than needed [verify] (S1, Art. 5(1)(c) is the data-minimisation principle; Art. 12(6) lets the
controller ask for additional information when it has reasonable doubts about the person's identity [verify]).

1. **Account e-mail match.** A request sent from the e-mail address of the account, or an answer from it to a message we
   send to it, is enough for low-risk requests (restriction, objection, withdrawal of marketing, a status question).
2. **Signed in.** Better: ask the person to send the request from the signed-in app (support request) so that the session
   proves who they are. Use this for access and portability beyond the self-service export.
3. **Higher risk** (erasure done by hand, access to data that is not in the export, a request from an address that does not
   match): confirm through a link or code sent to the account's address, or ask a question only the account holder can
   answer from the account (for example the date the account was created or a case year). Never ask for a copy of an identity
   document or for the identity number: it would collect more data and the law restricts copies of identity documents (S2,
   ЗЗЛД чл. 25г; counsel confirms the exact limits [verify]).
4. **No account found for the address.** Say so in neutral words that do not reveal whether an account exists, and ask for the
   address used at sign-up.
5. **Someone acts for the person** (a relative, a lawyer): ask for a written authorisation of the person; counsel decides in
   unclear cases [verify].
6. If the person cannot be identified, the request may be refused; tell them why and what they can still do themselves
   (section 4) [verify] (S1, Art. 12(4) and 11).

Keep the check in the tracker as one word (matched, signed in, code, refused); do not store the answers.

## 3. What exists and what is manual, per right

"Self-service" below means only what is built in the code today. Check the flag or screen before pointing a person to it.

| Right                                 | Self-service that exists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | By hand                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access (Art. 15 [verify])             | "Download my data" in the account screen: `GET /api/v1/account/export`, one JSON file, up to three per hour, the person must do it themselves (no accountant), no password hash, second-step secret or token. "Who saw my data": `GET /api/v1/account/data-access`. Sessions: `GET /api/v1/account/sessions` ([account.ts](../../apps/bff/src/routes/account.ts)).                                                                                                                                                                                                                                        | The file holds the recognised text, page images and extracted values of documents and the paid plans too; for a very large account the documents part says `complete: false`, then an engineer gathers the rest ([export.md](../../contracts/events/export.md)). Information the export does not cover (purposes, recipients, retention, sources): answer from the [privacy notice](../legal/privacy-notice.en.md) and the [DPIA draft](../legal/dpia-draft.md); engineer gathers anything else.                                                                                                    |
| Rectification (Art. 16 [verify])      | The person changes answers and details in the app; account data in the account settings (password, e-mail and phone changes, `registerChangeRoutes` in account.ts). Unlinking Google is in the account settings.                                                                                                                                                                                                                                                                                                                                                                                          | A correction the screens do not allow (a wrong name at sign-up, a locked field): engineer changes it in the owning service after verification (section 2), note the id only.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Erasure (Art. 17 [verify])            | "Delete my account": `POST /api/v1/account/deletion` with the password (an account without a password confirms with Google first, `POST /api/v1/account/deletion/reauthentication`). It deletes the data in identity, filing, document, submission and notification services and records each confirmation; every session ends. A document can also be deleted alone; so can one return that is not approved, filed or closed (filing-service `DELETE /v1/cases/{id}`, flag `privacy.draft_delete`, off; "Delete this return" in the app, `DELETE /api/v1/cases/{id}`). The person must do it themselves. | An account the person cannot sign in to: no admin function exists to delete an account (the admin panel has lock, unlock, resend-verification and sign-out-everywhere only). **Not built.** Until it is, the owner decides case by case and an engineer triggers the same deletion through identity-service after verification; write the steps in the tracker note and add a to-do. Billing, practice, work, conversation, insights, compliance and accounting data have no `user.deleted` consumer yet and backups are not purged (DPIA R9, G5, G7): check what remains and say so in the answer. |
| Restriction (Art. 18 [verify])        | None.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Engineer: the admin panel `lock` stops sign-in; that is not the same as restriction of processing, so counsel decides what is needed. Mark the account in the tracker; remove the mark on the person's release. **No built function.**                                                                                                                                                                                                                                                                                                                                                              |
| Objection (Art. 21, S1)               | Marketing and optional analytics: the cookie settings (page statistics and error reports are off by default and need consent). Reminders: preferences in the app.                                                                                                                                                                                                                                                                                                                                                                                                                                         | Objection to processing on legitimate interest (privacy notice section 2): owner and counsel weigh compelling grounds; the person is told the result and the reasons (S1, Art. 21). Stop the processing while it is assessed [verify].                                                                                                                                                                                                                                                                                                                                                              |
| Portability (Art. 20 [verify])        | The same JSON export as access (`GET /api/v1/account/export`). A firm exports a client's records with its own function (`POST /api/firm/v1/clients/:id/exports`).                                                                                                                                                                                                                                                                                                                                                                                                                                         | A format other than JSON or a transfer to another controller: engineer, only data the person gave us on consent or contract [verify].                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Withdrawal of consent (S1, Art. 7(3)) | Consents: `GET` and `POST /api/v1/account/consents` (the app records give and withdraw with the channel). Page statistics and error reports: the cookie settings. Withdrawal is as easy as giving it.                                                                                                                                                                                                                                                                                                                                                                                                     | Health-data consent: the separate ask and withdrawal path are on the account page where `consent.health_data` is on (off in staging and prod). Where it is off: withdraw by hand, stop using the health data and delete it on request. Check by hand what the withdrawal leaves (legal review of 2026-12-30, L2-03 and L2-04). Withdrawal does not affect earlier processing.                                                                                                                                                                                                                       |

When the person only needs a self-service function, answer with the steps (short, in their language) and ask them to say if it
does not work. Keep the row open until they confirm or [14] days pass; the deadline still runs.

## 4. Steps for each request

1. Support logs the request and sets the due date (receipt + one month) in the tracker.
2. Support verifies identity (section 2). If more information is needed, ask once and say the deadline continues.
3. Support picks the right in section 3. A request may name several rights: one tracker row each, same date.
4. If self-service is enough, send the steps. If manual work is needed, give the engineer the request id and the action,
   not the person's name.
5. The engineer does the change, checks the result in the owning service, and writes the check in the tracker note
   (for erasure: which services confirmed, which have no consumer yet).
6. Support checks that others who received the data are told where the law says so (rectification, erasure, restriction:
   S1, Art. 19 [verify]); where a firm or a processor holds a copy, tell them.
7. Support sends the answer, in the person's language, with the information in section 6 if anything is refused.
8. Close the row with the date. Keep the answer text for [the retention period decided by the owner; counsel] [verify].

If the work cannot be done in time: before day [25] tell the owner; the owner decides on the extension. Support sends the
notice of extension within the first month with the reasons (S1, Art. 12(3)).

## 5. Tracker

Keep it in [the private place agreed by the owner]: a table or a sheet. One row per right per request. The id is
DSR-[year]-[number]; the row holds no name, address, e-mail or content. The example below uses made-up ids only.

| Request id    | Date received | Type          | Due date   | Status                 | Closed date |
| ------------- | ------------- | ------------- | ---------- | ---------------------- | ----------- |
| DSR-2027-0001 | 2027-01-12    | access        | 2027-02-12 | closed: self-service   | 2027-01-13  |
| DSR-2027-0002 | 2027-01-15    | erasure       | 2027-02-15 | waiting for identity   |             |
| DSR-2027-0003 | 2027-01-20    | objection     | 2027-02-20 | with owner and counsel |             |
| DSR-2027-0004 | 2027-01-20    | withdrawal    | 2027-02-20 | done by hand, checking |             |
| DSR-2027-0005 | 2027-01-21    | rectification | 2027-02-21 | closed: refused        | 2027-01-28  |

Allowed values:

| Column       | Values                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type         | access, rectification, erasure, restriction, objection, portability, withdrawal                                                                                                 |
| Status       | new, waiting for identity, in progress, with owner and counsel, extended (note the new date), passed to firm, done by hand, closed: self-service, closed: done, closed: refused |
| Extra column | Optional: note (action taken, services checked, extension sent on date); never personal data                                                                                    |

Review the tracker every [week]: any row whose due date is within [7] days goes to the owner. Count of requests per type
and months to answer go into the yearly review. During the filing season (runbook 9) check it daily.

## 6. When a request is refused

Refuse only on a ground the owner and counsel have agreed [verify]. Examples that need a ground: unfounded or excessive
requests (S1, Art. 12(5) [verify]); data that must be kept by law (privacy notice section 6; the company has no duty to keep
tax cases, legal review PN11, but anti-money-laundering files for firms and accounting records have periods, PN13, PN14);
legal claims; the rights of others (data of other people in an export); identity not established.

The answer to a refused request, within the one month (S1, Art. 12(4) [verify]) says:

1. what was asked and what is not done;
2. the reason, in plain words;
3. what is done instead, if anything (partial answer, self-service steps, deletion at a later date);
4. that the person can complain to the Commission for Personal Data Protection (КЗЛД, <https://www.cpdp.bg/>, S23) and go to court [verify];
5. a contact for questions: [privacy e-mail].

Template, English:

```text
Subject: Your request [DSR-year-number]

Hello,

On [date] you asked us to [the right in plain words]. We have not been able to [what is not done] because [reason].
What we can do: [what is done or offered].
If you disagree you can complain to the Commission for Personal Data Protection (www.cpdp.bg) or go to court.
Questions: [privacy e-mail].

[Role, company]
```

Template, Bulgarian:

```text
Относно: Вашето искане [DSR-година-номер]

Здравейте,

На [дата] поискахте [правото с прости думи]. Не можем да [какво не се прави], защото [причина].
Какво можем да направим: [какво се прави или се предлага].
Ако не сте съгласни, можете да подадете жалба до Комисията за защита на личните данни (www.cpdp.bg) или да се обърнете към съда.
Въпроси: [имейл за поверителност].

[Роля, фирма]
```

## 7. Not built, in one place

- No admin function to delete an account for a person who cannot sign in, and none for restriction of processing.
- The separate health-data consent is built but off in staging and prod (DPIA G1).
- No `user.deleted` consumer in practice, work, conversation, insights, compliance and accounting; backups are not purged; abandoned drafts are not purged (DPIA R9, G5, G7).
- No tracker tool: the table of section 5 is kept by hand; no reminder before the due date.
- No support mailbox or support-request link to the tracker is wired; the admin panel has support requests (`/api/admin/support/requests`) that can carry a request, but its fit for this use is **unverified**.

## 8. Open owner decisions

1. The privacy contact address and who answers it ([privacy e-mail], privacy notice).
2. Whether a data protection officer is appointed (S1, Art. 37; legal review PN18).
3. The target of [20] days, the weekly review and the retention of the tracker and answers.
4. Handling of restriction and of erasure without account access, until a function exists.
5. The ground and the fee policy for refusals (section 6).
