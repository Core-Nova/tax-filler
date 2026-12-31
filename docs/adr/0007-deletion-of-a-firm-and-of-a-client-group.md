# ADR 0007: Deletion of a whole firm and of a client group, with a confirmation per service

- **Status:** Accepted for the build; the values marked **[owner]** and the legal readings marked `[verify]` are proposals
- **Date:** 2026-12-31
- **Deciders:** proposed by the build of V48 (legal review finding L2-01); the owner and counsel may change it
- **Design doc:** item V48 ("UI · To-do")

## Context

The data processing addendum ([bg](../legal/data-processing-addendum.bg.md), [en](../legal/data-processing-addendum.en.md))
promises that a client's data can be deleted (7.2), that at the end of the contract the firm gets its data or has it
deleted, and that we then delete it and confirm that in writing (10.1 to 10.3). Until now no code deleted a firm or a
client group. Only two narrower deletions existed: a person's account (`user.deleted`, confirmed per service) and the
files or the books of one entity.

The law pulls in two directions. Art. 28(3)(g) GDPR wants the processor to delete or return everything at the end of the
contract, unless the law obliges **the processor** to keep it. The accounting, tax and payroll periods (чл. 12 ЗСч, чл. 38
ДОПК) bind the enterprise and its accountant, not us `[verify]`. While the firm is a customer, however, the same data is
what the firm must keep, and we must not help it to break its own duty by accident.

A wrong deletion cannot be undone. So everything here is slow, asks twice, and stops when anything is unclear.

## Decision

### Who may ask, and how

1. Behind the flag `firm.data_erasure`, **off by default**. Off, the routes are 404 and no request moves on.
2. Only an **active partner in person** (never a token with `act`), with a sign-in or password confirmation of the last
   minutes in the same session. The membership is read from the database, not from the token.
3. The partner says what became of the data: `received` (the firm has its export) or `declined` (it wants none; 10.1 gives
   that choice). The exports exist: `firm.firm_export` for the files of a firm, `firm.data_protection` for a client group.
   The code cannot know whether somebody really opened the export, so this is a declaration, kept with the request.
4. **A second confirmation**: by another active partner. A person confirms their own request only if the firm had **no other
   partner from one firm waiting time (30 days) before the request until the confirmation**, at the earliest a day after asking
   and with a new sign-in. Whoever was deactivated, left or lost the partner role within that time counts as another partner,
   so nobody gets round a colleague by removing them first. The same time holds for a client group; it is the configured
   firm waiting time, not a number of its own. `membership.partner_until` (identity V32) says when somebody stopped being a
   partner; a trigger sets it on every path. What nobody can know from before that migration counts as "had another partner".
   An unconfirmed request expires after 7 days.
5. **Waiting time** after the confirmation, in which any partner can cancel without a new sign-in: **30 days** for a firm,
   **7 days** for a client group **[owner]**.
6. **The other partners are told** of a request, its confirmation and its cancellation, in the app and by e-mail, and so is
   whoever was a partner within the time of point 4. The text is neutral: not who, not what, no client, no ids. Nobody can switch
   it off: the keys are `locked`, and `always`, so the flag `firm.notifications` does not swallow them either.

**A firm whose other partner really left** has two ways: make another member a partner, who then confirms, or ask (again) once
30 days have passed since the partner left. In a dispute this is no court: somebody who controls the firm can still
make an ally a partner. What protects the one who was removed is the notice, the waiting time, and that support sees every
request (`GET /v1/admin/firm-erasures`); support has no button to stop one yet.

identity-service holds the request (`firm_erasure_request`), because it owns the firm, its partners and the proof of a
person, for client groups too. It does not know the client groups; practice-service answers `client_unknown` for one that
does not exist.

### What stops it

Before anything is deleted identity asks **every** service that holds data of a firm whether something stands against it,
at the confirmation and then every day while the request waits. The deletion starts only when the waiting time is over
**and** every service answered the latest round with no reason. A service that is silent, or has no code for this, is
`missing` and holds everything back.

