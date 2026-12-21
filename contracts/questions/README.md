# Question contract

Questions live in tax-engine rule packs (`services/tax-engine/src/main/resources/rulepacks/<country>/<year>/questions.yaml`, header in `pack.yaml`)
and reach the client unchanged through filing-service and the BFF. **Changing, adding or rewording a
question never needs an app release.** Adding a new question _type_ needs one, but older apps keep
working because of the fallback rule below.

## Interview step (`GET /api/v1/cases/{id}/interview`, and the body of every answer response)

```jsonc
{
  "case": {
    "id": "uuid",
    "taxYear": 2026,
    "currency": "EUR",
    "status": "in_progress",
    "version": 7,
  },
  "step": {
    "schemaVersion": 1,
    "question": {/* Question, or null when done */},
    "done": false,
    "previous": "S2", // key of the question Back goes to; null on the first question
    "blockStart": false, // true on the first question of a block: show the block's guide line
    "progress": { "answered": 6, "total": 17 },
    "blocks": [
      {
        "key": "situation",
        "title": { "bg": "…", "en": "…" },
        "state": "done|current|todo",
        "guide": { "bg": "…", "en": "…" } /* guide optional */,
      },
    ],
    "obsolete": [],
    "packVersion": "2026.0.2",
  },
  "currentValue": null, // stored answer to this question when revisiting it
  "answers": { "S1": ["employed"], "S2": "yes" },
}
```

### Going back: `previous` and `?at=`

Back is server-driven, so it works after a reload. `step.previous` is the key of the last question
before the current one, in rule-pack order, that is applicable **and** answered (when the interview
is done, the last applicable answered question); `null` on the first question. The client hides Back
when it is null.

`GET /api/v1/cases/{id}/interview?at=<key>` returns the step with `question` set to that question
and `currentValue` its stored answer; `previous` is computed relative to it. A key that is not an
applicable question, not a valid key, or a question that is not reachable yet (it comes after the first unanswered one), is ignored and the normal step is returned. `progress`,
`blocks`, `obsolete` and `done` are unaffected by `at` (`done` means nothing is unanswered, so it can
be true while an earlier question is shown). After the user answers, the server's normal next step
continues; the client keeps no history of its own.

## Texts: `LocalText` (CY19)

Every text the server sends from a pack (questions, options, blocks, outcomes, documents and their fields, issues,
missing reasons, steps, form row labels, deadline titles) is a `LocalText`: an object from BCP-47 language tag to text,
`{"bg": "…", "en": "…"}` (OpenAPI component `LocalText` in tax-engine.yaml, filing.yaml and bff.yaml;
libs/jurisdiction `LocalText`). Its languages are the pack's (`languages` of the pack header, the default first): every
text has the default one and no undeclared one, checked by tax-engine at start and by `pnpm rulepacks:check`. A
Bulgarian pack sends `bg` and `en`, the shape these texts always had, so nothing changed for BG. The BFF passes texts
through; the client shows the app's language, else English, else the first language the text has (`localText`,
apps/client `interview/logic.ts`). XT, the fictional test country, declares `[qaa, en]` and proves a language the app
does not have.

## Question

| Field         | Type                                   | Notes                                                                                |
| ------------- | -------------------------------------- | ------------------------------------------------------------------------------------ |
| `key`         | string                                 | Stable id; answers are stored under it                                               |
| `block`       | string                                 | Section the question belongs to                                                      |
| `type`        | string                                 | One of the types below; unknown values must be handled (fallback)                    |
| `text`        | `LocalText`                            | The question                                                                         |
| `help`        | `LocalText`?                           | "Why do we ask?" text                                                                |
| `placeholder` | `LocalText`?                           | Hint inside an empty field                                                           |
| `options`     | `[{value, label:LocalText, exclusive?}]` | Only for SINGLE and MULTI                                                          |
| `min`, `max`  | number?                                | Bounds for MONEY, NUMBER, PERCENT                                                    |
| `kinds`       | `["EGN"\|"LNCH"\|"EIK"]`?          | Only for IDENTIFIER: the accepted kinds, all three when absent |
| `maxLength`   | number?                                | For TEXT, default 500                                                                |
| `guide`       | `LocalText`?                           | The guide's own line above the question; additive, the app shows nothing when absent |
| `dataCategory` | string?                               | V35: the pack marks the answer as a category of personal data; `health` only (below) |
| `noneValues`  | string[]?                              | V35, with `dataCategory`: the answers that say "none" (option values or numbers)     |

