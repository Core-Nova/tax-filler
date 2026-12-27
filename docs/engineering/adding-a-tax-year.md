# Adding a tax year

For a country that already has an adapter. A new country is [adding-a-country.md](adding-a-country.md). Rules for
overlays and carry-over: [tax-engine README, CY08](../../services/tax-engine/README.md#year-inheritance-and-carry-over-cy08);
the Bulgarian specifics: [jurisdictions/bg SKILL.md](../../jurisdictions/bg/SKILL.md). Tax-year-dependent logic lives in
the pack and the adapter, never in service code.

## 1. Read the law first

Read the country's skills ([skills/tax-law/<cc>](../../skills/tax-law/README.md)) and the new year's official forms and
instructions; update the skill for what changed, marking unchecked items `[verify]`.

## 2. Author the pack

A year usually starts from the one before. Two ways:

- **Overlay (preferred when little changes).** Create `rulepacks/<CC>/<year>/overlay/pack.yaml` with
  `extends: <CC>/<year - 1>` (same country, an earlier year) and only the files and entries that change in
  `overlay/`. Merge rules (entries by `key` / `docType` / `id`, `$after`, `$before`, `$remove`, whole-file replace for
  templates) are in the tax-engine README. Run `pnpm rulepacks:flatten <CC>/<year>`; the flat bundle beside `overlay/`
  is generated and committed, and `pnpm rulepacks:check` fails when it is not what overlay and parent give. Edit
  `overlay/`, never the generated files. The XT/2027 test pack (tax-engine test resources) is the example.
- **Copy.** Copy the previous folder, set `year`, `version` (`<year>.0.1`), `currency` (the pack's, not a function of
  the year: BG is BGN up to 2025 and EUR from 2026), the deadline, and update every number in `parameters.yaml` from
  the new law (keep `provisional: true` until verified).

### The months before the return (TX26)

VAT, payroll and most deadlines of a year are needed from its first January, a year before its return is filed and long
before the forms are published. So a year may start as a **monthly pack**: a copy (not an overlay: an overlay would
silently take last year's amounts) with `scope: monthly` in `pack.yaml` and only `deadlines.yaml`, `holidays.yaml`, `vat*.yaml`,
`payroll*.yaml` and `obligations.yaml`; `parameters.yaml` may collect the published numbers of the return, which nothing reads.
It has no `questions.yaml` and needs no adapter for the year. The registry holds it as a `draft` that nobody can open, the year
is not listed for people, and only `/deadlines`, `/vat/...` and `/payroll/...` answer. BG/2027 is the example. Leave out a value
you cannot confirm unless the law makes last year's continue, and say in `notChecked` or `verify` what is not computed.

When the return is written, add the missing files, remove `scope`, raise the version (`<year>.1.0`) and go on with step 3.
**Mind the seed status:** the new version is no longer a monthly draft, so it is registered with `ENGINE_SEED_STATUS`, `open`
by default. Set `draft` where it must wait for the admins.

Add a `CHANGELOG.md` entry. Pack versions are never edited after release: a correction is a new version.

## 3. Adapter

1. Widen `taxYears` of the country's `JurisdictionModule` (BG: `BgModule`, `FIRST_YEAR..LAST_YEAR`) and return the
   year's calculator, form filler and printer for it. Copy the previous year's calculator package only for what the law
   changed (BG: `y<year>/Calculator<year>`, `Bg<year>Calculator`).
2. Raise the adapter version, and the packs' `adapter.range`, only when an existing year's result would change. The
   registry refuses a pack whose requirement the adapter does not satisfy. Without the widened range the pack is loaded
   and checked at start but not served (XT/2027 today).
3. A year with another currency needs nothing in code: the pack header says so; `parameters.yaml` money units must be
   that currency.

## 4. Documents (scanner)

Templates of the new pack are inherited by an overlay as they are, so check each one's `validYears`: a layout that
the new year's form changes needs a new template in the pack (a dated layout lists the years it serves; `any` is for
undated ones). Nothing checks a forgotten `validYears` yet (gap in [jurisdictions/README.md](../../jurisdictions/README.md#year-inheritance-cy08)).
Add synthetic samples; document-service's workers need no change.

## 5. Tests

Golden cases first: `services/tax-engine/src/test/resources/golden/<CC>/<year>/`, then the adapter's unit tests, then
the whole suite (`.\gradlew.bat :jurisdictions:<cc>:check :services:tax-engine:check :services:submission-service:check`).
Changing or deleting an existing case needs a `CHANGELOG.md` entry (`pnpm rulepacks:golden`).

## 6. Carry-over

If the year before's answers should prefill the new year, add `carryover.yaml` (`from: <CC>/<year - 1>`, `answers:`
old key to new key, `null` or `{ to, transform: copy }`); the keys are checked at start. `POST
/v1/{country}/{year}/carryover` answers the suggestions. filing-service, the BFF and the client do not use it yet.

## 7. Release, publish, open

1. `pnpm rulepacks:flatten` (overlays), then `pnpm rulepacks:release <CC>/<year>` when the version is final, before
   the season opens (`history/<version>/`, `history/manifest.json`; releasing an unflattened overlay is refused).
2. Publish through `/v1/admin/packs` and let a **second admin approve**; `draft` becomes `open`, with `opens_at`
   typically in January for the year just ended. A fresh image registers its packs with `ENGINE_SEED_STATUS` (`open`
   by default; `draft` to wait for the admins).
3. filing-service offers the open years from the registry: a new case may start in any `open` year; a year whose
   pack is `closed` (after the limitation period, BG five years `[verify]`) stays served so returns can be recomputed
   and reprinted, but no new case starts. Close an old year through the same admin flow.
4. The country flag `jurisdiction.<cc>_enabled` already lists the country; a year needs no flag of its own.

## 8. Checks

`pnpm rulepacks:check`, `pnpm rulepacks:golden`, the Gradle checks above, `pnpm docs:check`, `pnpm lint`.
