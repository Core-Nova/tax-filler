# Personal-data breach runbook (V19)

What to do when personal data may have been lost, changed, shown or reached by someone who should not have it. This is an
operating procedure and engineering reference, **not legal advice**. Every statement of law carries `[verify]` unless
[the legal review of December 2026](../legal/legal-review-2026-12.md) cites a primary source for it; then the source id
(S1, S23) is given. Counsel confirms the legal parts before the first real user.

Closes gap G10 (breach part) of the [DPIA draft](../legal/dpia-draft.md) once it has been exercised (section 11) and
answers finding DPA2 of the legal review. Related: [Runbook](runbook.md) (sections 5, 6.3, 6.4, 9.2.3 and 9.2.5) ·
[Backup and restore](backup-restore.md) · [Data-subject requests](data-subject-requests.md) ·
[Data processing addendum](../legal/data-processing-addendum.en.md) (section 8) ·
[Privacy notice](../legal/privacy-notice.en.md) (security section).

No real personal data goes into this file, into the breach record or into a message to a chat tool. Use ids, counts and
categories. Names, e-mail addresses and phone numbers in the templates are placeholders in square brackets.

## 1. Roles

| Role                    | Who                                                             | What they do                                                                                          |
| ----------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Finder                  | Anyone: engineer, support, a firm, a user                       | Reports at once, to the on-call engineer. Does not investigate alone and does not delete evidence.    |
| On-call engineer        | [name of the person on call; there is no rota yet, runbook 9.4] | Opens the record (section 8), contains the breach, keeps the time line, tells the owner.              |
| Owner                   | [name of the owner]                                             | Decides: is it a breach, is the authority told, are people told, are firms told. Signs the decisions. |
| Counsel                 | [name or firm of counsel]                                       | Advises on the legal questions (risk, content, wording) before anything is sent out.                  |
| Data protection contact | [name, if a DPO is appointed; otherwise the owner]              | Keeps the record and the contact with the authority. The appointment is an owner decision (DPIA).     |

Decision rule: the owner decides. If the owner cannot be reached within [1] hour of the first report, the on-call
engineer contains the breach and keeps trying; the clock in section 4 runs meanwhile. Nobody sends a message to the
authority, to users or to a firm without the owner's yes (counsel reads it first when counsel can be reached in time; do not
wait for counsel past the deadline).

Whom to tell inside the company, in this order: on-call engineer, owner, counsel, then the people who run the affected
parts (identity, filing, document, notification, billing). Use [the agreed private channel]; put no personal data in it.

## 2. The clock

| Moment                      | Meaning                                                                                                                                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0, "aware"                 | When the company has a reasonable degree of certainty that a breach happened. Write it down.                                                                                                                        |
| T0 + [48] hours, firms      | Notice to a firm when its data is concerned (section 7). The value is bracketed: owner decision, see section 12.                                                                                                    |
| T0 + 72 hours, authority    | Notification to the Commission for Personal Data Protection (КЗЛД), unless the breach is unlikely to result in a risk to people (S1, Art. 33(1)). A late notice carries the reasons for the delay (S1, Art. 33(1)). |
| Without undue delay, people | Telling the people affected when the risk is high (S1, Art. 34).                                                                                                                                                    |

When "aware" starts is a legal question: [verify] against the guidance of the European Data Protection Board on breach
notification (not fetched in the legal review). Until counsel says otherwise, count from the first report that a
reasonable engineer would call a probable breach, and write the time of the report next to it.

As a processor for the firms (DPA section 8) the company tells the firm without undue delay (S1, Art. 33(2)); the
draft addendum proposes [48] hours so that the firm keeps its own 72 hours (legal review, DPA2).

## 3. Detect and contain

### 3.1 How a breach shows up

- A report from a user, a firm, support or a researcher.
- Personal data in logs: runbook 6.3 and 6.4 (`node scripts/log-audit.mjs`, alert `TaxfillerPersonalDataInLogs` once the
  log stack is installed). Treat as an incident; the person who finds it reports the service and line, never the value.
