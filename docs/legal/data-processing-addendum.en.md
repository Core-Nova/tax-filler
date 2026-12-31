# Data processing addendum (Article 28 GDPR)

> **ЧЕРНОВА — вътрешен правен преглед на 2026-12-20 като подготовка за V12; преди реални потребители е нужен преглед от правоспособен български юрист / DRAFT — internal legal review of 2026-12-20 as preparation for V12; review by a qualified Bulgarian lawyer is still required before real users**

Bulgarian version: [data-processing-addendum.bg.md](data-processing-addendum.bg.md). Related: [terms for accountants and firms](accountant-terms.en.md), [privacy notice](privacy-notice.en.md), [data protection impact assessment (draft)](dpia-draft.md).

Version: [version number]. In force from: [date].

Drafting notes: this is an engineering draft (V04), not legal advice. The internal review of 2026-12-20 ([legal-review-2026-12.md](legal-review-2026-12.md)) checked it against Art. 28 to 36 and Chapter V GDPR, the EDPB guidelines 07/2020 on controller and processor, and the Anti-Money Laundering Measures Act (ЗМИП). The facts about security measures come from the service contracts and the data protection impact assessment draft in this repository, as they are on 2026-12-18; where a measure is a design and not yet built, or a flag is off by default, the text says so. No certification, audit report or hosting provider is claimed, because none is in the repository. Items still marked [verify] are facts the owner must supply at signing; numbers in square brackets are business choices with a proposed value. Square-bracket placeholders are company details, vendors and periods that must not be invented. No personal data appears here.

## 1. Parties and scope

1.1 This addendum is part of the agreement between the accounting firm [firm name, UIC/EIK, address: filled in at registration] ("the controller") and [company name, legal form, UIC/EIK, registered address, e-mail] ("the processor", "we"), made up of the [terms for accountants and firms](accountant-terms.en.md) ("the terms").

1.2 It applies to personal data that we process on the controller's behalf when the controller uses the firm workspace and the client portal. It does not apply where we decide purposes and means ourselves, for example the personal account of a taxpayer who uses the service for their own return, which is governed by the [privacy notice](privacy-notice.en.md). We are also the controller, not the processor, of (a) the account and own cases of a taxpayer who uses the service for their own return and gives the controller access to it (the controller is a separate controller of what it receives through that grant), (b) the account data of the controller's members, and (c) the billing data of the controller's own plan.

1.3 If this addendum and the terms conflict about personal data, this addendum prevails.

## 2. Subject matter, duration, nature and purpose

2.1 Subject matter: providing the firm workspace, the client portal and the related tools for preparing tax returns and managing the firm's practice, under the terms.

2.2 Duration: the term of the agreement, and after it the period needed to return or delete the data under section 10.

2.3 Nature of the processing: collection, storage, structuring, reading of uploaded documents by a scanner we run ourselves (no cloud OCR, no language model), calculation, display, sending of messages and notifications, backup, export, and deletion.

2.4 Purpose: only to provide the service to the controller and to follow its documented instructions (section 4). We do not process the data for our own purposes, advertising or sale.

## 3. Categories of data and data subjects

