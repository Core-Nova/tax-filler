---
name: svc-accounting-service
description: Contract and rules for accounting-service, the bookkeeping data a firm keeps for its client companies (TX09) — accounting profiles with their history by date (VAT registration, period kind, partial credit, branches, representative, payroll and company facts), VAT ledgers, months with check, approval, close, filing and reopening, close snapshots with files, imports and postings from confirmed documents. It never computes tax, tax-engine's rule pack does. Read before touching ledgers, VAT months, accounting profiles or their events.
---

# accounting-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `accounting`), NATS JetStream. Port 8097.

**Builds alone:** `.\gradlew.bat :services:accounting-service:check`; `libs/*` only, never another service.

Contract: [openapi/accounting.yaml](../../contracts/openapi/accounting.yaml) (the spec; `ServedContractTest` compares what
springdoc sees with it). Events: `accounting.*` in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Tax law:
[vat-and-ledgers](../../skills/tax-law/bg/vat-and-ledgers/SKILL.md),
[corporate-tax-and-accounts](../../skills/tax-law/bg/corporate-tax-and-accounts/SKILL.md).

## Why it exists, and what it must never do

It owns the bookkeeping data an accounting firm keeps for its client companies; no other service has it. It **never
computes tax**: rates, columns, formulas, file formats and checks come from tax-engine's rule pack through the port
`VatEngine`. No column number, rate, threshold or deadline may appear in this service's code. The only arithmetic is the
plain sum of a ledger's columns for the month view.

**Which fact wins.** The dated `vatRegistrations` of the profile win wherever VAT is computed or filed. practice-service's
`vatRegistered` is a simple flag for lists; it is not read here and nothing keeps the two in step.

## Records

| Record (`type`, table)         | Statuses and moves (action key)                                                                                                                                                                                              | Write permission                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Profile (`accounting_profile`) | active → archived `archive`, archived → active `restore`                                                                                                                                                                     | `accounting.write`                                                          |
| VAT month (`vat_period`)       | open → checked `check`; checked, approved → open `back_to_open`; checked → approved `approve`; approved (or checked, when the firm needs no approval) → closed `close`; closed → filed `file`; closed, filed → open `reopen` | `accounting.write`; approve, close, file and reopen also `accounting.close` |
| Ledger entry (`vat_entry`)     | draft, ready, excluded in any direction                                                                                                                                                                                      | `accounting.write`                                                          |

Reads need `accounting.read`. Roles: partner and accountant all three, assistant read and write, read-only reads;
reception and portal contacts nothing. Settings need `firm.manage`, an erasure `client.offboard`.

## Rules

- **Record pattern** (libs/records), as in work-service: envelope, `ETag` / `If-Match` (428 missing, 409
  `record_changed`), merge patch, `Idempotency-Key` on creates, history lines with field names only.
- **Profile.** One per entity. The client group comes from practice-service with the caller's token, so practice decides
  who may see the entity. Lists of facts may not overlap. The representative's personal number is never stored: a close
  takes it as `declarantId` and it ends up only inside the files.
- **Months.** One per entity and month, only with an active profile and a VAT registration on a day of it. A month that is
  not `open` is locked, with its entries (`vat_period_checked`, `vat_period_closed`).
- **Check and close** ask tax-engine outside a transaction, then take the month's row again and compare its version and a
  stamp of its entries (409 `entries_changed`). A close numbers the entries, keeps the computed return, the files, their
  checksums and the pack's version, all in one transaction. A reopening needs a reason, keeps every snapshot, clears the
  order numbers and, when the month was filed, tells tax-engine so (`alreadyFiled`).
- **Second person.** On by default (`accounting-settings`). The checker does not approve (`reviewer_must_differ`), except as
  the firm's only active member (history note `no_second_reviewer`), as in work-service.
- **Twins.** Same entity, ledger, partner, type and number (leading zeros, spaces and case ignored). A twin is not marked
  ready until a person sets `acceptDuplicate`. One firm document stands once in each ledger.
- **A document's rows are always drafts.** `needsPerson` carries the reasons; a bulk `mark_ready` skips them, so a person
  opens each one. The caller sends the confirmed document's facts with its id and version.
- **Imports** of another program's files must be of the same month and VAT number; the files are not kept.
- **Carried credit** is the person's figure, else what the last close of the month before carried on, else zero.
- **Tenancy.** Every table except `outbox_event` has forced RLS on `firm_id`; `FirmTransactions` binds the token's firm. A
  restricted client's records are 404 and left out of lists.
- **Events** through the outbox (stream `ACCOUNTING`): `accounting.profile.changed.v1`,
  `accounting.vat_period.status_changed.v1`; ids, codes and the month only. Partner names, numbers and amounts are never in
  events, logs, history or metrics.
- **Erasure and export.** `POST /v1/accounting-profiles/{id}/erasure` is a dry run unless told otherwise, and only for a
  `former` client after the retention (10 full years `[verify]`, ЗСч чл. 12). Nothing is erased on its own: a legal hold is
  known only to document-service. An export reads the list endpoints with `client` and the snapshots' files.
- **Flag** `firm.accounting` (default off, targeting key = firm id): off, every `/v1` route is 404.

## Next

Payroll records (TX12) go into `payroll`, company tax papers (TX13) into `corporate`, inside every layer, with their own
migrations and port to tax-engine. Lists of a pack's columns, document types and grounds are not served here: the BFF reads
`GET /v1/{country}/{year}/vat/layout` of tax-engine.
