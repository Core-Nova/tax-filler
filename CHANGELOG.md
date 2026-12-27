# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Commits follow
[Conventional Commits](docs/engineering/code-guidelines.md#6a-commits).

## [Unreleased]

### Added

- Permission catalogue generated for Kotlin, TypeScript and Python, with one decision function per language
  checked against shared vectors (PV01-PV05), and every Kotlin service deciding access through it (PV06).
- Every access decision is recorded as `audit.decision.v1`; audit-service stores the records and the client
  shows "Who saw my data" (PV08, PV09).
- Accountant grants, invitations and token exchange (PV10).
- Clickable demo with no backend and switchable themes (DM01-DM06).
- Tax-return work: Appendix 1, 3, 5 and 10 rows of the 2025 edition, forms 2005 and 2006 prefilled from the
  person's own data, other income (чл. 35), property and securities sales (чл. 33), spouse and repaired-home
  data (DX01-DX21).
- Ready-made services for a firm: 60 services as data, job templates and suggestions from them, wider fee units, recurring
  jobs made on a schedule (TX04), and registrations and certificates as records with their deadlines (TX14).
- "My obligations" for a person: a short profile and what to file, pay and register, by when and why, on the phone and the web;
  the answers are kept in memory only (TX20, flag `portal.obligations`).
- Double-entry books of a client company in accounting-service: chart of accounts, journal, posting proposals from VAT, payroll,
  bank and depreciation, bank matching, fixed assets, trial balance, ledgers, open items, month and year close (TX24), and the
  firm's screens for them on the phone and the web, with this month across the clients (TX29; flag `firm.bookkeeping`).
- Yearly company tax of a client company: a tax year with its figures, adjustments, assets, losses and instalments, computed as a working
  paper, checked, approved, closed and handed on to the next year; no file is made (TX13, TX19, flag `firm.corporate_tax`).
- Quarterly advance tax of a person: what is owed for a quarter and by when, how it was computed and the amounts to copy into form 4001;
  nothing is saved (TX23, flag `portal.advance_tax`).
- Document types in the app: a searchable picker for "Other documents" of a return and for a firm's files, sorting and document
  requests (TX21, flag `documents.type_registry`). A firm's papers with health or criminal data open only on purpose, with the permission
  `client.special.read`, and each opening is recorded.
- Data export across services and an account and privacy screen (M13, M14).

### Changed

- A scanned document stays on the tile it was added to when another type is read; the person is told and decides (TX21).
- Run the monorepo on macOS and Linux as well as Windows.
- Client's send-back note is sealed at rest (PV11); staff permissions need the admin client and a second
  factor (PV12).
- Generated API client in `packages/api-types`, adopted by the client; contracts are checked offline in `pnpm lint`.

### Fixed

- The request logs of the BFF, the gateway and the web servers keep the path of an address and drop its query, which carried
  sign-in codes, tokens of mailed links and names typed into a search (P04).
- Providers ignore late results after unmount (C16c); offline-save and password-reset tests no longer flaky
  (C16b); identity's password-reset limit is raised for local end-to-end runs.
- Scheduler intervals in identity (D20).

### Infrastructure

- Local Postgres allows 400 connections.
- Image tags: `sha-<commit>` and an optional release version, with prod pinned by digest once a release file
  exists (PV21).