| Reason                  | Said by                                | Client group (firm stays)                                                                                       | Whole firm                                          |
| ----------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `legal_hold`            | compliance-, document-service          | a held AML file, an entity on legal hold                                                                        | the same: only a partner can lift a hold            |
| `refund_owed`           | practice-, billing-service             | a consumer's withdrawal not settled, a refund under way                                                         | the same                                            |
| `payment_in_progress`   | billing-service                        | a charge or collection with no outcome yet                                                                      | the same                                            |
| `client_unknown`        | practice-service                       | no such client group in the firm                                                                                | not asked                                           |
| `client_active`         | practice-, accounting-service          | the firm still works for it (not `former`)                                                                      | not asked                                           |
| `retention_running`     | accounting-, billing-, document-, practice-service | books 10 years and payroll 50 (as the erasure of one entity), invoices 10, files by kind, signed contracts 5 `[verify]` | **does not stop it**: the duty is the firm's, which got its data first |
| `aml_retention_running` | compliance-, document-service          | any anti-money-laundering file or its evidence is left                                                          | does not stop it, but those files stay (below)      |

Each service asks itself once more, under a lock, when the deletion is announced. If something stands against it by then,
that service deletes nothing, answers with the reason and is shown as `blocked`; identity goes on announcing daily.

### Anti-money-laundering files `[verify]`

The firm is the obliged person under ЗМИП and must keep the files 5 years after the relationship ended (чл. 67). When the
firm leaves us, three ways are possible:

| Option                                                                                   | For                                                                         | Against                                                                                                       |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| A. Hand over and delete with the rest                                                    | cleanest reading of Art. 28(3)(g): the duty is the firm's, not ours         | if the hand-over failed, evidence the law wants is gone for ever, and nobody notices for years                |
| B. **Keep only these files and their evidence, sealed, until each period ends (chosen)** | nothing of value to an authority is lost; everything else goes at once      | we keep a little personal data without an instruction; the addendum must say so before the first firm signs   |
| C. Let one running AML period stop the whole deletion                                    | simplest                                                                    | every firm has such files, so no firm could leave for five years: the promise of the addendum would be empty  |

B is the cautious choice. The files get an end date (the day of the deletion plus the period) where they had none. Nobody
can open them (there is no member any more), and they are reviewed by nobody. compliance-service's retention sweep deletes
each when its day comes, tells document-service, and both then report again that they keep less. **Counsel must confirm B or
choose A; the addendum's 10.2 to 10.4 need a sentence for B.** Files on hold stop the deletion, since no partner would be left
to lift the hold.

### The messages

All on the stream `MEMBERS`, through the outbox, with ids, codes and counts only:

| Event                                  | From          | Meaning                                                                        |
| -------------------------------------- | ------------- | ------------------------------------------------------------------------------ |
| `identity.firm.erasure_requested.v1`   | identity      | may it be deleted? (`round`)                                                   |
| `identity.firm.erasure_answered.v1`    | every service | the reasons against it, or none                                                |
| `identity.firm.deleted.v1`             | identity      | delete everything of the firm; names the workspace's managed taxpayers         |
| `identity.firm.client_deleted.v1`      | identity      | delete everything of the client group                                          |
| `identity.firm.erasure_completed.v1`   | every service | done: rows per table, and what stays, why and until when                       |

At the start identity ends the memberships and the clients' grants to the firm in the same transaction (with their usual
events), so nobody works in the firm while it goes.

### How a service deletes

One library, `libs/records` `erasure` (document-service has the same in Python), because the rule really is the same
everywhere:

- **The mark.** `scope_erasure` records the deletion under an exclusive lock of the firm. From then on a database trigger on
  every table of a firm refuses to insert or change a row of that scope (SQLSTATE `TFERA`). Every write takes a shared lock,
  so the mark waits for transactions that are under way and their rows go too. This is what keeps a **late event**, a request in
  flight, a sweep or a rebuild from bringing anything back, without any handler having to think of it: the consumer
  drops such an event, an HTTP request gets 404.
- **The plan.** A list with one rule per table: deleted (with the condition for a firm and for a client group), goes with
  its parent, or stays and why. A test reads the real schema and **fails when a table has no rule or a firm's table no
  trigger**.
- **Batches** of 500 rows, each a transaction with its count, so a pass that is cut off goes on where it stopped. The access
  projections go last, so nothing becomes visible half way.
- **The end**: one transaction checks that nothing is left and writes the confirmation. Repeating any step is harmless.
- **Stored objects** go before their row. document-service waits until every upload link given out has run out (10 minutes)
  and no export is being built, so nothing is stored behind its back.

### Seeing and repeating

