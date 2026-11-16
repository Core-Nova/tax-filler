---
name: svc-tax-engine
description: Contract and rules for the stateless tax engine — per-year rule packs, form models, interview logic and computation. Use when encoding a tax rule, adding a tax year, or debugging a wrong result.
---

# tax-engine

**Stack:** Kotlin, stateless HTTP service (also consumable as a library in
tests). No database. Rule packs are versioned artifacts bundled in the image.

## Responsibilities

Given a case's answers and items, for a tax year:

- `interview/next` — which questions are still needed, in what order. Questions and blocks may carry an optional bilingual `guide` line; the step has `blockStart`; `at` is honoured only for answered or current questions. The rule pack may list `outcomes` (QX09): end screens such as "you do not need to file". Evaluated only when no question is shown; a `needsReturn: true` outcome wins, then file order; `step.outcome` is null when none holds. Unknown keys in an outcome's `when` fail at load.
- `appendices` — which appendices the return must contain.
- `compute` — every form row, tax due or refundable, reliefs allowed vs claimed.
- `validate` — errors (cannot file) and warnings (probably wrong).
- `explain` — for any output row, the inputs and the article it rests on.

Pure function: same input and rule-pack version → same output, forever.

## Rule pack layout

```
rulepacks/2025/
  meta.yaml            # tax year, currency BGN, version, effective dates
  parameters.yaml      # rates, caps, relief amounts, insurable-income ranges by date
  questions.yaml       # question keys, types, conditions for asking
  form-model.yaml      # form 2001 + appendices: parts, rows, types
  mappings.yaml        # items/answers → rows; row → row transfers
  rules/               # Kotlin: computations that need real logic
  golden/              # worked cases with expected rows
```

Read the tax-law skills before writing rules: `skills/tax-law/*`.

## Pack versions (QX04)

A tax year can have several pack versions. The current one is `rulepacks/<year>/questions.yaml`;
older ones that cases may have started on are kept in `rulepacks/<year>/history/<version>.yaml`
(same shape). Policy:

- A case keeps working against the **latest** pack of its tax year. The engine always evaluates
  with the latest and returns its `packVersion`; filing-service stores that version on the case
  (`rule_pack_version`) whenever it changes. The stored version is information, not a pin.
- Every question has a stable `key`. **Rewording** (text, help, option labels) keeps the key, so
  stored answers stay valid. A **new** question gets a new key and is asked when next applicable.
  A **removed** key's stored answer is kept in storage and ignored (not listed in `obsolete`,
  which means "an earlier answer made it not apply" and makes filing-service delete it).
- A **change of answer type** for a key is a pack-authoring error: change of type means a new key.
  `PackVersions.validate` checks every version of a year at startup and in tests; it fails the
  service start when two versions declare one key with different `type`.
- Stored computations keep the version that produced them (rule 4 below is unchanged).

## Rules for writing rules

1. Every parameter and rule carries a legal citation; `explain` surfaces it.
2. `BigDecimal` everywhere; rounding only where the form instructions round, with
   the mode they state.
3. No reference to wall-clock time. "Today" is an input.
4. A rule pack is immutable once its season opens. Fixes ship as a new pack
   version; stored computations keep the version that produced them.
5. Parameters that change mid-year are date-ranged (see the 2026 insurable income).
6. Currency comes from `meta.yaml`. Rules never convert between BGN and EUR
   except where the law itself requires it (e.g. foreign income).
7. Unknown or contradictory input yields a validation result, never an exception
   and never a silently assumed value.

## API

- `POST /v1/{taxYear}/interview/next`
- `POST /v1/{taxYear}/compute` → `{rows, summary, reliefs, validations, packVersion}`
- `POST /v1/{taxYear}/explain` `{row}` → inputs and citations
- `GET /v1/{taxYear}/form-model`, `GET /v1/{taxYear}/questions`
- `POST /v1/estimate` — anonymous quick estimate, coarse inputs only

## Tests (this service carries the product's correctness)

- **Golden cases:** at least 150 per tax year before launch — every income type,
  every relief, edge values at each cap, multi-employer, mid-year changes. Each
  reviewed and signed off by a licensed accountant. Sources: NRA worked examples
  from the form instructions, and accountant-written cases.
- **Property tests:** tax is never negative; more deductible relief never raises
  tax; splitting one income item into two equal halves does not change the
  result; BGN 2025 case equals the same case in EUR ×1.95583 within rounding for
  proportional rules.
- **Differential tests:** recompute last year's filed, anonymised cases with the
  new engine build; any change must be explained by a pack diff.
- **Mutation testing** on rule code (Pitest) with a high threshold: an untested
  branch in tax logic is a defect.