- Unexpected access in the records that exist today (section 3.3).
- A scanner finding or a leaked secret: [Scanning](../security/scanning.md), `pnpm check:secrets`, `pnpm scan:secrets`.
- Lost or stolen device of an engineer or an accountant; a message sent to the wrong person; a misconfigured bucket or
  ingress; a wrong grant in a firm.

No alert or pager exists yet (runbook 6.1 and 9.4): detection today is by people and by the checks above.

### 3.2 Contain (first hour)

1. Write down T0 and open the breach record (section 8). Keep a time line from the first line.
2. Stop the cause, do not destroy evidence. Take copies of the relevant logs (`kubectl logs`, runbook 6.1) onto a
   private place before pods restart.
3. Pick the matching step:

   | Situation                                | Step                                                                                                                                                                           |
   | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | A user account is taken over or misused  | Admin panel, user list: `lock`, then `sign-out-everywhere` (`POST /api/admin/users/:id/:action`). The user can also end other sessions in the account screen.                  |
   | A service key, token or secret leaked    | Rotate it: runbook 5 (5.2 field-encryption keys, 5.2a per-taxpayer keys, 5.3 JWT signing keys, 5.4 Gitea and Argo CD, 5.5 service credentials, NATS users).                    |
   | A bad release exposes data               | Roll back first, investigate after: runbook 3.1 or 3.2; for a rule pack 3.3.                                                                                                   |
   | A feature leaks data                     | Switch it off with its feature flag in the admin panel (flags have a history, `GET /api/admin/flags/:key/history`).                                                            |
   | Data lost or damaged                     | Restore: runbook 4 and [Backup and restore](backup-restore.md). Do not restore over a running database.                                                                        |
   | Staff or support looked without cause    | End the grant: break-glass sessions end with `POST /api/admin/break-glass/:id/end`; change roles in the admin panel.                                                           |
   | Data in a log or an error tracker        | Stop sharing the logs, run the log audit on a copy, purge or let the pipeline mask (runbook 6.4, 6.7).                                                                         |
   | Mail or message sent to the wrong person | Note the template, the time and the count of recipients from the message log (it holds no address or body); ask the wrong recipients to delete it, in the notice of section 6. |

4. Tell the owner. Do not wait to finish the containment before telling.

### 3.3 What can be read to find out who saw what

Only what exists in the code is named here.

| Record                                                           | What it shows                                                                                                                                          | Where                                                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| "Who saw my data" in the account screen                          | For one user: who else opened or changed their data (accountant, support, platform staff, a service), codes and opaque ids, own actions are not listed | `GET /api/v1/account/data-access`, [AccountScreen](../../apps/client/src/features/account/components/AccountScreen.tsx) |
| "Who saw the data" in the firm (More, access log), partners only | Who reached the firm's records, optionally per client; entries hold codes and ids, never names                                                         | `GET /api/firm/v1/access-log` ([firmServices.ts](../../apps/bff/src/routes/firmServices.ts)), audit-service             |
| Audit events                                                     | Access decisions; the audit trail                                                                                                                      | [contracts/events/audit.md](../../contracts/events/audit.md), [audit-service](../../services/audit-service/README.md)   |
| Sessions of a user                                               | Where a user is signed in                                                                                                                              | `GET /api/admin/users/:id/sessions` (admin panel), `GET /api/v1/account/sessions` (the user)                            |
| Break-glass records                                              | Who opened which case under an approved emergency access, and when                                                                                     | `/api/admin/break-glass/*` ([adminBreakGlass.ts](../../apps/bff/src/routes/adminBreakGlass.ts))                         |
| Flag history                                                     | Who changed which flag when                                                                                                                            | Admin panel                                                                                                             |
| Message log                                                      | Template, language, status, times; no address, no body                                                                                                 | notification-service                                                                                                    |
| Service logs                                                     | Request id, user id, time; by rule no personal or tax data                                                                                             | Runbook 6.1                                                                                                             |

