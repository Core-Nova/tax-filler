# Rule pack 2026: changelog

One entry per released version and per change of a golden result (`src/test/resources/golden/2026/*.yaml`).
`pnpm rulepacks:golden` fails when a golden case was changed or deleted and this file was not changed in the same
change (rule and details: services/tax-engine/README.md, "Released versions"). Newest first.

## 2026.0.14

- `deadlines.yaml` gains `corrections` (PV20): the correction window of the annual return under чл. 50 ЗДДФЛ. Until
  the return's deadline (30 April of the next year) a new full return replaces the filed one; until 30 September of
  the next year one correction is allowed (чл. 53, ал. 2); after that only the NRA's procedure (ДОПК чл. 103-104).
  Served as `corrections` of `GET /v1/2026/deadlines`; read by filing-service for the notice on a corrective return.
  **`verify: true` [verify deadline]**: from the tax-law skill and the NRA handbook, not from the act. No question,
  number, form row or golden result changed; the version moves because the pack checksum changes.

## 2026.0.13

- New pack file `deadlines.yaml` (AX11): the filing deadlines of a firm's clients (`deadlines`: monthly VAT return,
  declarations 1 and 6, quarterly advance tax, the annual returns under чл. 50 ЗДДФЛ, of a sole trader and under чл. 92
  ЗКПО, Declaration 6 of the self-insured for the year, publication of the financial statements, no-activity
  declaration), which catalogue services of which entity kinds bring them (`obligations`) and fine ranges
  (`penalties`). Served by `GET /v1/2026/deadlines`. **Every date rule and fine is `verify: true`**: only the 30 April
  return, Declaration 6 of the self-insured, the quarterly advance tax dates, Declaration 1 by the 25th and the чл. 80
  fine (BGN, converted) come from the tax-law skills; the rest are the articles we believe apply. Only `annual_return_late`
  has amounts. Dates are statutory, not moved off weekends or holidays. No question, number, form row or golden result
  changed; the version moves because the pack checksum changes.

## 2026.0.12

- First snapshot in `history/2026.0.12/` with its checksum in `history/manifest.json` (PV17). No rule or golden result
  changed. Earlier versions of this year were not snapshotted; their answers stay valid under the key rules of
  SKILL.md, "Pack versions (QX04)".