`GET /v1/firms/current/erasure-requests` (partners) and `GET /v1/admin/firm-erasures`, `/{id}` (staff, also after the firm is
gone) show each expected service as `missing`, `clear`, `blocked` (with reasons) or `confirmed` (with counts). identity
announces a started deletion again every day until everyone confirmed; after 3 days it logs an error with the names of the
missing services. The services retry a failed run themselves (1 minute, doubling, at most an hour).

The expected services are configured in one place (`FIRM_ERASURE_EXPECTED_SERVICES`): all that hold data of a firm. One that is
added later belongs on the list before it has code for it, so that it holds everything back. submission-service is not on it: it
holds no firm id and deletes its copies when a return is deleted (`case.deleted`).

### Tax returns

A return belongs to its taxpayer, so three kinds are told apart:

- **Of a managed taxpayer the firm's workspace holds** (nobody claimed the record): deleted with the firm, each with its own
  `case.deleted`, so document-service and submission-service follow; then the taxpayer's data key is destroyed.
- **Claimed from the workspace**: now a person's own. Only the workspace is taken out of it. filing-service cannot see a claim,
  so identity names the taxpayers still held in `identity.firm.deleted.v1` (`taxpayerIds`), and cancels open claims in the same
  transaction. A return whose taxpayer is not named stays: when in doubt, nothing is deleted.
- **A person's own, filled in for a firm** (portal questionnaire): stays hers; the firm and its client group are taken out of it.

### What remains

| Where                | What                                                                                                      | Personal data                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| identity-service     | the request, the record per service with counts, the empty firm row, the accepted contract documents       | account ids, which lead to nobody once the account is deleted   |
| every service        | `scope_erasure`: ids, times, counts                                                                        | no                                                              |
| audit-service        | the access log for its legal period (the current year and five before), append-only and chained             | opaque ids                                                      |
| compliance-, document-service | AML files and evidence of a firm until their period ends (option B)                              | yes, sealed                                                     |
| conversation-, practice-service | a hash of the firm's mail address name and page address, so that no other firm ever gets them    | no                                                              |

What a person bought from the platform, their account and their own grants are theirs, not the firm's, and stay with them.
The platform keeps no invoices to firms in code yet; when it does, they are ours to keep (`platform_invoices`).

### Backups

Deleted data stays in backups until they expire; nothing is taken out of an existing backup. The confirmation to a firm must
say so and name the period, which has to be fixed first **[owner]** (addendum 10.2, `[verify]`). A **restore** brings back what
was deleted after that backup, marks included: every deletion completed since then has to be announced again. The list of
them must therefore be kept outside the databases. There is no tool for that yet; [backup-restore.md](../operations/backup-restore.md)
says what to do by hand.

## Consequences

- A firm with several partners, or that had several within the last 30 days, needs two of them; a deletion takes at least 30 days, a client group's at least 7.
- A client group can be deleted while the firm is a customer only long after it left, usually years. Art. 17 requests before
  that are answered as the addendum says (7.2, last sentence).
- Every write of a firm service costs one more lock and one index lookup.
- A new table of a firm needs a rule and `guard_erased_scope` in its migration, or the service's `check` fails.
- `on delete cascade` in a firm table is relied on by the plans; a test checks that it is there.
- Not covered: events still on the bus (ids; the search feed carries names) run out by themselves after 30 days, logs after
  their own period; data at a payment, mail or message provider; history lines of records a member had deleted before
  (ids and field names) when only a client group goes.

## Alternatives considered

| Alternative                                                    | Why not                                                                                                                                        |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| One event, every service deletes at once (as `user.deleted`)   | A service that must refuse would do so after the others have deleted: half a firm is the worst outcome                                         |
| identity-service calls each service over HTTP to ask           | Eleven new hops with their tokens and network policies; a service that is down would have to be polled                                         |
| practice-service owns the deletion of a client group           | Two owners of the same process, and practice cannot prove who the person is                                                                    |
| Each event handler checks whether the firm is deleted          | More than a hundred handlers, sweeps and routes; one forgotten check brings data back, and a check without the lock still races                |
| Pseudonymise instead of deleting                               | The records are full of names, numbers and free text of third parties; the addendum promises deletion                                          |
| Keep a deleted firm's data for its statutory periods           | The duty is the controller's; a processor that keeps everything for ten years does not delete                                                  |