Not built, so do not promise it: an alert on unusual access, a dashboard on audit events, a pager, a rota, a status page
and a prepared message set (runbook 6.1 and 9.4). The "who saw my data" list for a user is shown only where the
`dataAccess` service is wired (it is optional in the BFF); check that it is on before pointing a user to it.

## 4. Assess the risk

Do this in the first day, with counsel if possible. Write the answers into the record.

1. Which data: categories (account, identity numbers, income and tax answers, health data, documents, bank details,
   messages). Special-category data (health) raises the risk (S1, Art. 9).
2. Whose data and how many people: users, third parties named in a return, firms' clients. Approximate numbers are enough.
3. What happened to it: shown (confidentiality), changed (integrity), lost (availability). Was it encrypted? Field encryption
   covers the identity number, IBAN and address (privacy notice); a copy of encrypted data without the key is a lower risk
   than a copy in clear. Say which keys, if any, were also exposed.
4. Who could get it: a known trusted party that deleted it (low), an outsider (high).
5. What follows for people: fraud, identity misuse, a wrong tax filing, embarrassment, financial loss.
6. Result, in the record:

| Result    | Meaning                                | Authority                               | People affected                             |
| --------- | -------------------------------------- | --------------------------------------- | ------------------------------------------- |
| No risk   | Unlikely to result in a risk to people | No notice; record it anyway (section 8) | No notice                                   |
| Risk      | A risk, not high                       | Notify within 72 hours (S1, Art. 33(1)) | No notice required; the owner may tell them |
| High risk | A high risk to rights and freedoms     | Notify within 72 hours (S1, Art. 33(1)) | Tell them without undue delay (S1, Art. 34) |

The scale (risk, high risk) and the example factors follow the guidance of the European Data Protection Board on breach
notification, which was not fetched for the legal review: [verify].

## 5. Notify the supervisory authority

The authority is the Commission for Personal Data Protection (КЗЛД), contact details on <https://www.cpdp.bg/> (S23).
The way to send the notice (an electronic form, the portal, e-mail), the form's name and the language to use are
[verify]: ask counsel to confirm and write the answer here: [the channel and form the authority accepts].

1. Owner decides: notify yes or no, with counsel's advice. Write the decision, the time and the reasons into the record.
2. Fill in the template (section 9.1). The notice contains at least (S1, Art. 33(3)):
   - the nature of the breach, with the categories and approximate number of people and of records;
   - the name and contact details of the data protection officer or another contact point;
   - the likely consequences;
   - the measures taken or proposed to address it and to reduce the harm.
3. If not everything is known within 72 hours, send what is known and say that more follows; the information can be given in
   phases without further undue delay (S1, Art. 33(4)).
4. If the notice is later than 72 hours, state the reasons for the delay (S1, Art. 33(1)).
5. Keep the sent text, the proof of sending and the answer in the record. Send no real personal data in the notice.
6. Where the company acts as a processor for a firm, the firm decides about its own notice to the authority; the company
   helps it (section 7). Who is the controller in a given case (the taxpayer's own case: the company; a firm's client
   records: the firm) follows the [data processing addendum](../legal/data-processing-addendum.en.md) and the roles in
   the privacy notice (legal review PN19, S20).

## 6. Tell the people affected

1. Needed when the risk is high (S1, Art. 34). The owner decides with counsel and writes the reasons. The exceptions
   (data unintelligible to others because of encryption, measures that make the high risk no longer likely, or
   disproportionate effort and a public notice instead) are in S1, Art. 34(3): counsel confirms any use of them [verify].
   The authority can also require the notice [verify].
2. Write in plain language, in the language of the account (bg or en): what happened, what data, what we did, what the person
   can do (change the password, watch the bank account, report a misuse), whom to ask. Do not blame. Do not include the data itself.
3. Send it directly, to the address on the account, through notification-service or the owner's e-mail. Real e-mail delivery
   in production is unverified (runbook 6.3, [E-mail in production](email-production.md)): check that it works before relying
   on it. Where no direct way exists, an in-app notice and a public notice are the fallback; counsel confirms [verify].