### Health data marks (V35)

A pack marks its own health-data questions, so no service or client lists keys per country. In `questions.yaml` a
question carries `dataCategory: health` (special-category data, Art. 9 GDPR) and `noneValues`, the answers that say
"none" and hold no health data (written in the pack because the type alone does not say which option means none);
tax-engine refuses at load an unknown category, `noneValues` without a category, and a none value that is not an option
(SINGLE, MULTI) or not a number (MONEY, NUMBER, PERCENT). In `details.yaml` a field carries `dataCategory: health`; its
none values follow from its type (`0` of a count or an amount, `false` of a boolean). The question reaches the client
with both fields (step, block page, `GET /questions`); the details schema with `dataCategory` (`GET .../details`).
With the flag `consent.health_data`, filing-service accepts and uses a marked answer or detail other than a none value
only with the person's `health_data` consent, and the client asks for the consent before a marked question and answers
the first none value when it is declined (V13). BG 2025 and 2026 mark L2, L3 (`no`) and `children.disabled_count`. A
client treats a category it does not know as no mark. `[verify]` whether the disabled-children relief the employer
applied (employment certificate, no question of its own) needs the consent too: left for the owner.

## Types and the answer value each sends

| Type      | UI                                                                                            | Answer `value`                                              |
| --------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `SINGLE`  | Answer buttons; tapping one sends it and moves on                                             | the option `value`, a string                                |
| `MULTI`   | Answer buttons with checkboxes and a Continue button; an `exclusive` option clears the others | array of option values                                      |
| `MONEY`   | Amount field, numeric keypad, currency from the case                                          | decimal **string** with a dot, max 2 decimals (`"1234.50"`) |
| `NUMBER`  | Whole-number field                                                                            | integer                                                     |
| `PERCENT` | Number field with `%`                                                                         | integer or decimal string                                   |
| `COUNTRY` | Search-and-pick list of countries                                                             | ISO 3166-1 alpha-2 code (`"DE"`)                            |
| `TEXT`    | Multi-line text field                                                                         | string                                                      |
| `DATE`    | Three short fields: day, month, year                                                          | `"YYYY-MM-DD"`                                              |
| `IDENTIFIER` | Digits-only field for a Bulgarian personal or company number (see below)                   | digit **string** (`"7523169263"`), no spaces                |

Amounts are strings so no precision is lost; binary floating point is refused by the server.

### IDENTIFIER

`{ "type": "IDENTIFIER", "kinds": ["EGN", "LNCH", "EIK"] }`. The user types digits only (the field drops
everything else); the answer is the digit string without spaces. The kind is not sent: a value is
accepted when it is valid for **any** of the question's `kinds`, so a question that accepts both EGN
and LNCH takes either (both are ten digits). Checksums (skills/tax-law/bg/identifiers-and-validation,
same as jurisdictions/bg `BgIdentifiers`, CY11):

| Kind   | Length | Rule |
| ------ | ------ | ---- |
| `EGN`  | 10     | encoded birth date is real (month +20 for 1800s, +40 for 2000s); check digit = (sum of digits 1-9 times 2,4,8,5,10,9,7,3,6) mod 11, 10 becomes 0 |
| `LNCH` | 10     | check digit = (sum of digits 1-9 times 21,19,17,13,11,9,7,3,1) mod 10 |
| `EIK`  | 9 or 13 | 9th digit: weights 1..8 mod 11, if 10 then weights 3..10 mod 11, if 10 then 0; a 13-digit branch number also needs its 13th digit right (weights 2,7,3,5, then 4,9,5,7 on digits 9-12) |

The client checks length and checksum before sending (error codes `required`, `identifier_digits_only`,
`identifier_length`, `identifier_checksum`); the server checks the same again and answers
`not_an_identifier` when it refuses. Neither side logs or stores the value anywhere but the answer.
An old app that does not know `IDENTIFIER` falls back to a TEXT field (rule 2) and the server validates.

## Pack versions (QX04)

`step.packVersion` is the version of the pack that produced the step: always the **latest** pack of
the case's tax year. A case is not pinned to the version it started on; filing-service stores the
reported version on the case and updates it when it changes.

