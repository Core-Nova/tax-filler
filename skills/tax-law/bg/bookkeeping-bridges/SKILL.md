---
name: bg-bookkeeping-bridges
description: Reference for AF41 (bookkeeping bridges) - the accounting programs Bulgarian practices keep books in and what is known about their import and export, the bank statement formats (MT940, camt.053, CSV) Bulgarian banks offer, and the SAF-T (standard audit file for tax) obligation of the NRA from 2026 with its phases, schema and files. Use when building import or export for a practice's books, parsing bank statements, or planning SAF-T readiness.
---

# Bookkeeping bridges: programs, bank statements, SAF-T

**Status:** engineering reference, not legal advice. Research of 2026-12-18 by web search and page reads; the NRA's own
pages (nra.bg) could not be read in full, so most points rest on secondary sources (audit firms, trade press) and are
marked `[verify]`. Check every date, threshold and format against the NRA order and the vendor's current documentation
before a rule or an exporter relies on it. Nothing here comes from a real bank file or a real accounting database.

## 1. Accounting programs in Bulgarian practices

Which programs a practice uses is not published anywhere we found; the list below is from general knowledge of the
market and is a **starting list to confirm with the pilot firms**, not a market share. Import and export formats were
searched; very little is documented publicly.

| Program                               | Vendor                          | What is documented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status                               |
| ------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Microinvest Delta Pro (Делта)         | Microinvest                     | A news item on micro.bg says an export gives an XML file that Delta Pro can import, with debit and credit accounts set per item group and filters per export ([source](https://micro.bg/NewsDetail/EN/id-7/News-preview.htm)). Microinvest publishes a manual "import filters" ([PDF](https://www.microinvest.net/Documents/1/manual_importfilters.pdf)); the file could not be read as text here. Apideck lists a Delta Pro API entry ([page](https://www.apideck.com/accounting-software/microinvest-delta-pro)) without a public schema. | XML import exists; layout `[verify]` |
| Ajur (Ажур)                           | Ajur / Ajur Soft                | Nothing public found on import or export formats.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `[verify]` ask the vendor            |
| Плюс-минус (Plus Minus)               | -                               | Nothing public found.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `[verify]`                           |
| Бизнес Навигатор (Business Navigator) | Софтуерна къща Бизнес Навигатор | Nothing public found.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `[verify]`                           |
| Перфекта (Perfecta)                   | -                               | Nothing public found; not searched beyond the name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `[verify]`                           |
| SAP, Comarch ERP, Oracle, Dynamics    | large companies                 | Vendors ship SAF-T solutions for the NRA schema (EY brochure, Comarch note below). Not a practice's usual tool.                                                                                                                                                                                                                                                                                                                                                                                                                             | out of scope for phase 1             |

Design consequences (phase 2 and later, not built):

- Do not promise a named-program connector from this list. Build one neutral, documented export (CSV with a stated column
  list, like the broker CSV of K19) and, after a pilot firm hands over a real sample file and a written import
  description, one adapter per program behind a flag. Each adapter's rules go in its own file with the sample used.
- The common denominators are plain: journal entries (date, document number, debit account, credit account, amount,
  currency, counterparty EIK), a chart of accounts, counterparties. The account plan is the firm's own; mapping
  is configuration per client, not code.
- Never import without a person's confirmation of the mapping; never overwrite booked records.

What was built (document-service, flag `firm.journal_import`, 2026-12): a journal-entry import in **our own** neutral CSV
layout `taxfiller.journal.v1` (one row per journal line: `entry_date`, `document_number`, `debit_account`, `credit_account`,
`amount`, `currency`, optional `counterparty_eik` and `description`), not any vendor's format; a per-client account mapping
(source account to the firm's account, versioned, opaque codes, no chart of accounts or SAF-T nomenclature assumed, `[verify]`);
and a two-step import: a preview shows counts, totals, dates and unmapped accounts, and only a member's confirmation books it, once
per file, never changed afterwards. Not built: BFF routes and a screen, named-program adapters. See
`services/document-service/SKILL.md`, "Journal import".

## 2. Bank statement formats

What banks offer corporate clients for accounting is MT940 (SWIFT text) first, camt.053 (ISO 20022 XML) increasingly,
and bank-specific CSV or Excel exports.

| Bank                                                                                      | Formats found                                                                                                                                                                                                       | Source                                                                                                                                                                                                                                                                                                                                                                                       | Status                                                                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| UBB (Обединена българска банка, ОББ)                                                      | MT940 and MT942, documented: "SWIFT MT940 Format description" v2.0 of 2024-10-10; a notice that the number of subfields in field 86 changes, which "may require additional setup in the accounting or ERP software" | [format description](https://ubb.bg/files/SWIFT%20MT940_Format%20description_1.pdf), [technical specification](https://m.ubb.bg/attachments/Product/113/download_en/SWIFT-messages-MT940-technical-specifications.pdf), [notice](https://ubb.bg/en/news/view/predstoyashti-promeni-v-izvlechenie-format-mt940) (the pages answered 403 to the fetch tool; read from the search listing only) | field 86 layout `[verify]`                                                                        |
| ING Bank Bulgaria                                                                         | MT940, MT942, camt.052 and camt.053, including a structured MT940                                                                                                                                                   | [ING Online Bulgaria annex](https://assets.ing.com/m/289c09a4f6a8a886/original/ING-Online-Bulgaria-Annex-to-the-User-Manual.pdf)                                                                                                                                                                                                                                                             | not read in full `[verify]`                                                                       |
| UniCredit Bulbank, DSK Bank, Eurobank Bulgaria, Raiffeisenbank, Postbank (Пощенска банка) | not found in public search                                                                                                                                                                                          | -                                                                                                                                                                                                                                                                                                                                                                                            | `[verify]` ask the pilot firm for a sample per bank (they log in to online banking and export it) |

General facts used by the parsers (ISO 20022 and SWIFT standards, not Bulgarian specifics):

- **camt.053.001.NN** (bank-to-customer statement): `Document/BkToCstmrStmt/Stmt` with `Acct/Id/IBAN`, balances `Bal`
  (`OPBD` opening booked, `CLBD` closing booked, with `CdtDbtInd`), entries `Ntry` (amount with `Ccy`, `CdtDbtInd`,
  `RvslInd`, `Sts`, `BookgDt`, `ValDt`, `NtryDtls/TxDtls` with `Refs/EndToEndId` and `RltdPties`). The namespace names the
  version (`urn:iso:std:iso:20022:tech:xsd:camt.053.001.08` and others). camt.052 is the intraday report, same shape, not read yet.
- **MT940**: tags `:20:` reference, `:25:` account, `:28C:` sequence, `:60F:` opening, `:61:` line (`YYMMDD[MMDD]C|D|RC|RD` amount
  with decimal comma, type code, customer reference `//` bank reference), `:86:` information (bank-specific layout: the
  structured `?NN` subfield form is common in Europe; some banks write free text), `:62F:` closing. Described on [Wikipedia](https://en.wikipedia.org/wiki/MT940).
- Accounting software generally rates XML and CSV bank files as less reliable than camt/OFX/QIF because the CSV layouts are
  not standard ([Manager guide](https://www.manager.io/guides/import-bank-statement)); our parsers accept only the two standards.
- Bulgaria adopted the euro on 2026-01-01 (`[verify]` against the rule pack's currency table); statements for earlier
  periods carry BGN. The parsers refuse mixed currencies inside one statement and convert nothing.

What was built (document-service, flag `firm.bank_import`, phase 1): camt.053 (001.02 to 001.12) and MT940 parsers, a normalised
statement, balance reconciliation, `GET /v1/files/{id}/statement`. Not built: CSV variants, camt.052, matching transactions
to invoices, a client screen. See `services/document-service/SKILL.md`, "Bank statement import".

## 3. SAF-T in Bulgaria

**Settled on 2026-12-27 from ДОПК чл. 71з–71к:** monthly file by the **end of the following month** (чл. 71к, ал. 1) and the
stages of 2026 to 2030 in [bg-vat-and-ledgers](../vat-and-ledgers/SKILL.md), section 5. Where a line below disagrees, that
table wins.

SAF-T is the OECD standard audit file for tax; Bulgaria's national version is based on it with local adaptations
(Legal500/Mondaq summary). The legal basis is the Tax and Social Security Procedure Code (ДОПК, ТSSPC): amendments promulgated
in State Gazette issue 26 of 2025-03-27 with the State Budget Act for 2025; the NRA order is issued under art. 71k, para. 4.

**What is confirmed by at least two sources:**

- Schema and technical documentation: order **З-ЦУ-30-1085 of 2025-07-25** of the NRA Executive Director (the number is
  given by the Legal500 summary; KPMG gives the date and the article only), published on nra.bg. Package: `SAFT_BG_Schema_V_1.0.rar`
  (XSD and sample XML), `SAF-T_BG_Structure_Definition.xlsx`, and the submission requirements (annex 3).
  Three report types, one XML each: **monthly**, **annual** and **on request** ([KPMG](https://kpmg.com/bg/en/insights/2025/07/order-of-the-executive-director-of-the-NRA-approved-technical-documentation-for-saf-t.html),
  [Legal500](https://www.legal500.com/intelligence/bulgaria/tax/bulgaria-introduces-amendments-related-to-the-introduction-and-harmonization-of-the-saf-t-system)).
  The documentation is described as final but may change; the NRA runs a Q and A channel.
- Wave one starts with the reporting period **January 2026** for enterprises that were "large" under the Accounting Act (art. 19)
  at 2023-12-31 and meet a second test: net sales revenue above BGN 300 million, or taxes and social security contributions above BGN 3.5
  million ([KPMG](https://kpmg.com/bg/en/home/insights/2025/03/amendments-to-the-tsspc-introduction-of-saf-t-ni-bulgaria.html), [EY](https://www.ey.com/en_gl/technical/tax-alerts/bulgaria-officially-introduces-saf-t-with-submissions-beginning-in-2026)).
- The roll-out finishes in **2030** with micro-enterprises registered for VAT (KPMG; VATcalc: "all remaining taxpayers").
- Penalties for late submission, as quoted by KPMG in March 2025: BGN 5,000 to 15,000; repeated: BGN 10,000 to 30,000 `[verify]`
  (currency: euro from 2026).

**Conflicting or single-source points (all `[verify]` on nra.bg):**

| Point                               | What the sources say                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monthly deadline                    | KPMG (March 2025): the 14th of the following month, January 2026 due 2026-02-14. A Legal500 summary of the July 2025 order: "extended from the 14th to the end of the month". A VATupdate item of 2026-02-25 speaks of 2026-03-02 for the first period (end of February, falling on a weekend). Treat as end of the following month `[verify]`. |
| Corrections                         | Settled for these stages: 12 months from the start of the duty (§ 17, ал. 2).                                                                                                                                                                                                                                                                   |
| Annual file                         | KPMG: annual report for 2026 due 2027-06-30 `[verify]`.                                                                                                                                                                                                                                                                                         |
| Middle waves                        | Settled by the act, § 17, ал. 1 ПЗР ЗДБРБ 2025 (printed after ДОПК, read on lex.bg 30 December 2026); see "Stages" below.                                                                                                                                                                                                                       |
| Schema version                      | `V_1.0` in July 2025. VATcalc and one other source report order **Z-TsU-30-359 of 2026-02-27** with schema **1.0.2** mandatory from 2026-04-01; found in one family of sources only `[verify]`.                                                                                                                                                 |
| Inventory or movement-of-goods file | Not mentioned by KPMG; not confirmed either way `[verify]`.                                                                                                                                                                                                                                                                                     |

**What a practice must produce.** SAF-T is built from the client's accounting records (general ledger, VAT sales and purchase
ledgers, counterparties, chart of accounts, opening and closing balances), not from tax-return data. The obligation is the
taxpayer's; the practice, which keeps the books, produces the file with its accounting program. The first wave is
about 470 large enterprises (NRA reminder letters, per kik-info and VATupdate).

**Stages** (§ 17, ал. 1 ПЗР ЗДБРБ 2025; sizes by чл. 19, ал. 1 ЗСч at 31 December of the year named):

- 1 January 2026: large in 2023 and net sales above 300 million лв or net payments to the NRA above 3.5 million лв.
- 1 January 2027: large, medium **or small** in 2024 and one of the same two limits in 2024. So small and medium enterprises above them are in.
- 1 January 2028: large, medium or small in 2025 and net sales above 15 million лв or net payments above 1.5 million лв.
- 1 January 2029: all that are large, medium or small in 2026.
- 1 January 2030: the others under чл. 71з, ал. 1 ДОПК.

The six-month grace of чл. 71к, ал. 5 does **not** apply to these stages, and corrections are free for 12 months (§ 17, ал. 2). Not filing or
filing late: 5 000 to 15 000 лв for companies and sole traders (чл. 277а, ал. 1). A typical practice client therefore comes in with 2028 or
2029; check the two limits for each. Readiness for a practice means:

1. Know each client's size class at the cut-off date (Accounting Act classes; the product already holds the entity facts).
2. Keep a chart of accounts mapped to the SAF-T account nomenclature and counterparties with EIK/VAT numbers (the master data
   the schema asks for).
3. Check the accounting program offers the Bulgarian SAF-T export for the schema version in force; the product does not
   generate SAF-T itself in phase 1 and does not submit it (submission is through the NRA's web service or portal `[verify]`,
   see `bg-nra-filing-channels`).
4. Calendar: a monthly deadline per in-scope client (reminder rule in the rule pack once the date is confirmed).

Secondary sources read: [EY alert](https://www.ey.com/en_gl/technical/tax-alerts/bulgaria-officially-introduces-saf-t-with-submissions-beginning-in-2026),
[KPMG note](https://assets.kpmg.com/content/dam/kpmg/bg/pdf/bg-TN-2025-03-27-SAFT-BG.pdf), [VATcalc](https://vatcalc.com/bulgaria/bulgaria-saf-t-introduction),
[Comarch](https://www.comarch.com/trade-and-services/data-management/legal-regulation-changes/bulgaria-updates-saf-t-technical-documentation/),
[Sovos](https://sovos.com/regulatory-updates/trr/bulgaria-saf-t-schema-and-guidelines-published/) (schema and guidelines published, May 2025).
Primary sources to read next: the NRA's SAF-T page and the order with annexes on nra.bg; the text of ДОПК art. 71k to 71m on lex.bg.

## 4. Open questions for the owner and the pilot firms

- Which programs do the first practices use (for the adapter order)? Ask for a sample export and the import description of each.
- Which banks do their clients use, and which export (MT940, camt.053, CSV) does each offer to the client?
- Is any client in a SAF-T wave before 2029?