4. Do not send the notice before the affected group is known; a notice to the wrong group is a new breach.
5. Keep the sent text, the number of recipients and the time in the record (not the recipient list).
6. Tell support what to answer (a short text, no personal data) and where requests from the people arrive:
   [Data-subject requests](data-subject-requests.md).

## 7. Notice to accountant firms

The addendum, section 8.1 and 8.2, says: the company notifies the firm of a breach concerning its data without undue delay
and within [48] hours of becoming aware of it. **The value is a proposal in brackets; it stays bracketed until the owner
decides** (legal review DPA2; section 12).

1. The notice goes to the e-mail address of the firm's partner [and the data-protection contact in the service settings]
   (addendum 8.2). The firm's address comes from the firm record in the app, not from this file.
2. Content, as far as known (addendum 8.2): the nature of the breach, categories and approximate number of people and records,
   likely consequences, measures taken or proposed. Information can follow in stages.
3. Use the template in section 9.4. Send it from [the owner's mailbox or the agreed sender], not from a personal chat.
4. Keep the firm's access log and the audit trail for the period ready: the firm can see its own members in "who saw the data".
   If the cause is a member of the firm, say so to the partner only.
5. Offer help with the firm's own notice to the authority and to its clients (addendum section 8).
6. Record the time sent, to which firms, the count, and the answer.

## 8. The breach record

Every breach goes in the record, whether it is notified or not (S1, Art. 33(5)). Also record events that turned out not to be
breaches, with the reasoning, so that the decision can be checked later. Keep the record in [the private place agreed by
the owner]; it holds no personal data.

| Field                        | Content                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| Record id                    | BR-[year]-[number]                                                                  |
| T0 (aware), reported by role | Date, time with zone; role of the finder                                            |
| Facts                        | What happened, which systems, which period                                          |
| Data and people              | Categories, approximate numbers of people and records, special categories yes or no |
| Effects                      | Confidentiality, integrity, availability                                            |
| Risk result                  | None, risk, high risk, with the reasons                                             |
| Containment                  | Steps with times (section 3.2)                                                      |
| Decision: authority          | Notify yes or no, who decided, when, why; time sent; the authority's reference      |
| Decision: people             | Notify yes or no, who decided, when, why; time sent; count                          |
| Decision: firms              | Which firms, time sent                                                              |
| Remedial measures            | What changed so that it does not happen again; owners and dates                     |
| Closed on                    | Date; reviewed by                                                                   |

After a breach, hold a short review within [14] days (what was slow, what was missing) and put the corrections into the to-do
list. Retention of the record: [period; owner decision, counsel confirms] [verify].

## 9. Templates

Placeholders are in square brackets. Fill them in; never paste real personal data into the template files you keep.

### 9.1 Notification to the supervisory authority

```text
To: Commission for Personal Data Protection (КЗЛД), via [channel and form confirmed by counsel]
From: [company name, UIC/EIK, address], controller
Contact point: [name or role, e-mail, phone]
Our reference: BR-[year]-[number]
Sent: [date and time]

1. Nature of the breach
   [What happened, in plain words]. Became aware: [date and time]. Period: [from] to [to].
   Type: [confidentiality / integrity / availability].
2. Data and people concerned
   Categories of people: [users / third parties named in returns / clients of firms]. Approximate number: [n].
   Categories of data: [list]. Approximate number of records: [n]. Special categories: [yes / no, which].
3. Likely consequences
   [Risks to the people]
4. Measures taken and proposed
   Taken: [list with times]. Proposed: [list with dates].
5. Information to the people concerned
   [Told on (date) / will be told on (date) / not told, because (reason)].
6. Cross-border aspects
   [None / countries, other authorities informed]
7. Reasons for delay, if this notice is later than 72 hours
   [Reasons]
8. Further information
   This is an [initial / follow-up] notice. More information will follow by [date].
```

### 9.2 Notice to the people affected, Bulgarian

```text
Относно: Нарушение на сигурността на личните ви данни

Здравейте,

На [дата] открихме, че [какво се е случило, с прости думи]. Засегнати са следните ваши данни: [категории данни].
Данните ви не са [публикувани / използвани за друго: допълнете само ако е вярно].

Какво направихме: [мерки].
Какво можете да направите вие: [например смяна на парола, внимание към съобщения от името на банка или НАП].
Възможни последици: [кратко].

Въпроси: [имейл или телефон на звено за контакт]. Можете да подадете и жалба до Комисията за защита на личните данни
(www.cpdp.bg).

[Подпис: роля, фирма]
```

### 9.3 Notice to the people affected, English

```text
Subject: A security incident affecting your personal data

Hello,

On [date] we found that [what happened, in plain words]. This concerns the following data of yours: [categories].
[Add only what is true: your password / payment data / documents were not affected.]

What we did: [measures].
What you can do: [for example change your password, watch messages that claim to come from your bank or the tax authority].
Possible consequences: [short].

Questions: [e-mail or phone of the contact point]. You can also complain to the Commission for Personal Data Protection
(www.cpdp.bg).

[Signature: role, company]
```

### 9.4 Notice to a firm (addendum section 8)

```text
To: [partner e-mail of the firm] [and data-protection contact]
Subject: Personal data breach concerning your firm's data, ref. BR-[year]-[number]

We became aware on [date and time] of a personal data breach that concerns data your firm holds in the service.
This notice follows section 8 of the data processing addendum.

Nature: [what happened]
Categories and approximate number of people and records: [categories, n]
Likely consequences: [text]
Measures taken or proposed: [list]
What we ask of you: [for example check your members' access, tell us if you see unusual activity]
What we will send next, and when: [date and time of the next information]

We can help with your own notice to the supervisory authority and to your clients.
Contact: [name or role, e-mail, phone]
```

## 10. Not built or not decided

- No alert, pager, rota or status page (runbook 6.1, 9.4); detection is by people and by manual checks.
- No automatic breach record: the record of section 8 is kept by hand.
- No tool that lists the people of one breach; use counts and the audit trail, and build the group by a query run by an engineer who writes down the query.
- The channel and form of the notice to the authority are not confirmed (section 5).
- Real e-mail delivery to users is unverified (runbook 6.3).

## 11. Drill checklist

Run once before the first real user and then once a year, or after a change to this procedure. Use a made-up case in a
non-production environment; never real data.

- [ ] A made-up report arrives by the support channel; the on-call engineer opens a record with T0 within 15 minutes.
- [ ] The owner and counsel are reached; the decision and its time are in the record.
- [ ] One containment step from section 3.2 is practised in dev (lock a test user, end sessions, switch a flag, rotate a test key).
- [ ] The access records of section 3.3 are read for the test user (account list, firm access log) and the answer is in the record.
- [ ] Risk assessment written (section 4) with a result.
- [ ] Authority notice drafted from template 9.1 with placeholders only; the channel is confirmed.
- [ ] Notice to people drafted from 9.2 and 9.3; a test message reaches a test mailbox (Mailpit in dev).
- [ ] Notice to a firm drafted from 9.4 and sent to a test address inside the [48]-hour value that is being tested.
- [ ] Time taken from T0 to each step is written down; anything over the planned time becomes a to-do.
- [ ] The record is closed with remedial measures and the date of review.

Result of the last drill: [date, who took part, findings]. None yet: the procedure is drafted, not yet exercised.

## 12. Open owner decisions

1. The firm notice period in the addendum: [48] hours stays bracketed until decided (DPA2).
2. Who is on call and who is the owner's deputy when the owner cannot be reached (section 1); a rota is not built.
3. Whether a data protection officer is appointed (S1, Art. 37; legal review PN18); until then the owner is the contact point.
4. The way to send the notice to the authority and its form (counsel; section 5).
5. Where the record is kept and for how long (section 8).
6. The sender and channel for notices to people and firms (sections 6 and 7).