3.1 Data subjects: (a) the controller's clients who are taxpayers; (b) other persons named in clients' documents (for example a spouse, children, a tenant, an employer's staff); (c) clients' contacts and portal users (directors, owners, accounting contacts, payroll and billing contacts); (d) the controller's members and staff; (e) beneficial owners and other persons in anti-money-laundering files; (f) employees and civil contractors of the clients; (g) prospective clients and persons related to clients; (h) counterparties in accounting records and bank statements.

3.2 Categories of data: identification and contact data (name, e-mail, phone, address); personal identification numbers (ЕГН/ЛНЧ); tax data (income, reliefs, answers in the interview, computations, returns); bank data (IBAN, statements); documents and their extracted values; messages and conversations between the firm and clients; anti-money-laundering risk answers and ownership data; engagement, fee, invoice and payment data; account, role and access-log data of members; device push tokens; employment and civil contracts, pay, deductions, absences, payslips and social security declarations; accounting records and bank movements; powers of attorney, a typed name as signature and a hash of the IP address; working time, workload and absences of the firm's members.

3.3 Special categories: tax documents may reveal health data (for example a disability decision), and family or other special-category data. The controller must not ask for more than it needs and needs its own basis under Art. 9(2) GDPR for special-category data (for example the client's explicit consent for a disability decision). Payroll data show absence through illness and reduced working capacity. The basis is normally the employer's duties under employment and social security law (Art. 9(2)(b) GDPR); no diagnosis is entered. Anti-money-laundering files are not meant to hold data on criminal convictions or offences; where the controller must record such data, it does so only as Art. 10 GDPR and the Anti-Money Laundering Measures Act allow.

## 4. Processor's obligations

We:

a) process the data only on the controller's documented instructions, which are the terms, this addendum, and the use of the service's functions by authorised members; we tell the controller at once if we think an instruction breaches data protection law;

b) ensure that persons authorised to process the data are bound by confidentiality;

c) take the security measures in section 6;

d) comply with the conditions for sub-processors in section 5;

e) assist the controller as in sections 7 and 8;

f) delete or return the data at the end as in section 10;

g) give the controller the information needed to show compliance and allow audits as in section 11;

h) keep a record of processing carried out on behalf of the controller (Art. 30(2)) and work with the supervisory authority on request (Art. 31).

The controller guarantees that it has a lawful basis for the processing, informed its data subjects, and is entitled to give us the data and the instructions (terms, section 5).

## 5. Sub-processors

5.1 The controller gives a general written authorisation (Art. 28(2) GDPR) for the sub-processors in the list below, with the right to object to changes under 5.3. Our own database, object storage, message bus, cache, page statistics and error tracking are software we run in our own hosting environment and are not separate vendors.

| Sub-processor                                             | What for                                                | Data                                              | Location and safeguard                                  |
| --------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------- |
| [Hosting / cloud provider, placeholder; none chosen]      | Servers, storage, backups                               | All data                                          | [EU region; processing agreement: to be filled in]      |
| [E-mail delivery provider, placeholder; SMTP]             | Invitations, reminders, incoming and outgoing firm mail | Recipient address and the message                 | [EU region; agreement: to be filled in]                 |
| Expo push notification service                            | Push messages to the mobile app                         | Device push token and a short message with a link | United States; EU-US Data Privacy Framework (section 9) |
| [Payment provider, placeholder; only a test provider yet] | Checkout and payment of invoices                        | Payment reference and amount                      | [location; agreement: to be filled in]                  |
| [SMS and Viber provider, placeholder; not chosen]         | Codes and reminders, if introduced                      | Phone number and short text                       | [location; agreement: to be filled in]                  |

5.2 We bind each sub-processor by a contract with the same data protection duties as this addendum, and remain liable to the controller for its performance (Art. 28(4)).

5.3 We tell the controller of an intended addition or replacement at least [30] days ahead by e-mail to the firm's partner and in the service. The controller may object on reasonable data protection grounds within [14] days. If the parties cannot agree, we do not use the new sub-processor for the controller's data, or the controller may end the affected part of the agreement and receive a refund of prepaid fees for it. An urgent replacement needed for security may be made at once with notice after.

## 6. Security measures (Art. 32)

6.1 The measures below describe the service as built. They are not a certification. We hold no ISO 27001, SOC 2 or similar certificate and make no such claim.

