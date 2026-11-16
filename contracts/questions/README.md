# Question contract

Questions live in tax-engine rule packs (`services/tax-engine/src/main/resources/rulepacks/<year>/questions.yaml`)
and reach the client unchanged through filing-service and the BFF. **Changing, adding or rewording a
question never needs an app release.** Adding a new question *type* needs one, but older apps keep
working because of the fallback rule below.

## Interview step (`GET /api/v1/cases/{id}/interview`, and the body of every answer response)

```jsonc
{
  "case":   { "id": "uuid", "taxYear": 2026, "currency": "EUR", "status": "in_progress", "version": 7 },
  "step": {
    "schemaVersion": 1,
    "question": { /* Question, or null when done */ },
    "done": false,
    "previous": "S2",             // key of the question Back goes to; null on the first question
    "blockStart": false,          // true on the first question of a block: show the block's guide line
    "progress": { "answered": 6, "total": 17 },
    "blocks": [ { "key": "situation", "title": { "bg": "…", "en": "…" }, "state": "done|current|todo", "guide": { "bg": "…", "en": "…" } /* guide optional */ } ],
    "obsolete": [],
    "packVersion": "2026.0.2"
  },
  "currentValue": null,          // stored answer to this question when revisiting it
  "answers": { "S1": ["employed"], "S2": "yes" }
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

| Field | Type | Notes |
| --- | --- | --- |
| `key` | string | Stable id; answers are stored under it |
| `block` | string | Section the question belongs to |
| `type` | string | One of the types below; unknown values must be handled (fallback) |
| `text` | `{bg, en}` | The question |
| `help` | `{bg, en}`? | "Why do we ask?" text |
| `placeholder` | `{bg, en}`? | Hint inside an empty field |
| `options` | `[{value, label:{bg,en}, exclusive?}]` | Only for SINGLE and MULTI |
| `min`, `max` | number? | Bounds for MONEY, NUMBER, PERCENT |
| `maxLength` | number? | For TEXT, default 500 |
| `guide` | `{bg, en}`? | The guide's own line above the question; additive, the app shows nothing when absent |

## Types and the answer value each sends

| Type | UI | Answer `value` |
| --- | --- | --- |
| `SINGLE` | Answer buttons; tapping one sends it and moves on | the option `value`, a string |
| `MULTI` | Answer buttons with checkboxes and a Continue button; an `exclusive` option clears the others | array of option values |
| `MONEY` | Amount field, numeric keypad, currency from the case | decimal **string** with a dot, max 2 decimals (`"1234.50"`) |
| `NUMBER` | Whole-number field | integer |
| `PERCENT` | Number field with `%` | integer or decimal string |
| `COUNTRY` | Search-and-pick list of countries | ISO 3166-1 alpha-2 code (`"DE"`) |
| `TEXT` | Multi-line text field | string |
| `DATE` | Three short fields: day, month, year | `"YYYY-MM-DD"` |

Amounts are strings so no precision is lost; binary floating point is refused by the server.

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
