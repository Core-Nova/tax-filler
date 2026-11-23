# Question contract

Questions live in tax-engine rule packs (`services/tax-engine/src/main/resources/rulepacks/<year>/questions.yaml`)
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

## Question

| Field         | Type                                   | Notes                                                                                |
| ------------- | -------------------------------------- | ------------------------------------------------------------------------------------ |
| `key`         | string                                 | Stable id; answers are stored under it                                               |
| `block`       | string                                 | Section the question belongs to                                                      |
| `type`        | string                                 | One of the types below; unknown values must be handled (fallback)                    |
| `text`        | `{bg, en}`                             | The question                                                                         |
| `help`        | `{bg, en}`?                            | "Why do we ask?" text                                                                |
| `placeholder` | `{bg, en}`?                            | Hint inside an empty field                                                           |
| `options`     | `[{value, label:{bg,en}, exclusive?}]` | Only for SINGLE and MULTI                                                            |
| `min`, `max`  | number?                                | Bounds for MONEY, NUMBER, PERCENT                                                    |
| `kinds`       | `["EGN"\|"LNCH"\|"EIK"]`?          | Only for IDENTIFIER: the accepted kinds, all three when absent |
| `maxLength`   | number?                                | For TEXT, default 500                                                                |
| `guide`       | `{bg, en}`?                            | The guide's own line above the question; additive, the app shows nothing when absent |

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
and LNCH takes either (both are ten digits). Checksums (skills/tax-law/bg-identifiers-and-validation,
same as libs/validation):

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