- **Access control.** Every service checks for itself who the caller is and what they may do; roles for firm members (partner, accountant, assistant, reception) and rights for portal contacts follow a permission catalogue; clients can be restricted to named members; each firm's records are separated by the firm in the database with row-level security forced on the firm.
- **Authentication.** Firm roles need a second factor; the service refuses a firm session without one. Passwords are stored only as hashes (Argon2id); second-factor secrets are encrypted; repeated wrong passwords lock the account for a time.
- **Encryption.** Encryption in transit. Sensitive fields (ЕГН, IBAN, address) of a taxpayer's case are sealed per field with AES-GCM before storage; firm conversation bodies, subjects and addresses and anti-money-laundering answers and owners are sealed with AES-256-GCM; uploaded originals are stored encrypted in the object store. A key per taxpayer that is destroyed on erasure exists behind a feature flag that is off by default. Not all personal data are field-sealed (for example e-mail, names, income figures and some client records), and they rely on disk and database protection. Keys are held as environment settings today; a key management system is the design and is not built. [verify: state accurately at the time of signing, and the target hosting encryption]
- **Audit.** Access by members, staff and delegates to client data is recorded in an access log; the partner can read the firm's log, and a taxpayer sees access to their own data. The log holds field names and identifiers, not the data themselves.
- **Logging and data minimisation.** No personal or tax data in logs, analytics or notification texts.
- **Uploads.** Every upload is scanned for malware before any parser; documents are read in a sandboxed process without network access.
- **Separation and resilience.** Each service is built and deployed on its own and does not read another service's database. Backups: [production schedule, retention, encryption: placeholders; the repository defines no production backup schedule and unencrypted backups are possible unless a key is set. verify]
- **Hosting.** [Provider, EU region, physical and infrastructure security: placeholders.] Intended EU only.
- **Testing.** Automated tests, static analysis, dependency and image scanning and secret scanning run in development [verify: penetration test: none yet, placeholder].

6.2 We may change the measures if the level of protection is not lowered. We describe material changes on request.

## 7. Data subject requests

7.1 If a data subject asks us directly about data we process for the controller, we pass the request to the controller without delay and do not answer it ourselves, unless the law requires.

7.2 We help the controller, with technical and organisational measures, to answer requests under Arts. 15 to 22: the service lets the controller export the data of a client and correct or delete records, and delete all data of a client the controller no longer works for (a client group), under the conditions of 10.2; where the function does not exist, we help on request within [period: proposed 10 working days], free of charge unless requests are manifestly unfounded or excessive. Tax and accounting records the controller must keep by law are not deleted on request: while the controller is our customer, the service refuses to delete a client for as long as the periods set in it for books, payroll, invoices, signed contracts, files and anti-money-laundering files run [verify the periods].

## 8. Personal data breaches and other assistance

8.1 We notify the controller of a personal data breach concerning its data without undue delay and, in any case, within [48] hours of becoming aware of it (Art. 33(2) GDPR), so that the controller can meet its own 72-hour duty to the supervisory authority.

8.2 The notice goes to the e-mail address of the firm's partner [and the contact for data protection in the service settings] and states, as far as known: the nature of the breach, categories and approximate number of data subjects and records, likely consequences, and the measures taken or proposed. Information can follow in stages.

8.3 We help the controller with notifying the supervisory authority (the Commission for Personal Data Protection) and the data subjects, with data protection impact assessments and prior consultation (Arts. 33 to 36), taking into account the information we have.

8.4 Any notice to the supervisory authority or to data subjects is the controller's; we make none about the controller's data except as the law requires.

## 9. International transfers

9.1 We host the controller's data in the EU/EEA [placeholder: region] and plan no transfer to a country outside it.