- Rewording a question (text, help, option labels) keeps its `key`; stored answers stay valid.
- A new question has a new `key` and is asked next time it is applicable (`progress.total` grows).
- A removed question: its stored answer stays in storage and is ignored; it is not listed in `obsolete`.
- A change of `type` is not allowed for an existing key: change of type means a new key. tax-engine
  fails at startup (and in its tests) when two versions of a year declare a key with different types.
  One widening is allowed: `SINGLE` to `MULTI` with the same option values. A stored single option is then read
  as the list of that option, by the interview (effective answers, so the computation sees a list), by the
  condition `includes` (a stored string equals the value) and by the client (`fromStoredValue` shows it picked).
  Used once: F1 (kind of freelance work) in pack 2026.0.10 (DX16).
- A key that was removed is never reused with another meaning: the employer checks of DX16 are `E4` and `E5`,
  not the `E2` and `E3` removed in 2026.0.2.
- Clients need no change: they render whatever question arrives and may see `packVersion` change
  between two steps.

## Outcome (QX09)

Some paths end without a return, or with a message instead of more questions (A02, A04: "you do
not need to file", "not covered yet"). The rule pack lists them under `outcomes:`; tax-engine picks
one and the step carries it. The field is additive, so `schemaVersion` stays 1; an app that ignores
it sees `done: true` and shows its normal end of the interview.

```jsonc
"step": {
  "question": null,
  "done": true,
  "outcome": {
    "key": "no_return_pension_only",
    "needsReturn": false,                 // false: no return is needed; true: a return is needed, the text says why
    "reason": "noReturn",                 // noReturn | notCovered | handoff: which stop screen the client draws
    "title": { "bg": "…", "en": "…" },
    "text":  { "bg": "…", "en": "…" },    // two or three short sentences; may name what would change the answer
    "verify": true                        // optional: the rule is marked [verify]; the app adds "this is not legal advice"
  },
  "outcomeQuestion": "S7",                // the question that decided it: "Change my answer" goes there (?at=S7)
  …
}
```

Rule pack shape: `outcomes: [{ key, when, needsReturn, reason, title, text, verify? }]`, `when` in the same
condition language as questions. tax-engine evaluates outcomes only when no applicable question is
left unanswered; among the outcomes whose `when` holds, one with `needsReturn: true` wins, then the
first in file order. `outcome` is `null` when none holds, and always `null` while a question is shown (also when `?at=` revisits one). The client shows the outcome screen (UI 4
"Stop screens") with Back to `previous`, and Home; it never decides an outcome itself.

**Reason (J20).** Every outcome has a `reason` from a closed set; tax-engine refuses a pack with another value (and a
`noReturn` with `needsReturn: true`, or another reason with `needsReturn: false`). The client draws one screen per reason
(UI 4, screens 9 to 12), always with "Change my answer":

| `reason`     | Meaning                                                                      | Client screen                                                                                         |
| ------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `noReturn`   | The person need not file (only income the employer or bank already settled)  | 9 "You don't need to file": the why, what to keep                                                     |
| `notCovered` | The situation is outside what the product supports (not built yet)           | 10 "We can't prepare this one yet": what is not covered; "tell me when it is" when the app can send it |
| `handoff`    | Supported only with an accountant                                            | 11 "This needs an accountant": the accountant-mode entry behind flag `accountant.network`, else contact text |
| anything else | A reason a newer pack added                                                 | 12 generic: title and text from the server                                                            |

`outcomeQuestion` is the last answered question, in pack order, that the outcome's `when` reads. "Change my answer"
opens `/interview/<outcomeQuestion>` (the server's `?at=`), not just one step back; when it is absent the screen uses
`previous`. filing-service saves `{key, reason, questionKey, packVersion}` on the case when a step ends in an outcome
and clears it when an answer change leaves a question open (`Case.outcome` in filing.yaml; `?at=` revisits leave it).
The review lists a saved `handoff` as "not included in this return" (`Review.notIncluded` in bff.yaml).

## Block pages (desktop) (QX05)

Phones ask one question per screen. On a desktop width (1024 and up) the app shows a whole block of
questions on one page, from the same question data. The app asks for it with the query parameter
`view=block` on `GET /api/v1/cases/{id}/interview` (with or without `at`) and on
`PUT /api/v1/cases/{id}/answers/{key}`. The same parameter travels BFF → filing-service
(`?view=block`) → tax-engine (`view` in the `interview/next` body). Any other value is ignored.
Without it nothing changes: the response has no `page` and phones are unaffected. The field is
additive, so `schemaVersion` stays 1.

```jsonc
"step": {
  "question": { /* Question: the current one, or the one named by at= */ },
  "page": {
    "block": "rent",
    "questions": [ /* Question objects exactly as above */ ],
    "values": { "R1": "6000.00", "R2": "individual" }   // stored answers of those questions, by key
  },
  …
}
```

- `page.questions` is every question of the **current block** (the block of `question`, so of `at`
  when it is honoured) that is applicable with the current answers, in rule-pack order, answered or
  not. A question that hangs on an unanswered one is not on the page yet: it appears in the response to
  the answer that enables it, and an answer that no longer applies disappears with its question.
  Questions of other blocks never appear.
- `page.values` holds the stored value of each answered question of the page; unanswered ones have
  no entry. tax-engine computes `questions`; filing-service adds `values` from stored answers.
- `page` is absent when `question` is null (interview done, or an outcome).
- Answers are posted exactly as on the phone (same body, `If-Match`, `409 case_changed`, problem
  codes). The answer response carries the page again, so the app re-renders from it.
- When the answer completes the block, the server's next `question` is already in the **next**
  block, so the response's `page` is the next block's. The app keeps showing the finished block until
  the user presses Next: it asks `?at=<answered key>&view=block` for that block, and Next asks
  without `at` (the server's current question, in the next block).
- Back: `GET ?at=<first question of the page>&view=block`; its `previous` is the last answered
  question of the previous block, and the app opens that block's page with `at=previous`.

Client rules on top of "Rules for the client": render each question with the phone's renderer
(heading in the large question type, level 2 under the block title); post a single choice on tap and
any other type when the field loses focus or on the group's own confirm (multi-choice); always send the
newest case version, one request at a time; errors appear under the field that caused them; one
primary button "Напред" enabled when every question of the page has a value; behind the flag
`questionnaire.desktop_block_page` (off: one question per screen on desktop too).

## Repeaters (J08)

Several employers, several sold properties, several donations: does the questionnaire need a repeater
question type? **No.** A repeater question would put values (names, amounts, classes) into answers, which
the contract keeps for facts the interview decides on, and it would store the same amounts twice (answer
and document). What the product already has covers the cases, and J08 closes the gaps in it.

| Thing repeated | Questionnaire (the count) | Per-item entry (what exists, what J08 adds) | Where the computation reads it |
| -------------- | ------------------------- | ------------------------------------------- | ------------------------------ |
| Employers | `E1` how many (1, 2, 3 or more), a SINGLE question | One `sb_45_1` document per employer, scanned or typed. J08: "Add another" beyond the count (a fourth employer), a name on each tile, Edit and Remove | `IncomeBuilder2026`: one income per `sb_45_1` item, any number |
| Sold properties | `P1` what was sold (`realestate`) | One `notary_deed` document per property, count open. J08: name on each tile ("Which property"), Edit, Remove | `SalesBuilder2026`: one transfer per `notary_deed` item |
| Rented properties | `R1` how many | Nothing per property: rent is asked as totals (`R3`, `R4`), so no entry is collected. `R1` stays a count | not read (the totals are) |
| Donations | `L6` did you make donations (yes or no) | New: one `donation` document per donation (`recipient_class`, `amount`, optional `recipient_name`), required when `L6` is yes | `DonationsRelief`: sums the amounts **per class**, then the caps 5%, 15% and 50% per class and 65% in all |

The count questions stay what they are: `E1` only decides how many empty tiles the documents page shows
and when the return is "missing a document" (`count` in `documents.yaml`). The number a person gives
is a minimum, never a limit.

### Rule pack: `documents.yaml`

Additive keys on a document type (the AF58 portal fields last), and one new field type. Older apps ignore them (no "add another",
no label, a `choice` field falls back to a text field by the fallback rule).

| Key | On | Meaning |
| --- | -- | ------- |
| `repeatable: true` | document type | More documents than `count` may be added. Sent to the app in `RequiredDocument.repeatable`. Today: `sb_45_1`, `notary_deed`, `broker_statement`, `donation` |
| `labelField: <field key>` | document type | The text field whose value names one document in a list: `employer_name`, `property_name`, `instrument`, `recipient_name`. Must be a `text` field of the same type; tax-engine fails at startup otherwise. Sent as `RequiredDocument.labelField` |
| `type: choice` + `options: [{value, label:LocalText}]` | field | A field with a fixed list of values. `options` belong to `choice` fields only and `choice` needs them (distinct values, labels in the pack's languages). filing-service refuses a value outside the list with `invalid_choice` |
| `why`, `where` (LocalText), `availableFrom` (`{monthsAfterPeriod, day}`), `portalKind` | document type | AF58, the client portal: why it is needed and where to get it (plain words, no placeholders or amounts), from when it exists (counted from the end of the tax year, served as a date) and its display group. Optional; sent in `RequiredDocument`. Details: [documents contract](../documents/README.md#1-which-documents-are-needed--tax-engine) |

The `donation` type: `recipient_class` (`choice`: `low` up to 5%, `mid` up to 15%, `high` up to 50% of the
annual base, required), `amount` (money, required), `recipient_name` (text, optional, the label). The
class names are the ones the computation already uses (`relief.donations.low|mid|high`); which recipient
belongs to which class is `[verify]` against чл. 22 ЗДДФЛ before the wording ships.

### What the computation does with donations

`DonationsRelief` reads the `donation` items: per class `Σ amount`, each class cut to its share of the
total base, the sum cut to 65%. Tax rules stay in the engine; the app never adds amounts up. A case that
has no `donation` documents but carries the older per-class totals in the details
(`relief.donations.low|mid|high`) is computed as before; with at least one `donation` document the
documents win and the details are ignored. An unknown class or a missing amount is reported as
`item_field_missing` on that document and the document is not counted. With no donation at all the
relief is not applied (`relief_detail_missing`) and the missing `donation` document is listed (it is
`required` when `L6` is yes); there is no "details" entry for it any more.

### Calls the per-item screens use

| Call (BFF) | Use |
| ---------- | --- |
| `GET /api/v1/cases/{id}/documents` | Each document carries `label` (the value of its type's `labelField`, at most 80 characters, the only field value in the list) |
| `GET /api/v1/cases/{id}/documents/fields/{docType}` | Labels, types, required flags and `choice` options of the type: the typing form is built from this, not from a scan |
| `GET /api/v1/cases/{id}/documents/{documentId}/values` | The stored values, to open a typed document for editing (`no-store`) |
| `POST /api/v1/cases/{id}/documents/{documentId}/manual` | Create or replace a typed document: the same `documentId` again is an edit |
| `DELETE /api/v1/cases/{id}/documents/{documentId}` | Remove one document: values and proposal in filing-service (moves the case version), then the file in document-service |

No Flyway migration: documents are items keyed by `documentId`, and a donation is one more document type.

### Client rules for repeaters

1. **Name every item.** A tile reads "<type> <n>: <label>" when the type has several slots and "<type>:
   <label>" when it has one; without a label it keeps "<type> (n/m)". Never the number alone for a
   document that has a name.
2. **Add another** appears under a repeatable type when no empty tile of it is left (every slot holds a
   document); while a slot is empty, that tile is how you add. The button names the type.
3. **Edit** (typed documents only: the form opens with the stored values) and **Remove** (any settled
   document) sit under the tile, each named after it for a screen reader ("Remove: Employer 2: Acme").
   A scanned document is edited on its own check screen. A document the server is still reading cannot
   be removed.
4. **Remove asks once, in place**, with two plain answers ("Yes, remove it", "No, keep it"); a failure shows its code
   under the tile and keeps the question open. After a removal the page says which document went (polite live region).
5. **A `choice` field** is a group of answer buttons (radio group), one selected; a field the type marks required
   must be filled before the form is sent. Money is typed as everywhere else and sent as a decimal string.
6. **Layout.** Phone and desktop use the same single column of tiles; Edit and Remove stay on one row under the tile
   and wrap, and every target is at least 48 high.

## Rules for the client

1. **Render from data only.** No question keys, wording, options or conditions in client code.
2. **Fallback.** A `type` the app does not know is rendered as a TEXT field with the question text,
   and the raw string is sent. The server validates it; if it refuses, the error code is shown.
3. **schemaVersion.** If `schemaVersion` is higher than the app supports, show an "update the app"
   screen instead of the question. Current version: 1.
4. **Errors.** A refused answer comes back as a problem body with a stable `code`
   (`not_an_option`, `too_large`, `not_a_date`, …); the client maps the code to text and keeps
   the user on the question.
5. **Concurrency.** Send `If-Match: "<case.version>"`; on `409 case_changed` reload the step.