9.2 The one named recipient outside the EU is Expo, which receives device push tokens and short notification text for the mobile app. The text is a short generic line with a link and no tax data; Expo passes it to Apple or Google for delivery. The transfer relies on the adequacy decision for the EU-US Data Privacy Framework (Commission Implementing Decision (EU) 2023/1795) [verify: Expo's entry on the Data Privacy Framework List is active at signing]. Remote support access from a third country, if any, counts as a transfer.

9.3 We transfer data outside the EU/EEA only on the controller's documented instructions or authorisation here, and with a mechanism under Chapter V GDPR. We tell the controller before a new transfer starts, as for a new sub-processor.

## 10. Deletion and return at the end

10.1 At the end of the agreement, or for a client that leaves, the controller chooses to receive its data in a machine-readable format (a JSON export and the original documents) or to have them deleted without receiving them. The service's export, offboarding and hand-over functions are the normal way. The controller receives the data first: when it asks for the deletion, it states that it has its export or that it wants none.

10.2 A partner of the controller asks for the deletion in the service, in person, and another partner confirms it. A person may confirm their own request only if the controller had no other partner from [30] days before the request until the confirmation, and at the earliest on the following day. The other partners are notified. After the confirmation a waiting time of [30] days runs for the whole firm and [7] days for one client [the waiting times are proposals of the owner]; until it ends any partner can cancel the deletion. Then we delete the data from the live systems. The deletion does not start, and the controller is shown why, while a legal hold, a payment under way or a refund owed stands against it. We do not wait for the controller's own statutory periods when the agreement ends [verify: Art. 28(3)(g) GDPR]. Deleted data stay in backups until the backup expires, at most [period; verify]; single records are not removed from a backup, and after a restore the deletion is carried out again. A copy is kept only where Union or Member State law requires it, for that period, and protected.

10.2a Anti-money-laundering files of the controller and the documents attached to them are not deleted with the rest at the end of the agreement. They stay sealed, without access for anyone in the service, until the period of each file ends (five years from the end of the relationship with the client, and for a client still served at that time from the deletion), and are then deleted automatically. [verify: ЗМИП чл. 67; whether we may keep them for the controller on this clause, or must hand them over and delete them with the rest]

10.3 On request we confirm the deletion in writing. The confirmation is made from the record of the deletion, which says for each part of the service when it deleted the data, how many records, and what it still keeps, why and until when. The record holds no personal data of the controller's clients. We also keep the log of who accessed the records (identifiers only) for its own period, and which contract documents were accepted for the controller.

10.4 The controller's accounting, anti-money-laundering and tax records stay with the controller; the minimum retention is the controller's responsibility.

## 11. Audits and information

11.1 We give the controller the information needed to show compliance with Art. 28 and allow and contribute to audits, including inspections, by the controller or an auditor it names (Art. 28(3)(h)).

11.2 Audits are by written notice at least [30] days ahead, during business hours, not more than [once a year] unless a breach or an authority requires otherwise, under confidentiality, without access to other customers' data and without harming the service. Each party bears its own costs, unless the audit shows a material breach by us, in which case we bear the cost of the audit. We may first offer documents (this addendum, the security description, test or audit reports if any) that answer the question.

11.3 If we think an instruction of the controller infringes the GDPR, we tell it at once (section 4(a)).

## 12. Liability, law and changes

12.1 Liability between the parties under this addendum follows the terms, section 11. It does not limit the rights of data subjects, to whom each party is liable under Art. 82 GDPR.

12.2 Bulgarian law applies; disputes as in the terms, section 13.

12.3 A change that the law or a supervisory authority requires applies after notice under the terms, section 1.3; a change of sub-processor follows section 5.3; any other change needs the controller's agreement. The parties may replace this addendum by the standard contractual clauses for controllers and processors (Commission Implementing Decision (EU) 2021/915, Art. 28(7) GDPR).

## 13. Annex: summary of the processing

| Item                    | Entry                                                                       |
| ----------------------- | --------------------------------------------------------------------------- |
| Controller              | The firm [details from registration]                                        |
| Processor               | [company details]                                                           |
| Data protection contact | Controller: [contact]. Processor: [contact; data protection officer if any] |
| Data subjects           | Section 3.1                                                                 |
| Data                    | Section 3.2 and 3.3                                                         |
| Processing              | Section 2.3                                                                 |
| Duration                | Section 2.2                                                                 |
| Sub-processors          | Section 5.1                                                                 |
| Transfers               | Section 9                                                                   |
| Security                | Section 6                                                                   |
