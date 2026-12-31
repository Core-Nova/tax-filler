/**
 * GENERATED from contracts/openapi/tax-engine.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/{country}/{year}/interview/next": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * What to ask next, given the answers so far
         * @description A pure function of the pack and the answers: same input, same step. `at` revisits an answered
         *     (or the current) question; an unknown, non-applicable or not yet reachable key is ignored.
         *     `outcome` is evaluated only when no applicable question is left unanswered.
         */
        post: operations["nextStep"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/interview/validate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check one answer against its question
         * @description An invalid answer is **not** an HTTP error: the answer is 200 with `valid: false` and a `code`.
         *     Codes: unknown_question, required, not_an_option, not_a_list, duplicate_option, exclusive_option,
         *     not_a_number, too_small, too_large, too_many_decimals, not_a_whole_number, not_a_country,
         *     not_text, too_long, invalid_characters, not_a_date, out_of_range.
         */
        post: operations["validateAnswer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/questions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The whole questions rule pack of the year (blocks, questions, outcomes) */
        get: operations["getRulePack"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/documents/required": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Which documents the answers make necessary
         * @description A person's token, or (AF58) filing-service's own client-credentials token with the scope `documents:rules`
         *     (service call `filing-document-rules`), used when work-service reads a firm's client's required documents from
         *     filing-service. A machine token without that scope is 403 `service_scope_required`; one fetched for another service is 401.
         */
        post: operations["requiredDocuments"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/documents/fields/{docType}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The fields of one document type, with labels and answer types */
        get: operations["documentFields"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/deadlines": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The filing deadlines, obligations and fines of the jurisdiction's rule pack (AX11)
         * @description The `deadlines.yaml` of the jurisdiction's rule pack, its rules expanded into one deadline per period of the tax year
         *     (`2026-03`, `2026-Q1`, `2026`). work-service reads `{deadlines: [{ruleKey, serviceKeys, period, due}]}` and makes
         *     a deadline record per company or person with a job of one of the `serviceKeys` (`/deadlines/generate`).
         *     `due` is the statutory date: it is **not** moved off weekends or public holidays (`nonWorkingDaysApplied`
         *     false). `effectiveDue` (TX02) is the working day the term really ends on, by the pack's `holidays.yaml`; the same
         *     as `due` for a rule with `moves` false, null for a pack without a calendar (`holidays` null).
         *     A deadline with `conditions` exists only when all of them hold (`facts` is the closed list of what they ask); an
         *     `obligations` entry may add conditions of its own to one of its deadlines. `optional` is a possibility (a discount,
         *     a correction), not a duty; `once` comes once, not every year. A reader that cannot answer a condition shows the
         *     deadline as possible and never creates it silently. `events` are the terms that start from a date somebody enters
         *     (`GET .../deadlines/events/{ruleKey}` counts them).
         *     `verify: true` marks a date rule or fine that was not checked against the primary source. A fine amount that is not
         *     known is null, never invented. 404 `tax_year_not_supported` for a
         *     year without a pack, `deadlines_not_defined` for a pack without the section (work-service: no deadlines).
         */
        get: operations["getDeadlines"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/deadlines/events/{ruleKey}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The last day of a term that starts from an event (TX02)
         * @description Counts one entry of the pack's `events` from the date of the event: `due` is the statutory last day (the day of the
         *     event is not counted), `effectiveDue` the working day it ends on. A term counted back from the event
         *     (`term.before`) and one that `moves` false never move. The date is used for the count and kept nowhere.
         */
        get: operations["getEventTerm"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/obligation-questions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The questions of a person's short profile (TX03)
         * @description The `questions` of the pack's `obligations.yaml`, in the order to ask, in plain words in every language of the pack.
         *     Ask a question when one of `askWhen` holds (empty: always); `amounts` are the numbers to show beside it, because
         *     the texts hold none. An `optional` question left out means "no"; any other one left out means "not known", and
         *     `POST .../obligations` answers `undecided` for what depends on it. A client needs no question of its own.
         *     404 `obligations_not_defined` for a pack without the file. Behind flag `portal.obligations` for the token's `sub`:
         *     404 `not_found` while it is off.
         */
        get: operations["getObligationQuestions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/obligations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * What a person files, pays and registers, and when (TX03)
         * @description Applies the pack's `obligations.yaml` to the answers of the short profile. Every obligation says what to do, why it
         *     applies (`reasons`, with the questions that gave them), its dates (`due` statutory, `effectiveDue` the working day it
         *     ends on), the documents, the fine for missing the next date and what the product does for it today. An answer that is
         *     missing never counts as "no": what depends on it is in `undecided`. `annualReturn` never says that no return is
         *     needed: `not_found` means no reason was found in these answers.
         *     Stateless: answers are not stored, logged or repeated in an error. Amounts and fines are the pack's; one that is not
         *     known is left out or null, never invented. `verify: true` marks what was not checked against the primary source.
         *     Engineering reference, not legal advice. Behind flag `portal.obligations` for the token's `sub`: 404 `not_found`
         *     while it is off.
         */
        post: operations["getPersonObligations"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/vat/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ledger columns, document types, operation kinds and return cells of the year, for the screens (TX10)
         * @description The names and codes of the pack's `vat*.yaml`: everything a screen needs to draw the ledgers and the return without
         *     knowing a column or a code. 404 `vat_not_defined` for a pack without VAT rules.
         */
        get: operations["getVatLayout"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/vat/returns/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The VAT return and VIES declaration of one month, computed from the ledgers (TX10)
         * @description Stateless: the caller sends the whole month (registrant, both ledgers) and gets every cell of the return with its
         *     explanation, the VIES lines, the result and the findings. Nothing is stored or logged. A month with blocking findings is
         *     still computed (200, `blocked: true`), so a screen can show both. The total columns of a sales row (9 and 10)
         *     may be left out: they are then the sums of the row; when sent they are checked (`row.sales_sums`).
         *     400 `vat_period_invalid` (not `YYYY-MM`), `vat_period_outside_year` (another year than the path's);
         *     413 `vat_input_too_large`; 404 `vat_not_defined`.
         */
        post: operations["computeVatReturn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/vat/returns/files": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The files of one month as the tax authority takes them (TX10)
         * @description Same input as `vat/returns/compute`. Returns `DEKLAR.TXT`, `PRODAGBI.TXT` and `POKUPKI.TXT`, and `VIES.TXT` when
         *     the month needs a VIES declaration: cp-1251, fixed width, CR LF after every record. A ledger without rows is a file of
         *     0 bytes. Refused with 422 `vat_return_blocked` and the `findings` when a blocking finding exists; other findings come
         *     with the files. The engine signs and files nothing.
         */
        post: operations["buildVatFiles"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/vat/files/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Read the four files made by any program into ledger rows (TX10)
         * @description Takes any of `DEKLAR.TXT`, `PRODAGBI.TXT`, `POKUPKI.TXT` and `VIES.TXT` of one month and returns the rows in the shape
         *     `vat/returns/compute` takes, the cells as declared, and findings (record length, characters, codes, sums, one period and
         *     one VAT number for the package). The path's year picks the layout; a file of an earlier year is read too, and
         *     `currency` says what its amounts are in. Nothing is stored or logged. 400 `vat_file_unknown` (another file name),
         *     `vat_file_unreadable` (not base64); 413 `vat_input_too_large`.
         */
        post: operations["readVatFiles"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/vat/postings/propose": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The ledger rows one confirmed document asks for (TX10)
         * @description A proposal, never a decision: from the document's type, our side, the partner's country, the rate lines and the
         *     reason for no VAT to the row or rows of the ledgers, each with the reason. `needsPerson` is true wherever the
         *     treatment is unsure or a fact is missing (`personReasons` say which). A reverse-charge purchase gives a row in both
         *     ledgers of type 09 and `protocolRequired`; for waste and grain (operation kinds 01 and 02) also a purchase row of the
         *     supplier's document, whose `amounts` are empty. No match gives no rows and `needsPerson`.
         */
        post: operations["proposeVatPostings"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/payroll/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Amounts, rates, tables, codes, calendar and checks of the year, for the screens (TX11)
         * @description The content of the pack's `payroll*.yaml`: everything a screen needs to offer codes and explain a payslip. The year has two
         *     halves in 2026, so amounts and tables are keyed by their first month. 404 `payroll_not_defined` for a pack without payroll.
         */
        get: operations["getPayrollLayout"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/payroll/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * From gross to net for one person, one contract and one month (TX11)
         * @description Stateless; the request needs no name or identifier. Contributions are rounded per person, per kind and per payer, half up to
         *     the cent. A month with blocking findings is still computed (200, `blocked: true`). What the pack has no value for is a
         *     finding (`payroll.floor_missing`, `payroll.accident_missing`, `payroll.kind_not_supported`) and is never guessed.
         *     400 `payroll_period_invalid`, `payroll_period_outside_year`, `payroll_code_unknown` (names the field),
         *     `payroll_value_invalid`; 404 `payroll_not_defined`.
         */
        post: operations["computePayroll"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/payroll/civil-contracts/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Expenses, contributions and advance tax of a payment without an employment contract (TX11)
         * @description Stateless. No advance tax is withheld in the fourth quarter unless the person asked for it (`withholdInFourthQuarter`).
         *     400 codes as for `payroll/compute`.
         */
        post: operations["computeCivilContract"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/payroll/declarations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Declarations 1 and 6 of an employer for one month, as data, with their checks (TX11)
         * @description Builds the rows of declaration 1 and the sums of declaration 6 from the same facts as `payroll/compute`, or checks those of
         *     another program (`row`, `declaration6`). **No file for the tax authority is made**: the specification of its format is not in
         *     the product, so `fileAvailable` is always false and `fileNote` says so. Stateless; names and identifiers are never logged.
         *     400 as for `payroll/compute`, and `payroll_entry_invalid` (a reference twice, not exactly one of `payroll` and `civil`, another
         *     month); 413 `payroll_input_too_large` (more than 5 000 entries).
         */
        post: operations["buildPayrollDeclarations"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/corporate/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Entity kinds, adjustments, asset categories and the other lists of company tax (TX13)
         * @description The content of the pack's `corporate*.yaml` a screen offers: what may be entered, with its rate, limit, explanation and article.
         *     An adjustment with an empty `enter` is computed. 404 `corporate_not_defined` for a pack without company tax.
         */
        get: operations["getCorporateLayout"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/corporate/return/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The yearly company tax as a working paper, from the accounting result to what is owed (TX13)
         * @description Stateless; the request needs no name or identifier. `workingPaper` has every line with its source figure, rule, article and
         *     `verify`. Depreciation, donations, thin capitalisation and losses are computed; other adjustments are entered by code. A return
         *     with blocking findings is still computed (200, `result.blocked: true`). **No file for the tax authority is made**: the
         *     specification of its format is not in the product, so `fileAvailable` is always false and `fileNote` says so.
         *     400 `corporate_code_unknown` (names the field) and `corporate_value_invalid`; 404 `corporate_not_defined`,
         *     400 `corporate_adjustment_direction` (computed, or not in this direction), `corporate_use_method`; 413 `corporate_input_too_large`.
         */
        post: operations["computeCorporateReturn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/corporate/advances/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Who makes advance instalments, how much and until when, and whether the forecast still holds (TX13)
         * @description `result.kind` is null when the net sales of two years ago are missing. With `expectedProfit` the answer says whether interest for a
         *     low forecast would be owed and until when a change is filed.
         *     400 `corporate_code_unknown` (names the field) and `corporate_value_invalid`; 404 `corporate_not_defined`.
         */
        post: operations["computeCorporateAdvances"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/corporate/withholding/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Tax on dividends and on income of foreign persons, by quarter (TX13)
         * @description `date` is that of the decision for a dividend and of the accrual for other income; both must be in the year of the path. The pack
         *     holds no treaty rates: `treatyPercent` comes from the caller and works only with `residenceProof` and below the usual rate.
         *     400 `corporate_code_unknown` (names the field) and `corporate_value_invalid`; 404 `corporate_not_defined`,
         *     413 `corporate_input_too_large`.
         */
        post: operations["computeCorporateWithholding"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/corporate/size/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Size category of an entity, what it prepares and publishes, and the audit test (TX13)
         * @description A category changes after two years in a row, from the third: give the tax year and the two before it, or the known `category` of
         *     the first year. 400 `corporate_years_invalid` when the years are not the tax year and those right before it;
         *     400 `corporate_code_unknown` (names the field) and `corporate_value_invalid`; 404 `corporate_not_defined`.
         */
        post: operations["computeCorporateSize"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/advance-tax/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the form of the quarterly advance tax asks, for the screens (TX23)
         * @description The kinds of income of the pack's `advance-tax.yaml` with their statutory expenses, and the four quarters with the date of each.
         *     A quarter without advance tax by law has `due: null`; `noAdvance` says why. Behind flag `portal.advance_tax` for the caller
         *     (404 `not_found` while off); 404 `advance_tax_not_defined` for a pack without the file.
         */
        get: operations["getAdvanceTaxLayout"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/advance-tax/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The advance tax a person owes for the quarters of a year, form 4001 as data (TX23)
         * @description Behind flag `portal.advance_tax` for the caller (404 `not_found` while off). Each quarter is computed on its own: income less
         *     statutory expenses less the own contributions of the quarter, by 10 percent; `yearToDate` adds the quarters up. The fourth
         *     quarter has no advance tax (`NO_ADVANCE_BY_LAW`). Income a payer withheld from is listed and not taxed again. **No file is made**:
         *     `form.fileAvailable` is always false. 400 `advance_tax_input_invalid`, `advance_tax_kind_unknown`; 404 `advance_tax_not_defined`.
         */
        post: operations["computeAdvanceTax"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * How the tax of the year's annual return is paid (AF60)
         * @description The `payment.yaml` of the jurisdiction's rule pack: payee, account, payment code, due date, an optional discount
         *     and the refund text, for the portal's return summary. `due` is the date of the yearly deadline the file names in
         *     `deadlines.yaml` (statutory, not moved off weekends or public holidays). `discount.rate` (percent) and
         *     `discount.cap` (pack currency, null without a cap) are the pack parameters the file names; `until` is its last
         *     day. Texts are plain words for people (no placeholders, no amounts). `verify: true` marks values not checked
         *     against the primary source; in the BG 2026 pack every value is, and the IBAN is a placeholder, not an account.
         *     No amount to pay: that is the case's computation. 404 `payment_not_defined` for a pack without the file (BG
         *     2025, XT), `tax_year_not_supported` for a year without a pack. Behind flag `portal.return_summary` for the
         *     token's `sub`: 404 `not_found` while it is off.
         */
        get: operations["getPayment"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The annual result of a case, with form rows and the explanation
         * @description A pure function of the case and the jurisdiction's rule pack. Only the answers that still apply are used.
         *     Money is a string with 2 decimals; the currency is the pack's (`pack.yaml`, CY06; EUR for BG 2026). `formRows` are filled
         *     from the year's `form.yaml` (code, label, value, provenance `refs`; 2 places half-up, except form rows 11 and 12,
         *     which the form cuts down to whole units); `appendices` is form Part III. `verify` lists every provisional parameter and form appendix the result used.
         */
        post: operations["compute"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/validate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Only the issues of a case (cheap, used on every answer) */
        post: operations["validateCase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/missing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * What is still needed to complete the case
         * @description Unanswered questions, documents with too few items, and details the questionnaire does not collect.
         */
        post: operations["missing"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/pack": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The header of the jurisdiction's pack (currency, languages, version, deadline)
         * @description `pack.yaml` of the jurisdiction's current pack (CY05). filing-service reads the currency of a new case here
         *     (CY06): money of every computation of the pack is in `currency`, no service picks one itself.
         */
        get: operations["getPackHeader"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/ui": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The country wording of the app's screens (the pack's ui messages)
         * @description The `ui` section of the jurisdiction's `messages.yaml` (CY18): the tax authority's name, the personal number's
         *     name, the form numbers and the like, which the client shows instead of words of its own, per language, then key
         *     (`details.pid`). A pack without the section answers an empty `messages` and the client keeps its own words.
         */
        get: operations["getPackUi"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The details schema of the pack (which personal details a return asks for)
         * @description The jurisdiction's `details.yaml` (CY10): the person's details of a return (names, identifiers, address, contact
         *     data and country parts such as the children of the Bulgarian forms 2005 and 2006), each with a neutral `type`,
         *     the country's hooks (`identifier` kind, `validator`, `requiredWhen`), the choices, limits and whether the field
         *     is stored `sealed`. `required` at the top level means needed before the return is finished; inside a group or a
         *     list item, needed whenever it is given. `schemaVersion` is the version filing-service records in every sealed
         *     details document. Fields keep the order of the file; absent attributes are left out. 404 `details_not_defined`
         *     for a pack without the file (BG packs before 2026.0.19).
         */
        get: operations["getPackDetails"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{country}/{year}/carryover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Prefill suggestions for this year from the answers of the year before (CY08)
         * @description The pack's `carryover.yaml` maps last year's question keys to this year's (copy under the same key, a rename,
         *     or not carried). The caller sends the answers of the person's return for `fromYear` (the pack's `from`, the year
         *     before) keyed by last year's keys; each listed answer that this year's question accepts (the check of
         *     `interview/validate`) comes back as a suggestion under this year's key. The others are listed in `skipped` with
         *     the reason only, never the value: `not_carried`, `not_answered` (null) or `invalid` (with the validation
         *     `code`). Suggestions are not answers: the person confirms them in the interview. Stateless: nothing is stored
         *     or logged. Not called by filing-service, the BFF or the client yet (a later item).
         *     404 `carryover_not_defined` for a pack without a map; 422 `carryover_year_mismatch` when `fromYear` is not the
         *     map's year.
         */
        post: operations["suggestCarryOver"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/interview/next": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Deprecated alias of /v1/BG/{year}/interview/next: What to ask next, given the answers so far
         * @deprecated
         * @description A pure function of the pack and the answers: same input, same step. `at` revisits an answered
         *     (or the current) question; an unknown, non-applicable or not yet reachable key is ignored.
         *     `outcome` is evaluated only when no applicable question is left unanswered.
         */
        post: operations["legacyNextStep"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/interview/validate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Deprecated alias of /v1/BG/{year}/interview/validate: Check one answer against its question
         * @deprecated
         * @description An invalid answer is **not** an HTTP error: the answer is 200 with `valid: false` and a `code`.
         *     Codes: unknown_question, required, not_an_option, not_a_list, duplicate_option, exclusive_option,
         *     not_a_number, too_small, too_large, too_many_decimals, not_a_whole_number, not_a_country,
         *     not_text, too_long, invalid_characters, not_a_date, out_of_range.
         */
        post: operations["legacyValidateAnswer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/questions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Deprecated alias of /v1/BG/{year}/questions: The whole questions rule pack of the year (blocks, questions, outcomes)
         * @deprecated
         */
        get: operations["legacyGetRulePack"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/documents/required": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Deprecated alias of /v1/BG/{year}/documents/required: Which documents the answers make necessary
         * @deprecated
         */
        post: operations["legacyRequiredDocuments"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/documents/fields/{docType}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Deprecated alias of /v1/BG/{year}/documents/fields/{docType}: The fields of one document type, with labels and answer types
         * @deprecated
         */
        get: operations["legacyDocumentFields"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/deadlines": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Deprecated alias of /v1/BG/{year}/deadlines: The filing deadlines, obligations and fines of the year's rule pack (AX11)
         * @deprecated
         * @description The `deadlines.yaml` of the year's rule pack, its rules expanded into one deadline per period of the tax year
         *     (`2026-03`, `2026-Q1`, `2026`). work-service reads `{deadlines: [{ruleKey, serviceKeys, period, due}]}` and makes
         *     a deadline record per company or person with a job of one of the `serviceKeys` (`/deadlines/generate`).
         *     `due` is the statutory date: it is **not** moved off weekends or public holidays (`nonWorkingDaysApplied`
         *     false; the pack holds no holiday calendar), so the real deadline is never earlier but may be later.
         *     `verify: true` marks a date rule or fine that was not checked against the primary source; in the 2026 pack
         *     every one is. A fine amount that is not known is null, never invented. 404 `tax_year_not_supported` for a
         *     year without a pack, `deadlines_not_defined` for a pack without the section (work-service: no deadlines).
         */
        get: operations["legacyGetDeadlines"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Deprecated alias of /v1/BG/{year}/compute: The annual result of a case, with form rows and the explanation
         * @deprecated
         * @description A pure function of the case and the year's rule pack. Only the answers that still apply are used.
         *     Money is a string with 2 decimals; the currency is the pack's (`pack.yaml`, CY06; EUR for BG 2026). `formRows` are filled
         *     from the year's `form.yaml` (code, label, value, provenance `refs`; 2 places half-up, except form rows 11 and 12,
         *     which the form cuts down to whole units); `appendices` is form Part III. `verify` lists every provisional parameter and form appendix the result used.
         */
        post: operations["legacyCompute"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/validate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Deprecated alias of /v1/BG/{year}/validate: Only the issues of a case (cheap, used on every answer)
         * @deprecated
         */
        post: operations["legacyValidateCase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/{year}/missing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Deprecated alias of /v1/BG/{year}/missing: What is still needed to complete the case
         * @deprecated
         * @description Unanswered questions, documents with too few items, and details the questionnaire does not collect.
         */
        post: operations["legacyMissing"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/estimate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Anonymous quick estimate from a few numbers
         * @description **Public: no token.** The path is listed in `taxfiller.security.public-paths`; every other computation
         *     path still needs a token, and a bad token here is still 401. No case, nothing stored, nothing logged; an
         *     error names the field, never the amount. The year's calculator runs on a synthetic case built from the
         *     numbers; `low` and `high` are `result` minus and plus `estimate.band_percent` (provisional) of the tax due,
         *     so the UI says "about". `verify` always contains `estimate.band_percent`.
         */
        post: operations["estimate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jurisdictions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The jurisdictions a caller may see, open or closed, and the default
         * @description Every served pack (`open` or `closed` in the registry, CY07) of a country whose flag `jurisdiction.<cc>_enabled` is
         *     on for the caller, in country and year order, with its header. `default` is the newest open year of the default
         *     country (`ENGINE_DEFAULT_COUNTRY`, BG), else the newest open year of any country; null when nothing is open. A
         *     closed year is listed for existing cases and reprints; new cases start only in an open one.
         */
        get: operations["listJurisdictions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/packs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The pack registry (admins)
         * @description Every registered pack version with its status, the pending changes and the last 50 decided ones, and the released snapshots of the image's packs (`history/<version>/` with a `pack.yaml`) that can still be published.
         */
        get: operations["getPackRegistry"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/packs/releases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Publish a released snapshot of an image pack (waits for a second admin)
         * @description Registers the released snapshot `history/<packVersion>/` as a `draft` (its checksum must equal the manifest's, 409 `pack_checksum_mismatch`), stores its bundle in the object store and asks for it to open. 404 `pack_version_not_released` for a version without a snapshot, 409 `pack_version_exists` for a registered one, 422 `pack_bundle_invalid` for a snapshot that is not a pack (no `pack.yaml`).
         */
        post: operations["publishReleasedPack"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/packs/uploads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Publish an uploaded bundle (waits for a second admin)
         * @description `bundle` is a zip of the pack's own files at its root (`pack.yaml`, `questions.yaml`, ...; `history/` and `CHANGELOG.md` are ignored), base64, at most 768 KiB. The header and questions must agree and an adapter must serve the jurisdiction (422 `pack_bundle_invalid` or `jurisdiction_not_supported`); the version must be new (409 `pack_version_exists`). The bundle is stored under its checksum, the version registered as a `draft` and asked to open. 503 `bundle_store_unavailable` when the object store cannot be reached.
         */
        post: operations["publishUploadedPack"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/packs/{packId}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask for a status change of a registered pack (waits for a second admin)
         * @description Allowed: draft to open (a publication) or retired, open to closed or retired, closed to open or retired; retired is final (409 `pack_status_transition_invalid`). One pending change per pack (409 `pack_change_pending`). `opensAt` and `closesAt` apply when the target is `open` (400 `pack_dates_invalid` unless closesAt is after opensAt); other targets keep the pack's dates. 400 `pack_status_invalid` for an unknown status.
         */
        post: operations["requestPackStatus"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/packs/changes/{changeId}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve another admin's pending change; it takes effect at once
         * @description The approver is never the requester (403 `second_admin_required`). 409 `pack_change_not_pending` once decided, `pack_status_transition_invalid` when the pack's status changed since the request.
         */
        post: operations["approvePackChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/packs/changes/{changeId}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reject a pending change (by its requester, this withdraws it)
         * @description 409 `pack_change_not_pending` once decided.
         */
        post: operations["rejectPackChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/actuator/health/liveness": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Spring Boot health (public, as are `/actuator/health/**` and `/actuator/info`) */
        get: operations["healthLive"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/version": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Which build is running (public)
         * @description Build identity for the admin System page (PV22): `version` and `commit` come from `TAXFILLER_VERSION` and
         *     `TAXFILLER_COMMIT`, `builtAt` from `TAXFILLER_BUILT_AT`; unset values are `dev` and `unknown`. No token.
         */
        get: operations["version"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        PackHeader: {
            /** @example BG */
            country: string;
            taxYear: number;
            packVersion: string;
            /** @description SHA-256 (hex) of the pack files */
            packChecksum: string;
            /**
             * @description ISO 4217; money of every computation of the pack is in it
             * @example EUR
             */
            currency: string;
            /** @description ISO 639-1 codes; the first is the pack's own language */
            languages: string[];
            /** Format: date */
            filingDeadline: string | null;
        };
        PackUi: {
            /** @example BG */
            country: string;
            taxYear: number;
            packVersion: string;
            /** @description language, then key (`details.pid`) to text */
            messages: {
                [key: string]: {
                    [key: string]: string;
                };
            };
        };
        PackDetails: {
            /** @example BG */
            country: string;
            taxYear: number;
            packVersion: string;
            schemaVersion: number;
            fields: components["schemas"]["DetailField"][];
        };
        DetailField: {
            /** @description the field name of the details API (`egn`, `children`) */
            key: string;
            /** @enum {string} */
            type: "text" | "name" | "identifier" | "date" | "email" | "phone" | "choice" | "boolean" | "count" | "money" | "group" | "list";
            required: boolean;
            /** @description a condition the country adapter knows (BG `refund`, `personal_id_not_egn`) */
            requiredWhen?: string;
            /** @enum {string} */
            identifier?: "personal_id" | "company_id" | "iban";
            /** @description a country check beyond the type (BG `domestic_iban`) */
            validator?: string;
            options?: string[];
            /** @description a regular expression the whole value must match */
            pattern?: string;
            maxLength?: number;
            maxItems?: number;
            /** @description stored only encrypted */
            sealed: boolean;
            /** @description the fields of a group or of each list item */
            fields?: components["schemas"]["DetailField"][];
            /**
             * @description V35: a category of personal data with its own rule (`health`: stored and used only with the person's consent;
             *     0 of a count or an amount and false of a boolean say "none" and need none). Absent: ordinary data.
             * @example health
             */
            dataCategory?: string;
        };
        Jurisdiction: {
            /** @example BG */
            country: string;
            taxYear: number;
            packVersion: string;
            /** @description SHA-256 (hex) of the pack files */
            packChecksum: string;
            /**
             * @description open: new cases may start; closed: existing cases, late and corrective returns, reprints
             * @enum {string}
             */
            status: "open" | "closed";
            /** @example EUR */
            currency: string;
            languages: string[];
            /** Format: date */
            filingDeadline: string | null;
            /** Format: date-time */
            opensAt: string | null;
            /** Format: date-time */
            closesAt: string | null;
        };
        Jurisdictions: {
            jurisdictions: components["schemas"]["Jurisdiction"][];
            /** @description The newest open year of the default country; null when nothing is open */
            default: null | {
                country: string;
                taxYear: number;
            };
        };
        /** @enum {string} */
        PackStatus: "draft" | "open" | "closed" | "retired";
        RegisteredPack: {
            /** Format: uuid */
            id: string;
            country: string;
            taxYear: number;
            packVersion: string;
            checksum: string;
            status: components["schemas"]["PackStatus"];
            /** @description As of now: an open pack before opensAt is draft, past closesAt closed */
            effectiveStatus: components["schemas"]["PackStatus"];
            /** @description This engine serves the version now (the image's version of its year, open or closed) */
            served: boolean;
            /**
             * @description image: built into the engine; bundle: in the object store
             * @enum {string}
             */
            source: "image" | "bundle";
            /** Format: date-time */
            opensAt: string | null;
            /** Format: date-time */
            closesAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            statusChangedAt: string;
            /** @description Staff id that asked for the publication */
            publishedBy: string | null;
            /** Format: date-time */
            publishedAt: string | null;
            /** @description Staff id that approved the last change */
            approvedBy: string | null;
            /** Format: date-time */
            approvedAt: string | null;
        };
        PackChange: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            packId: string;
            country: string;
            taxYear: number;
            packVersion: string;
            /** @enum {string} */
            kind: "publish" | "status";
            fromStatus: components["schemas"]["PackStatus"];
            toStatus: components["schemas"]["PackStatus"];
            /** Format: date-time */
            opensAt: string | null;
            /** Format: date-time */
            closesAt: string | null;
            requestedBy: string;
            /** Format: date-time */
            requestedAt: string;
            /** @enum {string} */
            state: "pending" | "approved" | "rejected";
            decidedBy: string | null;
            /** Format: date-time */
            decidedAt: string | null;
        };
        ReleasedVersion: {
            country: string;
            taxYear: number;
            packVersion: string;
            checksum: string;
        };
        PackRegistry: {
            packs: components["schemas"]["RegisteredPack"][];
            changes: components["schemas"]["PackChange"][];
            released: components["schemas"]["ReleasedVersion"][];
        };
        PublishReleasedRequest: {
            country: string;
            taxYear: number;
            packVersion: string;
            /** Format: date-time */
            opensAt?: string | null;
            /** Format: date-time */
            closesAt?: string | null;
        };
        PublishUploadRequest: {
            /** @description Zip of the pack files, base64 (at most 768 KiB before encoding) */
            bundle: string;
            /** Format: date-time */
            opensAt?: string | null;
            /** Format: date-time */
            closesAt?: string | null;
        };
        StatusChangeRequest: {
            status: components["schemas"]["PackStatus"];
            /** Format: date-time */
            opensAt?: string | null;
            /** Format: date-time */
            closesAt?: string | null;
        };
        /**
         * @description Why the permission check refused: the closed list `denyReasons` of contracts/permissions/catalogue.yaml
         *     (`pnpm contracts:check` keeps this enum equal to it). Only the admin endpoints are checked here.
         * @enum {string}
         */
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch" | "filer_not_authorised";
        /** @description A 403 from the permission check */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
        };
        VersionInfo: {
            /** @example tax-engine */
            service: string;
            /**
             * @description `dev` when not set
             * @example 1.4.0
             */
            version: string;
            /**
             * @description `unknown` when not set
             * @example abc1234
             */
            commit: string;
            /**
             * @description `unknown` when not set
             * @example 2026-12-01T10:00:00Z
             */
            builtAt: string;
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /** @description Stable. Seen here unauthenticated, invalid_token, jurisdiction_not_supported, jurisdiction_not_open (CY07), the registry's pack_not_found, pack_change_not_found, pack_version_exists, pack_version_not_released, pack_checksum_mismatch, pack_bundle_invalid, pack_status_invalid, pack_status_transition_invalid, pack_dates_invalid, pack_change_pending, pack_change_not_pending, second_admin_required, bundle_store_unavailable, audit_unavailable, tax_year_not_supported, year_not_supported (computation and estimate), tax_year_required, invalid_amount, document_type_unknown, malformed_request, validation_failed, obligations_not_defined, internal_error; TX10 vat_not_defined, vat_period_invalid, vat_period_outside_year, vat_credit_invalid, vat_input_too_large, vat_return_blocked, vat_file_unknown, vat_file_unreadable; TX11 payroll_not_defined, payroll_period_invalid, payroll_period_outside_year, payroll_code_unknown, payroll_value_invalid, payroll_entry_invalid, payroll_input_too_large; TX13 corporate_not_defined, corporate_code_unknown, corporate_value_invalid, corporate_adjustment_direction, corporate_use_method, corporate_years_invalid, corporate_input_too_large; TX23 advance_tax_not_defined, advance_tax_input_invalid, advance_tax_kind_unknown, not_found. */
            code: string;
            detail?: string;
            requestId?: string;
            errors?: {
                field?: string;
                code?: string;
            }[];
        };
        /**
         * @description A decimal amount with 2 places as a string, rounded half-up (form rows 11 and 12 of Part IV are cut down to whole units, still written with 2 places). Never a JSON number.
         * @example 1234.50
         * @example -306.77
         */
        Money: string;
        CaseItem: {
            id: string;
            docType: string;
            /** @description SCANNED or TYPED */
            source?: string;
            /** @description Field values of the confirmed document item; never logged */
            fields?: {
                [key: string]: string | null;
            };
        };
        CaseInput: {
            packVersion?: string | null;
            /** @description Answers by question key; only those that still apply are used */
            answers?: components["schemas"]["AnswerMap"];
            items?: components["schemas"]["CaseItem"][];
            /** @description Values the questionnaire does not collect (children.count, relief.*, advance.freelance, selfinsured.months), as strings */
            details?: {
                [key: string]: string | null;
            };
        };
        Transfer: {
            /** @example tr-1 */
            id: string;
            /** @enum {string} */
            kind: "REAL_ESTATE" | "SECURITIES";
            refs: string[];
            /** @description The person's part: a share of a co-owned property is applied */
            proceeds: components["schemas"]["Money"];
            cost: components["schemas"]["Money"];
            /** @description Signed */
            gain: components["schemas"]["Money"];
            /** @description The gain when exempt */
            exemptGain: components["schemas"]["Money"];
            /** @description Why the gain is not taxed (regulated_market, home_over_3y, property_over_5y, land_over_5y, inherited), null when taxed */
            exemption: string | null;
            /**
             * @description Appendix 5 income code: 501, 502 (Table 1); 508, 5082, 509 (Table 2)
             * @example 501
             */
            code: string;
            /** @description Property only: Table 1 column 6 (10% of a positive gain; 0 when exempt) */
            statutoryExpenses?: components["schemas"]["Money"];
            /** @description Code 502 only: the part of the price received in the year (column 7) */
            received?: components["schemas"]["Money"];
            /** @description Property only: Table 1 column 9, the taxable income of the year. A lot has none: Table 2 nets the year (Computation.securities) */
            taxable?: components["schemas"]["Money"];
        };
        /** @description Appendix 5 Table 2 (чл. 33, ал. 3) over the taxed lots; exempt lots are in no row */
        SecuritiesTable: {
            /** @description One per code in the order of the form (508, 5082, 509), columns 3 to 6 */
            rows: {
                /** @example 508 */
                code: string;
                proceeds: components["schemas"]["Money"];
                cost: components["schemas"]["Money"];
                /** @description Sum of the gains per trade */
                gains: components["schemas"]["Money"];
                /** @description Sum of the losses per trade */
                losses: components["schemas"]["Money"];
                refs: string[];
            }[];
            /** @description Row 4 column 5 */
            gains: components["schemas"]["Money"];
            /** @description Row 4 column 6 */
            losses: components["schemas"]["Money"];
            /** @description Row 5 */
            net: components["schemas"]["Money"];
            /** @description Row 6 */
            expenses: components["schemas"]["Money"];
            /** @description Row 7 */
            taxable: components["schemas"]["Money"];
            refs: string[];
        };
        Equalisation: {
            months: {
                month: number;
                minimum: components["schemas"]["Money"];
                maximum: components["schemas"]["Money"];
                advanceIncome: components["schemas"]["Money"];
                /** @description Insurable income from employment in the month, only when it was given by month (answers F8 to F8C12); lowers the maximum of the month */
                employmentIncome?: components["schemas"]["Money"];
            }[];
            activityIncome: components["schemas"]["Money"];
            employmentIncome: components["schemas"]["Money"];
            minimumTotal: components["schemas"]["Money"];
            maximumTotal: components["schemas"]["Money"];
            insurableIncome: components["schemas"]["Money"];
            /**
             * @description EMPLOYMENT: employment left less of the maximum than the activity income
             * @enum {string}
             */
            limit: "NONE" | "MINIMUM" | "MAXIMUM" | "EMPLOYMENT";
            pensionDue: components["schemas"]["Money"];
            healthDue: components["schemas"]["Money"];
            /** @description Only for who also insures themselves for sickness and maternity (answer F3A `sickness`); part of `contributionsDue` */
            sicknessDue?: components["schemas"]["Money"];
            /** @description Full amount for the year; reduces the tax base */
            contributionsDue: components["schemas"]["Money"];
            advancePaid: components["schemas"]["Money"];
            /** @description Above 0 to pay */
            balance: components["schemas"]["Money"];
            refs: string[];
        };
        Income: {
            /** @example inc-1 */
            id: string;
            /**
             * @description TRANSFER = taxed part of sales (appendix 5); OTHER = other sources under чл. 35 (appendix 6)
             * @enum {string}
             */
            category: "EMPLOYMENT" | "FREELANCE" | "RENT" | "TRANSFER" | "OTHER";
            appendix: string;
            /** @description Provenance: `answer:<key>`, `item:<id>`, `detail:<key>` */
            refs: string[];
            gross: components["schemas"]["Money"];
            statutoryExpenses: components["schemas"]["Money"];
            contributions: components["schemas"]["Money"];
            taxable: components["schemas"]["Money"];
            taxWithheld: components["schemas"]["Money"];
            advancePaid: components["schemas"]["Money"];
            /**
             * @description Income code of the Appendix 3 or 4 code table (304, 307, 3061, 401...); absent for employment and sales and when the documents and answers do not tell it
             * @example 307
             */
            code?: string;
            /** @description Statutory expense rate in percent ("25"); for Appendix 3 it names the column of Part II (60, 40, 25) */
            expenseRate?: string;
            /** @description EIK of the payer whose document gave the income (Appendix 3 Part I lists payers of codes 304 and 307) */
            payerEik?: string;
            /** @description Name of that payer as on its document */
            payerName?: string;
        };
        Relief: {
            /** @example children */
            key: string;
            article: string;
            claimed: components["schemas"]["Money"];
            allowed: components["schemas"]["Money"];
            alreadyApplied: components["schemas"]["Money"];
            /**
             * @description Children reliefs only, when the person uses the remainder another parent left (answer L1 "partly"): what the other
             *     parent used (Appendix 10 Part VI row 4, Part VII row 3, answers L1A, L1B); `claimed` is then the full amount less it.
             *     Left out otherwise.
             */
            usedByOther?: components["schemas"]["Money"];
            /**
             * @description Children reliefs only, for the first parent (L1 "no"): the part the base could not take, which the other parent may
             *     use in their own return (чл. 22в, ал. 4; чл. 22г, ал. 4). Left out when nothing is left.
             */
            remainder?: components["schemas"]["Money"];
            refs: string[];
            /**
             * @description The documents the claim was made of, left out when there are none: `home_repair_invoice` for home_repair
             *     (Appendix 10 Part VIII т. 6: number, date, issuer EIK, total paid by the document) and `mortgage_bank_certificate`
             *     for mortgage_interest (Part V: contract number and date, bank EIK, interest on the first part of the principal).
             *     The issuer's name and a personal number never reach the engine.
             */
            documents?: {
                /** @description The item id */
                id: string;
                refs: string[];
                number?: string;
                /** Format: date */
                date?: string;
                issuerEik?: string;
                amount: components["schemas"]["Money"];
            }[];
        };
        TaxResult: {
            /**
             * @description Percent as text
             * @example 10
             */
            rate: string;
            due: components["schemas"]["Money"];
            /** @description Form Part IV row 6: tax withheld or paid by payers of income; never the advance tax the person paid themselves */
            withheld: components["schemas"]["Money"];
            /** @description Form Part IV row 8: advance tax the person paid themselves (form 4001) */
            advancePaid: components["schemas"]["Money"];
            /** @description Form Part IV row 5: the cashless-payment relief */
            credits: components["schemas"]["Money"];
            /** @description Form Part IV row 7: due minus credits minus withheld; negative when more was deducted than the tax */
            afterDeductions: components["schemas"]["Money"];
            /** @description Row 7 minus row 8: below 0 overpaid (row 12), above 0 to pay (row 9) */
            result: components["schemas"]["Money"];
            discount: {
                eligible: boolean;
                /** @description 5% of the whole tax to pay (form Part IV row 10), capped */
                amount: components["schemas"]["Money"];
                /** @description Tax to pay minus the discount (row 11), 0 when nothing is to pay; keeps cents here, the form row 11 is cut down to whole units */
                toPayAfter: components["schemas"]["Money"];
            };
        };
        FormRow: {
            /** @description Stable code from the year's form.yaml, such as `main.IV.tax_due` or `app1.employer[2].taxable_income`; never an official row number */
            code: string;
            label: components["schemas"]["LocalText"];
            value: components["schemas"]["Money"];
            /** @description Provenance of the source the row was read from (empty for a relief that was not claimed) */
            refs: string[];
        };
        Step: {
            id: string;
            label: components["schemas"]["LocalText"];
            value: components["schemas"]["Money"];
            article?: string | null;
            inputs: string[];
            refs: string[];
        };
        Issue: {
            /** @enum {string} */
            severity: "ERROR" | "WARNING";
            code: string;
            refs: string[];
            text: components["schemas"]["LocalText"];
        };
        Missing: {
            /** @enum {string} */
            kind: "QUESTION" | "DOCUMENT" | "DETAIL";
            key: string;
            reason: components["schemas"]["LocalText"];
            refs: string[];
        };
        Computation: {
            taxYear: number;
            /** @description ISO 4217, from the pack header (pack.yaml, CY06); EUR for BG 2026 */
            currency: string;
            packVersion: string;
            /** @description SHA-256 (64 lower case hex characters) over the files of the year's rule pack, in name order; names the exact pack bytes the result came from */
            packChecksum: string;
            incomes: components["schemas"]["Income"][];
            /** @description Sales reported in appendix 5 (H18), taxed or exempt */
            transfers: components["schemas"]["Transfer"][];
            /** @description Appendix 5 Table 2; null when no lot was taxed (DX13) */
            securities?: components["schemas"]["SecuritiesTable"] | null;
            totalBase: components["schemas"]["Money"];
            reliefs: components["schemas"]["Relief"][];
            /** @description Form Part IV row 2 and Appendix 10 Part VIII: what the reliefs took off totalBase (the employer-applied part included, the cashless relief excluded) */
            totalReliefs: components["schemas"]["Money"];
            taxableBase: components["schemas"]["Money"];
            tax: components["schemas"]["TaxResult"];
            /** @description Yearly contribution balance of a self-insured person (H16); null when F3 is not yes, when it could not be computed, and for a registered farmer of unprocessed produce, who has none (codes 301 and 3011) */
            equalisation?: components["schemas"]["Equalisation"] | null;
            /** @description What the engine knows of the Part I checkboxes. Item 10 (insured under чл. 40, ал. 5 ЗЗО) is not asked by the questionnaire and is not here. */
            partI: {
                /** @description Item 9: the person pays their own social security (answer F3 is yes) */
                selfInsured: boolean;
            };
            /** @description Rows of form 2001 and its appendices filled from the year's form.yaml (H21), in model order */
            formRows: components["schemas"]["FormRow"][];
            /** @description Form Part III, the ids of the appendices with at least one non-zero row, such as ["1","4"] */
            appendices: string[];
            /** @description Form Part III rows 14.1, 15 and 16, in that order, for the documents that belong to the return besides the appendices */
            attachments: {
                /**
                 * @description Form number: 2004 statement of the final insurable income (row 14.1, a self-insured person), 2005 declaration under чл. 22в, ал. 8 (row 15, children relief claimed), 2006 declaration under чл. 22г, ал. 7 (row 16, relief for children with disabilities claimed)
                 * @enum {string}
                 */
                id: "2004" | "2005" | "2006";
                /** @example 14.1 */
                partIIIRow: string;
                title: components["schemas"]["LocalText"];
            }[];
            steps: components["schemas"]["Step"][];
            issues: components["schemas"]["Issue"][];
            /** @description Every provisional parameter (and `form.appendix.<id>`) the result used */
            verify: string[];
        };
        /** @description Every number is optional. Money is a string with at most 2 decimals. */
        EstimateInput: {
            taxYear: number;
            /** @description ISO 3166-1 alpha-2 (CY05); left out means BG. A country without packs is 404 `jurisdiction_not_supported`. */
            country?: string;
            /** @example 18000.00 */
            employmentTaxable?: string;
            employmentTaxWithheld?: string;
            freelanceGross?: string;
            rentGross?: string;
            rentTaxPaid?: string;
            children?: number;
            /** @description Counted as a voluntary pension contribution, with its cap of 10% of the base */
            otherReliefs?: string;
        };
        EstimateResponse: {
            currency: string;
            result: components["schemas"]["Money"];
            low: components["schemas"]["Money"];
            high: components["schemas"]["Money"];
            verify: string[];
        };
        /** @description A text of the pack, or null when there is none */
        OptionalLocalText: components["schemas"]["LocalText"] | null;
        /**
         * @description A text of the pack in each of its languages (CY19): BCP-47 language tag to text, for example
         *     `{"bg": "Данък", "en": "Tax"}`. The languages are the pack's (`languages` of the pack header, the first being
         *     the default): every text has the default language, and only declared ones. A Bulgarian pack sends `bg` and
         *     `en`, the shape this object always had. Readers pick the person's language, else English, else the pack's
         *     default, else any (libs/jurisdiction `LocalText`).
         * @example {
         *       "bg": "Данък",
         *       "en": "Tax"
         *     }
         */
        LocalText: {
            [key: string]: string;
        };
        Option: {
            value: string;
            label: components["schemas"]["LocalText"];
            /** @description Picking it clears the others on a multi-choice question ("None of these") */
            exclusive?: boolean;
        };
        /**
         * @description A client that meets a value it does not know renders a TEXT field and sends the raw string.
         * @enum {string}
         */
        QuestionType: "SINGLE" | "MULTI" | "MONEY" | "NUMBER" | "PERCENT" | "COUNTRY" | "TEXT" | "DATE";
        /**
         * @description Condition language for "ask this when": `{eq:[key,value]}`, `{in:[key,[values]]}`,
         *     `{includes:[key,value]}`, `{answered:key}`, `{not:cond}`, `{all:[conds]}`, `{any:[conds]}`.
         *     Present on questions and outcomes in the full pack (`GET /questions`); the step's `question` and
         *     `outcome` are the pack's objects as they are, so they carry `when` too (clients ignore it).
         */
        Condition: {
            [key: string]: unknown;
        };
        Question: {
            key: string;
            block: string;
            type: components["schemas"]["QuestionType"];
            text: components["schemas"]["LocalText"];
            help?: components["schemas"]["LocalText"];
            /** @description Only SINGLE and MULTI have options (at least two) */
            options?: components["schemas"]["Option"][];
            when?: components["schemas"]["Condition"];
            /** @description Bound for MONEY, NUMBER, PERCENT */
            min?: number;
            max?: number;
            /** @description For TEXT, default 500 */
            maxLength?: number;
            placeholder?: components["schemas"]["LocalText"];
            guide?: components["schemas"]["LocalText"];
            /**
             * @description V35: the pack marks the answer as a category of personal data with its own rule. `health`: special-category
             *     data (Art. 9 GDPR) that filing-service stores and uses only with the person's `health_data` consent, and before
             *     which the client asks for it (V13, behind the flag `consent.health_data`). Absent: an ordinary answer. A client
             *     treats a value it does not know as absent.
             * @example health
             */
            dataCategory?: string;
            /**
             * @description V35, with `dataCategory`: the answers that say "none" and hold no data of the category (option values, or
             *     numbers as strings); a person who declines the consent answers the first. Absent: every answer is data of the
             *     category.
             */
            noneValues?: string[];
        };
        Block: {
            key: string;
            title: components["schemas"]["LocalText"];
            guide?: components["schemas"]["LocalText"];
        };
        Outcome: {
            key: string;
            when?: components["schemas"]["Condition"];
            needsReturn: boolean;
            /**
             * @description Why the interview stops here; the client draws one stop screen per reason (UI 4, screens 9 to 12).
             *     `noReturn`: the person need not file (then `needsReturn` is false). `notCovered`: the situation is
             *     outside what the product supports. `handoff`: supported only with an accountant. The loader refuses
             *     any other value, and a `noReturn` with `needsReturn: true` or another reason with `needsReturn: false`.
             *     A client that meets a value it does not know shows the generic stop screen.
             * @enum {string}
             */
            reason: "noReturn" | "notCovered" | "handoff";
            title: components["schemas"]["LocalText"];
            text: components["schemas"]["LocalText"];
            /** @description The rule is marked [verify]; the app adds the not-legal-advice line. */
            verify?: boolean;
        };
        RulePack: {
            taxYear: number;
            /** @example 2026.0.4 */
            version: string;
            /** @description SHA-256 (64 lower case hex characters) over the files of the year's rule pack, in name order */
            packChecksum: string;
            /** @description ISO 4217, from the pack header (pack.yaml, CY06) */
            currency: string;
            blocks: components["schemas"]["Block"][];
            questions: components["schemas"]["Question"][];
            outcomes: components["schemas"]["Outcome"][];
        };
        /**
         * @description A stored answer; its JSON type follows the question type: text (SINGLE, COUNTRY, TEXT, DATE and money as a
         *     decimal string), an integer (NUMBER, PERCENT) or an array of text (MULTI).
         */
        AnswerValue: string | number | string[];
        /** @description Answers by question key */
        AnswerMap: {
            [key: string]: components["schemas"]["AnswerValue"];
        };
        NextRequest: {
            /** @description Stored answers by question key (strings, arrays of strings, integers, decimal strings) */
            answers?: components["schemas"]["AnswerMap"];
            /** @description Question key to revisit */
            at?: string | null;
            /** @description `block` adds `page` to the step; any other value is ignored */
            view?: string | null;
        };
        CarryOverRequest: {
            /** @description The tax year the answers are of; must be the map's `from` year */
            fromYear: number;
            /** @description Last year's answers by last year's question key; JSON types as in `interview/next` */
            answers?: components["schemas"]["AnswerMap"];
        };
        CarryOverSuggestion: {
            /** @description This year's question key */
            key: string;
            /** @description The suggested answer (last year's value; only `copy` exists) */
            value?: unknown;
            /** @description Last year's question key it comes from */
            fromKey: string;
        };
        CarryOverSkip: {
            fromKey: string;
            /** @enum {string} */
            reason: "not_carried" | "not_answered" | "invalid";
            /** @description For `invalid`: the validation code of `interview/validate` */
            code?: string | null;
        };
        CarryOverResponse: {
            /**
             * @description The pack the answers come from, `<country>/<year>`
             * @example BG/2026
             */
            from: string;
            packVersion: string;
            packChecksum: string;
            suggestions: components["schemas"]["CarryOverSuggestion"][];
            skipped: components["schemas"]["CarryOverSkip"][];
        };
        ValidateRequest: {
            key: string;
            /** @description The answer; its JSON type depends on the question type */
            value?: unknown;
        };
        ValidateResponse: {
            valid: boolean;
            /** @description Present when `valid` is false */
            code?: string | null;
        };
        Progress: {
            answered: number;
            total: number;
        };
        BlockState: {
            key: string;
            title: components["schemas"]["LocalText"];
            /** @enum {string} */
            state: "done" | "current" | "todo";
            guide?: components["schemas"]["LocalText"];
        };
        InterviewStep: {
            /** @description The next question, or null when the interview is complete */
            question: components["schemas"]["Question"] | null;
            done: boolean;
            /** @description Key of the last applicable, answered question before `question` (Back target) */
            previous: string | null;
            progress: components["schemas"]["Progress"];
            blocks: components["schemas"]["BlockState"][];
            /** @description Stored answers that no longer apply because an earlier answer changed (keys the pack no longer declares are not listed) */
            obsolete: string[];
            packVersion: string;
            /** @description SHA-256 of the rule pack files, as in the computation */
            packChecksum: string;
            /** @description Question format version (1). A client that supports less shows "update the app". */
            schemaVersion: number;
            blockStart: boolean;
            /** @description Only with `view=block` while a question is shown; omitted otherwise (never null) */
            page?: components["schemas"]["BlockPage"];
            /** @description End-of-interview screen. Null while a question is shown. Serialized as null, not omitted. */
            outcome?: components["schemas"]["Outcome"] | null;
            /**
             * @description Only with `outcome`: key of the question that decided it, the last answered question (in pack order)
             *     that the outcome's `when` reads. "Change my answer" goes back to it (`?at=<key>`). Omitted without an outcome.
             */
            outcomeQuestion?: string;
        };
        /** @description Every applicable question of one block, in pack order */
        BlockPage: {
            block: string;
            questions: components["schemas"]["Question"][];
            /** @description Added by filing-service, not by tax-engine. Stored answers of the page's questions by key; keys without an answer are absent. */
            values?: components["schemas"]["AnswerMap"];
        };
        RequiredDocumentsRequest: {
            answers?: components["schemas"]["AnswerMap"];
        };
        RequiredDocument: {
            docType: string;
            required: boolean;
            /** @description How many are needed; absent or null means any number */
            count?: number | null;
            title: components["schemas"]["LocalText"];
            help: components["schemas"]["LocalText"];
            /** @description Question keys behind the requirement */
            because: string[];
            /** @description More documents than `count` may be added (employers, sold properties, donations); the app offers "add another" */
            repeatable?: boolean;
            /** @description The text field whose value names one document in a list; filing-service sends it back as `label` */
            labelField?: string;
            /** @description Document types that stand in for this one when counting what is missing (the payer's annual certificate sb_45_5 for its payment slips); absent when none */
            satisfiedBy?: string[];
            /** @description AF58. Why the return needs it, in plain words (no placeholders, no amounts); absent when the pack has none (the portal shows `help` alone) */
            why?: components["schemas"]["LocalText"];
            /** @description AF58. Where the person gets it, in plain words; absent when the pack has none */
            where?: components["schemas"]["LocalText"];
            /**
             * Format: date
             * @description AF58. The first day the document exists (the pack's due shape counted from the end of the tax year, not moved off weekends); absent when it exists at once
             */
            availableFrom?: string;
            /**
             * @description AF58. The portal's display group of the document; `other` when the pack gives none
             * @enum {string}
             */
            portalKind?: "id" | "certificate" | "contract" | "statement" | "relief" | "other";
        };
        DocumentFieldOption: {
            value: string;
            label: components["schemas"]["LocalText"];
        };
        DocumentField: {
            key: string;
            label: components["schemas"]["LocalText"];
            /** @enum {string} */
            type: "text" | "money" | "date" | "year" | "eik" | "egn" | "iban" | "checkbox" | "choice";
            required: boolean;
            /** @description Only for `choice`, the allowed values, each with a label in both languages */
            options?: components["schemas"]["DocumentFieldOption"][];
        };
        DocumentFields: {
            docType: string;
            /** @description True when document-service has a scanner template for this type */
            scanned: boolean;
            fields: components["schemas"]["DocumentField"][];
        };
        Deadline: {
            /** @description Stable key of the rule (snake_case); the deadline record's `ruleKey` */
            ruleKey: string;
            title: components["schemas"]["LocalText"];
            /** @description Catalogue service keys whose obligations bring this deadline (work-service matches its jobs on them) */
            serviceKeys: string[];
            entityKinds: ("company" | "sole_trader" | "person" | "association")[];
            /**
             * @description `2026-03` (month), `2026-Q1` (quarter) or `2026` (year)
             * @example 2026-03
             */
            period: string;
            /**
             * Format: date
             * @description Statutory date, not moved off weekends or holidays
             */
            due: string;
            /**
             * Format: date
             * @description TX02: the working day the term ends on; null when the pack has no holiday calendar
             */
            effectiveDue?: string | null;
            /** @description false: the date never moves off a weekend or holiday (the one stop shop) */
            moves?: boolean;
            /** @description true: the duty comes once, not every year */
            once?: boolean;
            /** @description true: a possibility (a discount, a correction), not a duty */
            optional?: boolean;
            /** @description All must hold for the entity to have this deadline; empty when it always has it */
            conditions?: components["schemas"]["DeadlineCondition"][];
            /** @description The article that sets the date */
            legalRef: string;
            /** @description Key of the fine in `penalties` */
            penalty: string | null;
            /** @description true: not checked against the primary source */
            verify: boolean;
        };
        /** @description One comparison with a fact of `facts` (TX02) */
        DeadlineCondition: {
            /** @description A `key` of `facts` */
            fact: string;
            /** @enum {string} */
            op: "eq" | "ne" | "lt" | "lte" | "gt" | "gte";
            /** @description `true` or `false`, a decimal amount in the pack currency, or an entity kind */
            value: string;
        };
        /** @description What a condition may ask about an entity (TX02); a closed list */
        DeadlineFact: {
            key: string;
            /** @enum {string} */
            type: "boolean" | "money" | "entity_kind";
            title: components["schemas"]["LocalText"];
            /** @description true: the answer belongs to one month or quarter, not to the year */
            perPeriod: boolean;
        };
        /** @description How a term is counted: one of `days`, `workingDays`, `months`, `dueInMonths` with `dueDay`, or `given` */
        EventTermRule: {
            /** @description Calendar days after the event */
            days?: number | null;
            workingDays?: number | null;
            months?: number | null;
            /** @description Whole months after the month of the event */
            dueInMonths?: number | null;
            /** @description Day of that month, or `last` */
            dueDay?: string | null;
            /** @description true: the entered date is itself the last day (printed in a letter) */
            given: boolean;
            /** @description true: counted back from the event */
            before: boolean;
        };
        /** @description A term that starts from an event whose date somebody enters (TX02) */
        DeadlineEvent: {
            ruleKey: string;
            title: components["schemas"]["LocalText"];
            /** @description Which date to enter */
            event: components["schemas"]["LocalText"];
            serviceKeys: string[];
            term: components["schemas"]["EventTermRule"];
            moves: boolean;
            legalRef: string;
            penalty: string | null;
            verify: boolean;
        };
        EventTerm: {
            ruleKey: string;
            /** Format: date */
            eventDate: string;
            /**
             * Format: date
             * @description Statutory last day
             */
            due: string;
            /**
             * Format: date
             * @description The working day the term ends on; null without a holiday calendar
             */
            effectiveDue: string | null;
            legalRef: string;
            /** @description Key of the fine in `penalties` */
            penalty: string | null;
            verify: boolean;
        };
        Obligation: {
            serviceKey: string;
            entityKinds: ("company" | "sole_trader" | "person" | "association")[];
            /** @description Rule keys */
            deadlines: string[];
            /** @description TX02: rule keys of `events` this service brings */
            events?: string[];
            /** @description TX02: extra conditions of a deadline when it comes from this service */
            conditions?: {
                deadline: string;
                conditions: components["schemas"]["DeadlineCondition"][];
            }[];
        };
        /** @description A decimal amount with 2 places as a string, or null when it is not known */
        OptionalMoney: string | null;
        /** @description TX03: a number to show beside a question or an obligation */
        ObligationAmountHint: {
            key: string;
            title: components["schemas"]["LocalText"];
            /**
             * @description Decimal string: money with 2 decimals, a percentage as it is
             * @example 51130.00
             * @example 19.8
             */
            value: string;
            /**
             * @description The currency code, or `percent`
             * @example EUR
             * @example percent
             */
            unit: string;
            legalRef?: string | null;
            verify: boolean;
        };
        /** @description TX03: one question of the short profile */
        ObligationQuestion: {
            /** @description The key of the answer */
            key: string;
            /**
             * @description `yes_no`: `yes` or `no`; `choice`: one option; `multi_choice`: a list of options, empty = none of them; `date`: an ISO date
             * @enum {string}
             */
            type: "yes_no" | "choice" | "multi_choice" | "date";
            text: components["schemas"]["LocalText"];
            help?: components["schemas"]["OptionalLocalText"];
            /** @description Empty for `yes_no` and `date` */
            options: {
                value: string;
                label: components["schemas"]["LocalText"];
            }[];
            /** @description Ask when one of these earlier questions was answered with one of `any`; empty = always */
            askWhen: {
                question: string;
                any: string[];
            }[];
            /** @description Left out means "no" (a date that has not come), not "not known" */
            optional: boolean;
            amounts: components["schemas"]["ObligationAmountHint"][];
        };
        ObligationQuestions: {
            taxYear: number;
            packVersion: string;
            currency: string;
            languages: string[];
            questions: components["schemas"]["ObligationQuestion"][];
        };
        PersonObligationsRequest: {
            /**
             * Format: date
             * @description The day the answer is for; decides which dates have passed and which amounts are in force
             */
            asOf: string;
            /** @description By question key: `yes` or `no`, an option, a list of options or an ISO date. Leave out what is not answered. */
            answers: {
                [key: string]: unknown;
            };
        };
        ObligationDate: {
            /** @description The `ruleKey` in `deadlines.yaml` */
            ruleKey: string;
            title: components["schemas"]["LocalText"];
            /** @description `2026`, `2026-Q1` or `2026-01`; null for a term from an event */
            period?: string | null;
            /**
             * Format: date
             * @description The statutory date
             */
            due: string;
            /**
             * Format: date
             * @description The working day it ends on
             */
            effectiveDue: string;
            /** @description `effectiveDue` is before `asOf` */
            passed: boolean;
            /** @description A discount or another possibility, not a duty */
            optional: boolean;
        };
        /** @description TX03: the fine for missing the next date, by the amounts in force on the day after it for this kind of person; null = not known */
        PersonObligationPenalty: {
            key: string;
            legalRef: string;
            min?: components["schemas"]["OptionalMoney"];
            max?: components["schemas"]["OptionalMoney"];
            repeatMin?: components["schemas"]["OptionalMoney"];
            repeatMax?: components["schemas"]["OptionalMoney"];
            /** @description As in `Penalty` */
            interest?: string | null;
            note?: components["schemas"]["OptionalLocalText"];
            verify: boolean;
        };
        /** @description TX03: one thing a person files, pays or registers */
        PersonObligation: {
            key: string;
            /**
             * @description The code of the skill filing-obligations-by-person, section 2
             * @example A1
             * @example L10
             */
            code: string;
            title: components["schemas"]["LocalText"];
            actions: ("file" | "pay" | "register")[];
            /** @enum {string} */
            authority: "nra" | "bnb" | "nsi" | "municipality" | "registry_agency" | "farm_register" | "employer";
            /** @enum {string} */
            recurrence: "once" | "month" | "quarter" | "year";
            /** @description A choice, not a duty */
            optional: boolean;
            /** @description Why it applies */
            reasons: {
                text: components["schemas"]["LocalText"];
                /** @description The questions whose answers gave the reason */
                questions: string[];
            }[];
            /** @description The first duty that has not passed, else the first possibility; null: none is left or known */
            next?: components["schemas"]["ObligationDate"] | null;
            dates: components["schemas"]["ObligationDate"][];
            /** @description The date question to answer before the dates are known */
            needsDate?: string | null;
            legalRef: string;
            note?: components["schemas"]["OptionalLocalText"];
            documents: {
                docType: string;
                title: components["schemas"]["LocalText"];
                /** @description The product has this document type (`documents.yaml`) */
                known: boolean;
                /** @description False: an open question decides whether it is needed. Documents the answers rule out are not listed */
                certain?: boolean;
            }[];
            amounts: components["schemas"]["ObligationAmountHint"][];
            penalty?: components["schemas"]["PersonObligationPenalty"] | null;
            support: {
                /**
                 * @description What the product does for it today
                 * @enum {string}
                 */
                level: "yes" | "partly" | "no";
                note?: components["schemas"]["OptionalLocalText"];
            };
            /** @description Something in it, a date included, was not checked against the primary source */
            verify: boolean;
        };
        PersonObligations: {
            taxYear: number;
            packVersion: string;
            currency: string;
            /** Format: date */
            asOf: string;
            annualReturn: {
                /**
                 * @description Never "not needed"
                 * @enum {string}
                 */
                status: "required" | "undecided" | "not_found";
                text: components["schemas"]["LocalText"];
            };
            obligations: components["schemas"]["PersonObligation"][];
            /** @description What the answers do not settle yet */
            undecided: {
                key: string;
                title: components["schemas"]["LocalText"];
                /** @description The questions to answer */
                missing: string[];
            }[];
            hints: {
                key: string;
                text: components["schemas"]["LocalText"];
            }[];
        };
        /** @description TX02: the range of a fine for a breach between two dates, for some entity kinds and one payer */
        PenaltyAmount: {
            /**
             * Format: date
             * @description First day of a breach it applies to; null: open
             */
            validFrom?: string | null;
            /**
             * Format: date
             * @description Last day; null: open
             */
            validTo?: string | null;
            /** @description null: every kind */
            entityKinds?: ("company" | "sole_trader" | "person" | "association")[] | null;
            /** @description Who pays it when it is not the entity (the manager); null: the entity */
            who?: components["schemas"]["LocalText"] | null;
            min?: components["schemas"]["OptionalMoney"];
            max?: components["schemas"]["OptionalMoney"];
            repeatMin?: components["schemas"]["OptionalMoney"];
            repeatMax?: components["schemas"]["OptionalMoney"];
            /** @description The amounts in the currency of the act, before conversion */
            convertedFrom?: null | {
                currency: string;
                min?: components["schemas"]["OptionalMoney"];
                max?: components["schemas"]["OptionalMoney"];
                repeatMin?: components["schemas"]["OptionalMoney"];
                repeatMax?: components["schemas"]["OptionalMoney"];
            };
            verify: boolean;
        };
        /**
         * @description `min`, `max` and `repeatMax` are one range on the last day of the tax year (or the first one known after it), for
         *     a reader that knows neither the payer nor the day. The fine for a late yearly return falls in the next year: read
         *     `amounts` for it.
         */
        Penalty: {
            key: string;
            legalRef: string;
            min: components["schemas"]["OptionalMoney"];
            max: components["schemas"]["OptionalMoney"];
            repeatMax: components["schemas"]["OptionalMoney"];
            /** @description The amounts as given in another currency (BGN), before conversion at 1 EUR = 1.95583 BGN */
            convertedFrom: null | {
                currency: string;
                min: components["schemas"]["OptionalMoney"];
                max: components["schemas"]["OptionalMoney"];
                repeatMax: components["schemas"]["OptionalMoney"];
            };
            /** @description The basis of late-payment interest (AF42), for example the ДОПК article; null when none */
            interest?: string | null;
            /** @description TX02: what the numbers do not say (a share of sales, per person); null when nothing */
            note?: components["schemas"]["LocalText"] | null;
            /** @description TX02: the ranges apart by day of the breach and payer; empty when only one range or none is known */
            amounts?: components["schemas"]["PenaltyAmount"][];
            verify: boolean;
        };
        Payment: {
            taxYear: number;
            /** @description ISO 4217, from the pack header (pack.yaml, CY06) */
            currency: string;
            packVersion: string;
            annualReturn: components["schemas"]["AnnualReturnPayment"];
        };
        AnnualReturnPayment: {
            payee: components["schemas"]["LocalText"];
            /** @description The account (IBAN shape); a placeholder while `verify` is true */
            iban: string;
            /** @description Payment code of the budget payment order */
            paymentCode: string;
            /**
             * Format: date
             * @description Statutory due date of the tax, not moved off weekends or holidays
             */
            due: string;
            discount: components["schemas"]["PaymentDiscount"] | null;
            refundText: components["schemas"]["LocalText"];
            /** @description true: not checked against the primary source */
            verify: boolean;
        };
        PaymentDiscount: {
            /** @description Percent of the tax to pay, a decimal string */
            rate: string;
            /** @description Most the discount can be, in the pack currency; null without a cap */
            cap: components["schemas"]["OptionalMoney"];
            /**
             * Format: date
             * @description Last day of the discount
             */
            until: string;
            condition: components["schemas"]["LocalText"];
            /** @description true: a number or the date is not checked against the primary source */
            verify: boolean;
        };
        Deadlines: {
            taxYear: number;
            /** @description ISO 4217, from the pack header (pack.yaml, CY06) */
            currency: string;
            packVersion: string;
            /** @description SHA-256 of the pack files (H02) */
            packChecksum: string;
            /** @description Always false: `due` is never moved off weekends or public holidays; the moved date is `effectiveDue` */
            nonWorkingDaysApplied: boolean;
            deadlines: components["schemas"]["Deadline"][];
            obligations: components["schemas"]["Obligation"][];
            penalties: components["schemas"]["Penalty"][];
            /** @description PV20: how long a filed yearly return may be corrected; empty when the pack says nothing */
            corrections?: components["schemas"]["CorrectionWindow"][];
            /** @description TX02: terms that start from an event; empty for a pack without them */
            events?: components["schemas"]["DeadlineEvent"][];
            /** @description TX02: the closed list of facts the conditions ask */
            facts?: components["schemas"]["DeadlineFact"][];
            /** @description TX02: the working-day calendar of `effectiveDue`; null for a pack without one */
            holidays?: components["schemas"]["HolidayCalendar"] | null;
        };
        HolidayCalendar: {
            /** @description The article that names the holidays */
            legalRef: string;
            /** @description The article that moves a term to the next working day */
            shiftRef: string;
            verify: boolean;
        };
        /**
         * @description PV20 `[verify deadline]`. Until `filingDeadline` a new full return replaces the filed one; until
         *     `correctionLimit` one correction is allowed; after that only the NRA's correction procedure. Statutory dates,
         *     not moved off weekends or holidays. filing-service reads it for the notice on a corrective return.
         */
        CorrectionWindow: {
            /** @example annual_personal_return */
            returnRule: string;
            /** @example 2026 */
            period: string;
            /** Format: date */
            filingDeadline: string;
            /** Format: date */
            correctionLimit: string;
            legalRef: string;
            verify: boolean;
        };
        /**
         * @description Amounts by printed ledger column (`"11": "100.00"`), decimal strings with at most 2 places, in the pack's currency.
         *     A column left out is 0.00. The columns of each ledger are in `vat/layout`.
         * @example {
         *       "11": "100.00",
         *       "12": "20.00"
         *     }
         */
        VatAmounts: {
            [key: string]: string;
        };
        /** @description One row of the sales or the purchase ledger; names and identifiers can be personal data and are never logged */
        VatLedgerRow: {
            /** @description Serial number in the ledger, from 1, step 1, over all branches; 0 in a proposal (not placed yet) */
            number: number;
            /** @description The caller's own id of the row, returned as `rowRef` in the findings; not written to the files */
            ref?: string | null;
            /** @description Null or 0 is the head office */
            branch?: number | null;
            /**
             * @description Two-digit code of `vat/layout` `documentTypes`
             * @example 01
             */
            documentType: string;
            documentNumber: string;
            /** Format: date */
            documentDate: string | null;
            /** @description VAT number when registered for VAT, else the identifier */
            partnerId?: string | null;
            partnerName?: string | null;
            /** @description What was supplied or bought */
            subject?: string | null;
            /** @description Code of column 8а (`vat/layout` `operationKinds`) */
            operationKind?: string | null;
            amounts: components["schemas"]["VatAmounts"];
            /**
             * Format: date
             * @description Only for the check of the issue time; not in the files
             */
            taxEventDate?: string | null;
            /** @description Code of `vat/layout` `expenseKinds`, only for the check of the credit; not in the files */
            expenseKind?: string | null;
        };
        /** @description The person who files (personal data, never logged); needed for VIES and for field 00-04 */
        VatDeclarant: {
            name: string;
            /** @description Personal or service number */
            identifier?: string | null;
            /** @enum {string|null} */
            capacity?: "AUTHORISED" | "REPRESENTATIVE" | null;
            town?: string | null;
            postCode?: string | null;
            address?: string | null;
        };
        VatBranch: {
            number: number;
            name?: string | null;
        };
        /** @description The registered person the month is for */
        VatRegistrant: {
            /** @example BG000000000 */
            vatNumber: string;
            /** @description Company number */
            identifier?: string | null;
            name: string;
            /** @description Needed for VIES */
            address?: string | null;
            declarant?: components["schemas"]["VatDeclarant"] | null;
            /** @description Known branches; when given, a row of another branch is a finding */
            branches?: components["schemas"]["VatBranch"][];
            /** @description Partial credit coefficient of the year, 0.00 to 1.00 (cell 33); null when there is no partial credit */
            coefficient?: string | null;
            /** @description Code of `vat/layout` `registrationKinds`; null means the full registration */
            registrationKind?: string | null;
            /** Format: date */
            registeredFrom?: string | null;
            /** Format: date */
            registeredTo?: string | null;
            /**
             * @description The client has the right to cash accounting in this month
             * @default false
             */
            cashAccounting: boolean;
        };
        VatViesRow: {
            number: number;
            /** @description With the member-state prefix */
            partnerVatNumber: string;
            goods: string;
            triangular: string;
            services: string;
            /** @description `YYYY-MM`, only when other than the declared one */
            period?: string | null;
        };
        /** @description One movement of call-off stock (section Г of the VIES declaration) */
        VatCallOffRow: {
            number: number;
            partnerVatNumber: string;
            /** @description 1 sent, 2 returned or wrong number corrected, 3 partner replaced */
            operation: number;
            replacedVatNumber?: string | null;
            /** @description `YYYY-MM` */
            period?: string | null;
        };
        /** @description VAT to recover of one month's return that is still open */
        VatOpenCredit: {
            /**
             * @description The month of the return it arose in, `YYYY-MM`
             * @example 2026-01
             */
            period: string;
            /** @description Decimal with at most 2 places, as text */
            amount: string;
        };
        VatReturnOptions: {
            /**
             * @description VAT to recover from earlier months that is still open, when its month is not known; the month before is then assumed, with a finding
             * @default 0.00
             */
            carriedCredit: string;
            /**
             * @description The same by month, each earlier month once; when it is not empty `carriedCredit` is not read. A credit is deducted
             *     in the next two returns only (ЗДДС чл. 92, ал. 1): what is left with the second one is proposed in cell 80, and an
             *     older credit is not deducted.
             */
            openCredits?: components["schemas"]["VatOpenCredit"][];
            /**
             * @description Cells a person enters (`entered: true` in `vat/layout`: 70, 71, 80, 81, 82). Left out: 70 is the credit that
             *     may still be deducted up to cell 50, 71 is 50 less 70, 80 is what is left of a credit in its last month, and no
             *     other refund is asked for (81, 82 are 0.00).
             * @example {
             *       "70": "40.00",
             *       "81": "0.00"
             *     }
             */
            enteredCells?: {
                [key: string]: string;
            };
            /**
             * @description A return of this month was accepted; `period.valid` then says that this is a correction
             * @default false
             */
            alreadyFiled: boolean;
        };
        /** @description A document of an earlier month (up to 12 back), for the checks on duplicates and on the own number series */
        VatEarlierDocument: {
            ledger: components["schemas"]["VatLedgerName"];
            documentType: string;
            documentNumber: string;
            partnerId?: string | null;
        };
        /** @enum {string} */
        VatLedgerName: "SALES" | "PURCHASES";
        VatReturnInput: {
            /** @example 2026-03 */
            period: string;
            /**
             * Format: date
             * @description Today, as the caller sees it (the engine reads no clock); null leaves out the check that the month is over
             */
            asOf?: string | null;
            registrant: components["schemas"]["VatRegistrant"];
            sales: components["schemas"]["VatLedgerRow"][];
            purchases: components["schemas"]["VatLedgerRow"][];
            /** @description Null derives the lines from the sales ledger, one per partner; a list replaces them (for a line of another month) */
            vies?: components["schemas"]["VatViesRow"][] | null;
            callOff?: components["schemas"]["VatCallOffRow"][];
            options?: components["schemas"]["VatReturnOptions"];
            earlierDocuments?: components["schemas"]["VatEarlierDocument"][];
        };
        /** @description One broken rule. Never carries a name, an identifier or an amount */
        VatFinding: {
            /**
             * @description Stable rule code (`rules` in `vat/layout`)
             * @example row.same_sign
             */
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            ledger: components["schemas"]["VatLedgerName"] | null;
            /** @description `number` of the row; in a file that was read, of its record */
            row: number | null;
            rowRef: string | null;
            /** @description Printed column of the ledger */
            column: string | null;
            /** @description Cell of the return */
            cell: string | null;
            /** @description File name, for findings about a file */
            file: string | null;
            text: components["schemas"]["LocalText"];
            legalRef: string | null;
        };
        /** @description One term of a cell's sum - a ledger column, or another cell with its sign or factor */
        VatCellPart: {
            ledger: components["schemas"]["VatLedgerName"] | null;
            column: string | null;
            cell: string | null;
            /** @enum {integer} */
            sign: 1 | -1;
            /** @description Cell the amount is multiplied by (33 in cell 40) */
            factorCell: string | null;
            amount: components["schemas"]["Money"];
        };
        VatCell: {
            /** @example 01 */
            cell: string;
            /**
             * @description Field code of the file
             * @example 01-01
             */
            field: string;
            name: components["schemas"]["LocalText"];
            amount: components["schemas"]["Money"];
            /** @description true: a person's choice (70 to 82) or the coefficient, not a sum */
            entered: boolean;
            explanation: components["schemas"]["LocalText"];
            parts: components["schemas"]["VatCellPart"][];
            verify: boolean;
        };
        VatLedgerTotals: {
            /** @description Records of the ledger file (fields 00-05 and 00-06) */
            rows: number;
            /** @description Sum of every amount column over all rows */
            columns: components["schemas"]["VatAmounts"];
            /** @description The same without the document types that stay out of the return */
            returnColumns: components["schemas"]["VatAmounts"];
        };
        VatVies: {
            /** @description This month needs a VIES declaration */
            required: boolean;
            /** @description The lines come from the sales ledger */
            derived: boolean;
            rows: components["schemas"]["VatViesRow"][];
            callOff: components["schemas"]["VatCallOffRow"][];
            goods: components["schemas"]["Money"];
            triangular: components["schemas"]["Money"];
            services: components["schemas"]["Money"];
            total: components["schemas"]["Money"];
        };
        VatResult: {
            /**
             * @description TO_PAY: money goes to the authority; TO_REFUND: a refund cell is filled; CARRIED_OVER: a credit stays open; else NOTHING_DUE
             * @enum {string}
             */
            outcome: "TO_PAY" | "TO_REFUND" | "CARRIED_OVER" | "NOTHING_DUE";
            /** @description Cell 50 */
            toPay: components["schemas"]["Money"];
            /** @description Cell 60, as a positive amount */
            toRecover: components["schemas"]["Money"];
            /** @description Cell 70 */
            coveredByCredit: components["schemas"]["Money"];
            /** @description Cell 71 */
            payable: components["schemas"]["Money"];
            /** @description 80 + 81 + 82 */
            refundRequested: components["schemas"]["Money"];
            carriedBefore: components["schemas"]["Money"];
            /** @description Open credit after this month: before − 70 + 60 − refund */
            carriedAfter: components["schemas"]["Money"];
            /** @description The same by month of origin, for `options.openCredits` of the next month */
            openCredits?: components["schemas"]["VatOpenCredit"][];
        };
        /** @description Something the pack holds unconfirmed, or a check the engine cannot make from this input */
        VatNote: {
            key: string;
            text: components["schemas"]["LocalText"];
        };
        VatReturn: {
            period: string;
            currency: string;
            packVersion: string;
            packChecksum: string;
            /** @description At least one finding is BLOCKS_FILING */
            blocked: boolean;
            /** @description Every cell, in the order of the form */
            cells: components["schemas"]["VatCell"][];
            sales: components["schemas"]["VatLedgerTotals"];
            purchases: components["schemas"]["VatLedgerTotals"];
            vies: components["schemas"]["VatVies"];
            result: components["schemas"]["VatResult"];
            findings: components["schemas"]["VatFinding"][];
            /** @description Rules used here that were not confirmed in a primary source */
            verify: components["schemas"]["VatNote"][];
            /** @description Rules of the monthly check that need data this call does not carry */
            notChecked: components["schemas"]["VatNote"][];
        };
        VatFile: {
            /** @example DEKLAR.TXT */
            name: string;
            records: number;
            sizeBytes: number;
            sha256: string;
            /** @description The bytes of the file (cp-1251) */
            contentBase64: string;
        };
        VatFiles: {
            period: string;
            packVersion: string;
            packChecksum: string;
            files: components["schemas"]["VatFile"][];
            /** @description Warnings only */
            findings: components["schemas"]["VatFinding"][];
        };
        /** @description Problem details of `vat_return_blocked` with every finding of the month */
        VatBlockedProblem: {
            type: string;
            title: string;
            status: number;
            /** @enum {string} */
            code: "vat_return_blocked";
            detail?: string;
            requestId?: string;
            findings: components["schemas"]["VatFinding"][];
        };
        VatSourceFile: {
            /** @description One of the four names; case does not matter */
            name: string;
            contentBase64: string;
        };
        VatReadRequest: {
            files: components["schemas"]["VatSourceFile"][];
        };
        VatReadResult: {
            /** @description `YYYY-MM` of the package; null when no file names one */
            period: string | null;
            /** @description Currency of the amounts: that of the period, from the pack */
            currency: string;
            vatNumber: string | null;
            registrantName: string | null;
            /** @description Personal data */
            declarantName: string | null;
            sales: components["schemas"]["VatLedgerRow"][];
            purchases: components["schemas"]["VatLedgerRow"][];
            vies: components["schemas"]["VatViesRow"][];
            callOff: components["schemas"]["VatCallOffRow"][];
            /** @description Cells of `DEKLAR.TXT` as declared; empty without that file */
            declaredCells: {
                [key: string]: components["schemas"]["Money"];
            };
            findings: components["schemas"]["VatFinding"][];
        };
        VatPartner: {
            /** @description ISO 3166-1 alpha-2; null when not known (a person decides) */
            country: string | null;
            /** @description Filled when the partner is registered for VAT */
            vatNumber?: string | null;
            identifier?: string | null;
            name?: string | null;
        };
        VatPostingLine: {
            /** @description Percent as printed (`20`, `9`, `0`); null: no rate on the document */
            rate?: string | null;
            base: string;
            /** @description As printed; null: none */
            vat?: string | null;
            /** @description Code of `vat/layout` `noVatReasons` */
            noVatReason?: string | null;
        };
        VatPostingRequest: {
            /** @enum {string} */
            kind: "INVOICE" | "DEBIT_NOTE" | "CREDIT_NOTE" | "PROTOCOL" | "CUSTOMS_DECLARATION" | "SALES_REPORT" | "OSS_REPORT";
            /**
             * @description Our side
             * @enum {string}
             */
            side: "SELLER" | "BUYER";
            documentNumber: string;
            /** Format: date */
            documentDate: string;
            /** Format: date */
            taxEventDate?: string | null;
            partner: components["schemas"]["VatPartner"];
            subject?: string | null;
            /**
             * @description Needed for a partner abroad
             * @enum {string|null}
             */
            supply?: "GOODS" | "SERVICES" | null;
            /**
             * @description A protocol for private use
             * @default false
             */
            privateUse: boolean;
            operationKind?: string | null;
            /**
             * @description The credit decision of a purchase; null: proposed as FULL and marked for a person
             * @enum {string|null}
             */
            credit?: "FULL" | "PARTIAL" | "NONE" | null;
            /** @description Code of `vat/layout` `expenseKinds` */
            expenseKind?: string | null;
            lines: components["schemas"]["VatPostingLine"][];
            /** @description Number of our protocol for a reverse-charge purchase */
            protocolNumber?: string | null;
            /** Format: date */
            protocolDate?: string | null;
        };
        VatPosting: {
            ledger: components["schemas"]["VatLedgerName"];
            row: components["schemas"]["VatLedgerRow"];
            /** @description `YYYY-MM` the row belongs to by the document's dates; a purchase may go in one of the next 12 months */
            period: string | null;
            /** @description Keys of the pack rules used, one per kind of line */
            rules: string[];
            reasons: components["schemas"]["LocalText"][];
            legalRefs: string[];
            /** @description true: the pack marks this treatment as not confirmed by an accountant or a primary source */
            verify: boolean;
        };
        VatPostingProposal: {
            currency: string;
            packVersion: string;
            packChecksum: string;
            postings: components["schemas"]["VatPosting"][];
            /** @description We must issue a protocol (type 09) for this document */
            protocolRequired: boolean;
            needsPerson: boolean;
            personReasons: components["schemas"]["VatNote"][];
        };
        /** @description A code with its name */
        VatCode: {
            code: string;
            name: components["schemas"]["LocalText"];
            verify: boolean;
        };
        VatColumn: {
            /** @description Printed column (`8а` has a Cyrillic letter) */
            column: string;
            /** @example 02-11 */
            field: string;
            name: components["schemas"]["LocalText"];
            /** @description true: a key of `amounts` */
            amount: boolean;
            /** @description Return cell the column goes into */
            cell: string | null;
            /** @description Total column of the same row this one is part of */
            inTotalOf: string | null;
            verify: boolean;
        };
        VatDocumentType: {
            code: string;
            name: components["schemas"]["LocalText"];
            /** @description Where the type may stand */
            ledgers: components["schemas"]["VatLedgerName"][];
            /** @description Where its rows count in the return */
            returnLedgers: components["schemas"]["VatLedgerName"][];
            /** @description Last month (`YYYY-MM`) it was used in; null: in use */
            until: string | null;
            verify: boolean;
        };
        VatOperationKind: {
            code: string;
            name: components["schemas"]["LocalText"];
            ledgers: components["schemas"]["VatLedgerName"][];
            until: string | null;
            verify: boolean;
        };
        VatCellLayout: {
            cell: string;
            field: string;
            name: components["schemas"]["LocalText"];
            entered: boolean;
            explanation: components["schemas"]["LocalText"];
            verify: boolean;
        };
        VatRate: {
            /** @description Percent */
            rate: string;
            name: components["schemas"]["LocalText"];
            legalRef: string;
        };
        VatRule: {
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            text: components["schemas"]["LocalText"];
            legalRef: string | null;
        };
        VatLayout: {
            taxYear: number;
            currency: string;
            packVersion: string;
            packChecksum: string;
            /** @description First month these rules are for */
            firstPeriod: string;
            /** @description Last month the ledgers exist for (2028-06) */
            lastPeriod: string;
            sales: components["schemas"]["VatColumn"][];
            purchases: components["schemas"]["VatColumn"][];
            documentTypes: components["schemas"]["VatDocumentType"][];
            operationKinds: components["schemas"]["VatOperationKind"][];
            cells: components["schemas"]["VatCellLayout"][];
            rates: components["schemas"]["VatRate"][];
            registrationKinds: components["schemas"]["VatCode"][];
            /** @description Kinds of purchase that give no credit unless an exception is stated */
            expenseKinds: components["schemas"]["VatCode"][];
            noVatReasons: components["schemas"]["VatCode"][];
            rules: components["schemas"]["VatRule"][];
            verify: components["schemas"]["VatNote"][];
        };
        /** @description The contract a month is computed for */
        PayrollContract: {
            /**
             * @description Field 12 of declaration 1 (`insuredKinds` of the layout)
             * @example 01
             */
            insuredKind: string;
            /**
             * @description Born before 1 January 1960, or after 31 December 1959
             * @enum {string}
             */
            birthGroup: "BEFORE_1960" | "AFTER_1959";
            /**
             * @description Labour category
             * @default 3
             */
            category: number;
            /** @description Row of the minimum insurable incomes (`floors`), 99 where none applies */
            floorRow?: number | null;
            /** @description Profession group 1 to 9 */
            professionGroup?: number | null;
            /** @description Two-digit code of the main activity (`activities`) */
            accidentActivity?: string | null;
            /** @description Decimal with at most 2 places, as text */
            statutoryDailyHours?: string;
            /** @description Decimal with at most 2 places, as text */
            agreedDailyHours?: string;
            /** Format: date */
            startedOn?: string | null;
            /** Format: date */
            endedOn?: string | null;
            /** @description The main employment contract; true when left out */
            main?: boolean;
            /** @description Specialised enterprise of people with disabilities: half of the minimum insurable income */
            disabilityEnterprise?: boolean;
        };
        /** @description Service for the seniority supplement */
        PayrollSeniority: {
            fullYears: number;
            /** @description Percent for each year; the legal minimum when left out */
            percentPerYear?: string | null;
        };
        /** @description One more amount of the month */
        PayrollItem: {
            /**
             * @description `payItems` of the layout
             * @example BONUS
             */
            kind: string;
            /** @description Decimal with at most 2 places, as text */
            amount: string;
        };
        /** @description Working days not worked; one entry for each leave or sick note */
        PayrollAbsence: {
            /**
             * @description `absences` of the layout
             * @example PAID_LEAVE
             */
            kind: string;
            days: number;
            /** @description The sick note continues an earlier one */
            continuation?: boolean;
            /** @description Health insurance is paid on another ground */
            insuredElsewhere?: boolean;
            /** @description Average daily pay of a leave, or what the employer pays for a sick day */
            dailyPay?: string | null;
        };
        /** @description An amount kept from the net pay */
        PayrollDeduction: {
            /**
             * @description `deductions` of the layout
             * @example ADVANCE
             */
            kind: string;
            /** @description Decimal with at most 2 places, as text */
            amount: string;
            /** @description The worker agreed in writing */
            consent?: boolean;
        };
        /** @description What the month is compared with; a part left out is not checked */
        PayrollComparison: {
            /** @description Decimal with at most 2 places, as text */
            previousGross?: string | null;
            changeExplained?: boolean;
            /** @description Decimal with at most 2 places, as text */
            sheetNet?: string | null;
            /** @description Decimal with at most 2 places, as text */
            garnishmentLimit?: string | null;
            leaveBalance?: number | null;
            /** @description Unpaid leave earlier in the year, in working days */
            unpaidDaysBefore?: number;
        };
        /** @description One person, one contract, one month */
        PayrollInput: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            period: string;
            contract: components["schemas"]["PayrollContract"];
            /**
             * @description Agreed basic pay of a full month
             * @example 1500.00
             */
            basicPay: string;
            seniority?: components["schemas"]["PayrollSeniority"] | null;
            items?: components["schemas"]["PayrollItem"][];
            absences?: components["schemas"]["PayrollAbsence"][];
            deductions?: components["schemas"]["PayrollDeduction"][];
            /** @description Left out: the working days of the contract less the absences */
            daysWorked?: number | null;
            /** @description Decimal with at most 2 places, as text */
            earlierInsurable?: string;
            /** @description 50 percent or more reduced working capacity; gives a warning, the monthly relief is not applied */
            reducedCapacity?: boolean;
            comparison?: components["schemas"]["PayrollComparison"];
        };
        /** @description One payment without an employment contract */
        CivilContractInput: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            period: string;
            /**
             * @description `civilKinds` of the layout
             * @example 307
             */
            kind: string;
            /** @description Decimal with at most 2 places, as text */
            amount: string;
            /**
             * @description Born before 1 January 1960, or after 31 December 1959
             * @enum {string}
             */
            birthGroup: "BEFORE_1960" | "AFTER_1959";
            insuredElsewhere?: boolean;
            pensioner?: boolean;
            pensionByChoice?: boolean;
            /** @description Declared to the payer; nothing is withheld */
            selfInsured?: boolean;
            withholdInFourthQuarter?: boolean;
            /** @description Decimal with at most 2 places, as text */
            earlierInsurable?: string;
            /** @description 50 percent or more reduced working capacity; gives a warning when tax is withheld, which may not be due yet */
            reducedCapacity?: boolean;
        };
        /** @description One broken rule. Never carries a name, an identifier or an amount */
        PayrollFinding: {
            /**
             * @description `rules` of the layout
             * @example D1-06
             */
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            /** @description `ref` of the entry */
            ref: string | null;
            /** @description Field of a declaration */
            field: string | null;
            /** @description Column of declaration 6, from 1 */
            column: number | null;
            text: components["schemas"]["LocalText"];
            legalRef: string | null;
        };
        /** @description An unconfirmed rule that was used, or a check that was not made */
        PayrollNote: {
            key: string;
            text: components["schemas"]["LocalText"];
        };
        /** @description Days of the month */
        PayrollDays: {
            /** @description By the calendar */
            working: number;
            /** @description Inside the contract */
            contract: number;
            worked: number;
            /** @description With contributions */
            insured: number;
        };
        /** @description One amount of pay with how it was made */
        PayrollLine: {
            /** @description `BASIC`, `SENIORITY`, a pay item or an absence */
            kind: string;
            name: components["schemas"]["LocalText"];
            days: number | null;
            base: components["schemas"]["Money"] | null;
            percent: string | null;
            amount: components["schemas"]["Money"];
            insurable: boolean;
            taxable: boolean;
            /** @description False for a benefit in kind */
            paid: boolean;
            explanation: components["schemas"]["LocalText"] | null;
            legalRef: string | null;
        };
        /** @description One kind of contribution for both payers, each rounded on its own */
        PayrollContribution: {
            /** @enum {string} */
            kind: "SOCIAL" | "ACCIDENT" | "TEACHERS" | "UNIVERSAL" | "PROFESSIONAL" | "HEALTH" | "HEALTH_BENEFIT" | "HEALTH_UNPAID";
            name: components["schemas"]["LocalText"];
            base: components["schemas"]["Money"];
            /**
             * @description Percent as decimal text without zeros at the end
             * @example 8.38
             */
            employerPercent: string;
            /**
             * @description Percent as decimal text without zeros at the end
             * @example 8.38
             */
            employeePercent: string;
            employer: components["schemas"]["Money"];
            employee: components["schemas"]["Money"];
            explanation: components["schemas"]["LocalText"];
            legalRef: string | null;
        };
        /** @description The insurable income: the pay without `outsideFloor` raised to the floor, `outsideFloor` on top, cut to what is left of the cap */
        PayrollInsurable: {
            pay: components["schemas"]["Money"];
            /** @description The part of `pay` that does not count towards the minimum: social expenses */
            outsideFloor?: components["schemas"]["Money"];
            /** @description Null when the pack has none for this row and group */
            floorFullMonth: components["schemas"]["Money"] | null;
            /** @description For the hours and days of the person */
            floor: components["schemas"]["Money"];
            cap: components["schemas"]["Money"];
            capLeft: components["schemas"]["Money"];
            amount: components["schemas"]["Money"];
            /** @enum {string} */
            reason: "PAY" | "FLOOR" | "CAP" | "NONE";
        };
        /** @description The income tax; `withheld` is 0.00 when the payer does not withhold it */
        PayrollTax: {
            taxable: components["schemas"]["Money"];
            contributions: components["schemas"]["Money"];
            relief: components["schemas"]["Money"];
            base: components["schemas"]["Money"];
            /**
             * @description Percent as decimal text without zeros at the end
             * @example 8.38
             */
            percent: string;
            amount: components["schemas"]["Money"];
            withheld: components["schemas"]["Money"];
            explanation: components["schemas"]["LocalText"];
            legalRef: string | null;
        };
        /** @description net = gross + nonTaxable - employeeContributions - tax - deductions */
        PayrollTotals: {
            gross: components["schemas"]["Money"];
            nonTaxable: components["schemas"]["Money"];
            employeeContributions: components["schemas"]["Money"];
            tax: components["schemas"]["Money"];
            deductions: components["schemas"]["Money"];
            net: components["schemas"]["Money"];
            employerContributions: components["schemas"]["Money"];
            employerCost: components["schemas"]["Money"];
        };
        /** @description A computed month */
        PayrollResult: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            period: string;
            currency: string;
            packVersion: string;
            packChecksum: string;
            /** @description A finding blocks filing */
            blocked: boolean;
            days: components["schemas"]["PayrollDays"];
            lines: components["schemas"]["PayrollLine"][];
            insurable: components["schemas"]["PayrollInsurable"];
            contributions: components["schemas"]["PayrollContribution"][];
            tax: components["schemas"]["PayrollTax"];
            totals: components["schemas"]["PayrollTotals"];
            findings: components["schemas"]["PayrollFinding"][];
            verify: components["schemas"]["PayrollNote"][];
            notChecked: components["schemas"]["PayrollNote"][];
        };
        /** @description The payment: `base` is the income less the statutory expenses */
        CivilContractComputed: {
            income: components["schemas"]["Money"];
            /**
             * @description Percent as decimal text without zeros at the end
             * @example 8.38
             */
            expensePercent: string;
            expenses: components["schemas"]["Money"];
            base: components["schemas"]["Money"];
            /** @enum {string} */
            insurance: "INSURED" | "BELOW_MINIMUM_WAGE" | "SELF_INSURED" | "CAP_REACHED";
            insurable: components["schemas"]["Money"];
            contributions: components["schemas"]["PayrollContribution"][];
            tax: components["schemas"]["PayrollTax"];
            employeeContributions: components["schemas"]["Money"];
            payerContributions: components["schemas"]["Money"];
            paidOut: components["schemas"]["Money"];
            payerCost: components["schemas"]["Money"];
            /** @description What a person has to decide or check */
            findings?: components["schemas"]["PayrollFinding"][];
        };
        /** @description A computed payment without an employment contract */
        CivilContractResult: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            period: string;
            currency: string;
            packVersion: string;
            packChecksum: string;
            result: components["schemas"]["CivilContractComputed"];
            verify: components["schemas"]["PayrollNote"][];
            notChecked: components["schemas"]["PayrollNote"][];
        };
        /** @description The liable person */
        PayrollEmployer: {
            identifier: string;
            /** @description The guarantee fund covers the employer: field 29 is filled */
            guaranteeFund?: boolean;
        };
        /** @description The insured person as declaration 1 names them (personal data) */
        PayrollPerson: {
            identifier: string;
            /**
             * @description Field 5.1: 0 personal number, 2 number of a foreigner or issued by the tax authority
             * @enum {string}
             */
            identifierCode: "0" | "2";
            lastName: string;
            initials: string;
        };
        /** @description Averaged working time (field 13) */
        PayrollAveraging: {
            months: number;
            /** @description Which month of the period this is */
            order: number;
        };
        /** @description The dates of the contract in the employment register */
        PayrollRegister: {
            /** Format: date */
            startedOn?: string | null;
            /** Format: date */
            endedOn?: string | null;
        };
        /** @description One declaration 1: a person, a ground, a month. Exactly one of `payroll` and `civil` */
        PayrollEntry: {
            /** @description The caller's id, returned in rows and findings; once per call */
            ref: string;
            person: components["schemas"]["PayrollPerson"];
            payroll?: components["schemas"]["PayrollInput"] | null;
            civil?: components["schemas"]["CivilContractInput"] | null;
            /** @description Field 1: К corrects, З deletes */
            correction?: string | null;
            /** @description Fields as the tax authority has them; without them a correction is not compared */
            accepted?: {
                [key: string]: string;
            } | null;
            /** @description Fields of another program, checked instead of the built ones */
            row?: {
                [key: string]: string;
            } | null;
            /** @description Field 12.2, 4 digits */
            personActivity?: string | null;
            averaging?: components["schemas"]["PayrollAveraging"] | null;
            hoursWorked?: number | null;
            overtimeHours?: number | null;
            /** @description Days of work under a civil contract */
            civilDays?: number | null;
            /** Format: date */
            latePaidOn?: string | null;
            register?: components["schemas"]["PayrollRegister"] | null;
        };
        /** @description Tax withheld by the date of the final payment in the month */
        PayrollTaxPaid: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            month: string;
            /** @description Decimal with at most 2 places, as text */
            withheld: string;
            /** @description Decimal with at most 2 places, as text */
            advance?: string;
        };
        /** @description A column of declaration 6 */
        Declaration6Column: {
            /** @description Field 8 (`paymentKinds` of the layout) */
            paymentKind: string;
            /** @description Field 9, `YYYY-MM` */
            period: string;
            /** @description Amount by field 10 to 17; a field left out is 0.00 */
            amounts: {
                [key: string]: string;
            };
            /**
             * Format: date
             * @description Field 18
             */
            date: string;
            /** @description Field 7: К, only to lower */
            correction?: string | null;
            /** @description The amounts filed before, for a correction */
            accepted?: {
                [key: string]: string;
            } | null;
        };
        /** @description A payment order to compare with declaration 6 */
        PayrollPaymentOrder: {
            /** @enum {string} */
            account: "SOCIAL" | "PENSION_FUNDS" | "HEALTH" | "TAX";
            /** @description Decimal with at most 2 places, as text */
            amount: string;
            identifier: string;
        };
        /** @description The totals of the client's payroll sheet; `gross` is the taxable pay */
        PayrollSheetTotals: {
            /** @description Decimal with at most 2 places, as text */
            gross: string;
            /** @description Decimal with at most 2 places, as text */
            employeeContributions: string;
            /** @description Decimal with at most 2 places, as text */
            tax: string;
            /** @description Decimal with at most 2 places, as text */
            net: string;
            /** @description Decimal with at most 2 places, as text */
            employerContributions: string;
        };
        /** @description The month of an employer */
        PayrollDeclarationsInput: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            period: string;
            employer: components["schemas"]["PayrollEmployer"];
            entries: components["schemas"]["PayrollEntry"][];
            /** @description `ref` of every contract active in the month, for D1-18 */
            activeContracts?: string[] | null;
            /** @description Month the pay was accrued or paid; the same month when left out */
            paidIn?: string | null;
            notAccrued?: boolean;
            /** @description Left out, the tax counts as withheld in the month of payment and a warning says so */
            taxPaid?: components["schemas"]["PayrollTaxPaid"][] | null;
            sheet?: components["schemas"]["PayrollSheetTotals"] | null;
            /** @description Columns of another program, checked instead of the built ones */
            declaration6?: components["schemas"]["Declaration6Column"][] | null;
            /** Format: date */
            filedOn?: string | null;
            paymentOrders?: components["schemas"]["PayrollPaymentOrder"][] | null;
        };
        /** @description The fields of one declaration 1 by number, in the order of the form; an empty field is left out */
        Declaration1Row: {
            ref: string;
            /** @description Keys as in the layout (`declaration1`); 16.A and 31a stand for 16.А and 31а */
            fields: {
                [key: string]: string;
            };
        };
        /** @description What one account of the tax authority is owed. The product never starts a payment */
        PayrollAccountSum: {
            /** @enum {string} */
            account: "SOCIAL" | "PENSION_FUNDS" | "HEALTH" | "TAX";
            amount: components["schemas"]["Money"];
        };
        /** @description Declarations 1 and 6 as data */
        PayrollDeclarations: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            period: string;
            currency: string;
            packVersion: string;
            packChecksum: string;
            blocked: boolean;
            declaration1: components["schemas"]["Declaration1Row"][];
            declaration6: components["schemas"]["Declaration6Column"][];
            accounts: components["schemas"]["PayrollAccountSum"][];
            /** @constant */
            fileAvailable: false;
            fileNote: components["schemas"]["LocalText"];
            findings: components["schemas"]["PayrollFinding"][];
            verify: components["schemas"]["PayrollNote"][];
            notChecked: components["schemas"]["PayrollNote"][];
        };
        /** @description Amounts of a run of months, both ends included */
        PayrollPeriod: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            from: string;
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            to: string;
            cap: components["schemas"]["Money"];
            selfInsuredMinimum: components["schemas"]["Money"];
            minimumWage: components["schemas"]["Money"];
            minimumHourlyWage: components["schemas"]["Money"];
            foodVoucherTaxFree: components["schemas"]["Money"];
            legalRef: string;
        };
        /** @description Working days of a month */
        PayrollMonth: {
            /**
             * @description `YYYY-MM`
             * @example 2026-11
             */
            month: string;
            workingDays: number;
        };
        /** @description A day off besides the weekends */
        PayrollDayOff: {
            /** Format: date */
            date: string;
            name: components["schemas"]["LocalText"];
            substitute: boolean;
            verify: boolean;
        };
        /** @description The rate of one fund for the people it fits; null fits everyone */
        PayrollRate: {
            kind: string;
            fund: string;
            /** @enum {string} */
            group: "EMPLOYEE" | "STATE" | "CIVIL";
            from: string | null;
            to: string | null;
            /** @enum {string|null} */
            birthGroup: "BEFORE_1960" | "AFTER_1959" | null;
            categories: number[] | null;
            insuredKinds: string[] | null;
            /**
             * @description Percent as decimal text without zeros at the end
             * @example 8.38
             */
            employerPercent: string;
            /**
             * @description Percent as decimal text without zeros at the end
             * @example 8.38
             */
            employeePercent: string;
            legalRef: string;
        };
        /** @description A kind of insured */
        PayrollInsuredKind: {
            code: string;
            name: components["schemas"]["LocalText"];
            /** @description False: the pack has no rates for it */
            computed: boolean;
            /** @description Fields 12.1 to 12.3 are filled */
            floor: boolean;
            category: number | null;
        };
        /** @description A row of the minimum insurable incomes */
        PayrollFloor: {
            row: number;
            codes: string | null;
            name: components["schemas"]["LocalText"];
            /** @description By first month, the values of groups 1 to 9; null where the table has none */
            values: {
                [key: string]: (string | null)[];
            };
        };
        /** @description An activity with its accident fund rate */
        PayrollActivity: {
            code: string;
            name: components["schemas"]["LocalText"];
            /** @description Percent by first month */
            percents: {
                [key: string]: string;
            };
        };
        /** @description A code with its name */
        PayrollCode: {
            code: string;
            name: components["schemas"]["LocalText"];
            legalRef: string | null;
            verify: boolean;
        };
        /** @description A field of a declaration */
        PayrollField: {
            field: string;
            name: components["schemas"]["LocalText"];
        };
        /** @description A check */
        PayrollRule: {
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            text: components["schemas"]["LocalText"];
            legalRef: string | null;
        };
        /** @description Everything a payroll screen draws */
        PayrollLayout: {
            taxYear: number;
            currency: string;
            packVersion: string;
            packChecksum: string;
            periods: components["schemas"]["PayrollPeriod"][];
            months: components["schemas"]["PayrollMonth"][];
            daysOff: components["schemas"]["PayrollDayOff"][];
            rates: components["schemas"]["PayrollRate"][];
            insuredKinds: components["schemas"]["PayrollInsuredKind"][];
            professionGroups: components["schemas"]["PayrollCode"][];
            floors: components["schemas"]["PayrollFloor"][];
            activities: components["schemas"]["PayrollActivity"][];
            payItems: components["schemas"]["PayrollCode"][];
            absences: components["schemas"]["PayrollCode"][];
            deductions: components["schemas"]["PayrollCode"][];
            civilKinds: components["schemas"]["PayrollCode"][];
            declaration1: components["schemas"]["PayrollField"][];
            declaration6: components["schemas"]["PayrollField"][];
            paymentKinds: components["schemas"]["PayrollCode"][];
            rules: components["schemas"]["PayrollRule"][];
            fileNote: components["schemas"]["LocalText"];
            verify: components["schemas"]["PayrollNote"][];
            notChecked: components["schemas"]["PayrollNote"][];
        };
        /** @description An unconfirmed rule that was used, or a check that was not made */
        RuleNote: {
            key: string;
            text: components["schemas"]["LocalText"];
        };
        /** @description One broken rule of the company tax or the advance tax (TX13, TX23). Says where, never what: `ref` is the caller's id of an entry (or a period), `field` a field of the request. No amount and no name */
        RuleFinding: {
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            ref: string | null;
            field: string | null;
            text: components["schemas"]["LocalText"];
            legalRef: string | null;
        };
        /** @description A date of the deadline engine: `due` by the act, `effectiveDue` the working day it ends on (null without a holiday calendar) */
        RuleDueDate: {
            ruleKey: string;
            title: components["schemas"]["LocalText"];
            period: string;
            /** Format: date */
            due: string;
            /** Format: date */
            effectiveDue: string | null;
            legalRef: string;
        };
        /** @description A kind of income (TX23); `expensePercent` are its statutory expenses, `group` the incomes one article taxes together */
        AdvanceTaxKind: {
            code: string;
            name: components["schemas"]["LocalText"];
            group: string;
            groupName: components["schemas"]["LocalText"];
            /** @example 25 */
            expensePercent: string;
            legalRef: string;
        };
        /** @description A quarter and until when its advance tax is declared and paid; `due` is null for a quarter without advance tax by law */
        AdvanceTaxQuarterDate: {
            quarter: number;
            /** @example 2026-Q1 */
            period: string;
            due: components["schemas"]["RuleDueDate"] | null;
        };
        /** @description What the form of the quarterly advance tax asks (`GET .../advance-tax/layout`, TX23) */
        AdvanceTaxLayout: {
            taxYear: number;
            currency: string;
            packVersion: string;
            packChecksum: string;
            kinds: components["schemas"]["AdvanceTaxKind"][];
            quarters: components["schemas"]["AdvanceTaxQuarterDate"][];
            noAdvance: components["schemas"]["LocalText"];
        };
        /** @description Income of one kind received in a quarter (TX23). `kind` is one of the pack's kinds. `payerWithholds`: the payer is an enterprise or self-insured and kept the tax, so it is no part of the person's own advance; `withheld` is what was kept */
        AdvanceTaxIncome: {
            kind: string;
            amount: components["schemas"]["Money"];
            payerWithholds?: boolean;
            withheld?: components["schemas"]["Money"] | null;
            ref?: string | null;
        };
        /** @description One quarter: its incomes, the person's own compulsory `contributions` for its months, the advance tax already `paid` for it. An empty `incomes` says there was no income. Left out, the incomes are not known: the quarter is not computed and not in the answer, only `paid` counts in the sums of the year, and `advance_tax.quarter_missing` names it */
        AdvanceTaxQuarterInput: {
            quarter: number;
            incomes?: components["schemas"]["AdvanceTaxIncome"][];
            contributions?: components["schemas"]["Money"] | null;
            paid?: components["schemas"]["Money"];
        };
        /** @description The quarters of the year so far, each once. No name or identifier: the calculation needs none */
        AdvanceTaxInput: {
            quarters: components["schemas"]["AdvanceTaxQuarterInput"][];
        };
        /** @description One income less its statutory expenses */
        AdvanceTaxLine: {
            kind: string;
            name: components["schemas"]["LocalText"];
            group: string;
            ref: string | null;
            amount: components["schemas"]["Money"];
            expensePercent: string;
            expenses: components["schemas"]["Money"];
            taxable: components["schemas"]["Money"];
            payerWithholds: boolean;
            withheld: components["schemas"]["Money"];
            explanation: components["schemas"]["LocalText"];
            legalRef: string;
        };
        /** @description The tax under one article: `taxable` less `contributions` is `base` */
        AdvanceTaxGroup: {
            group: string;
            name: components["schemas"]["LocalText"];
            taxable: components["schemas"]["Money"];
            contributions: components["schemas"]["Money"];
            base: components["schemas"]["Money"];
            percent: string;
            tax: components["schemas"]["Money"];
            explanation: components["schemas"]["LocalText"];
            legalRef: string;
        };
        /** @description Sums of a quarter, or of the year up to it. `base` and `tax` are the person's own; `withheld` is what payers kept */
        AdvanceTaxSums: {
            income: components["schemas"]["Money"];
            expenses: components["schemas"]["Money"];
            taxable: components["schemas"]["Money"];
            contributions: components["schemas"]["Money"];
            base: components["schemas"]["Money"];
            tax: components["schemas"]["Money"];
            withheld: components["schemas"]["Money"];
            paid: components["schemas"]["Money"];
        };
        /** @description A cell of the form: `part` and `column` of the paper form; `row` is null while the pack does not know its number */
        AdvanceTaxCell: {
            key: string;
            part: string;
            row: string | null;
            column: string | null;
            name: components["schemas"]["LocalText"];
            value: string;
            verify: boolean;
        };
        /** @description A computed quarter. `toPay` and `overpaid` compare the tax with what was paid for the quarter */
        AdvanceTaxQuarter: {
            quarter: number;
            period: string;
            /** @enum {string} */
            status: "OWED" | "NOTHING_OWED" | "NO_ADVANCE_BY_LAW";
            explanation: components["schemas"]["LocalText"];
            lines: components["schemas"]["AdvanceTaxLine"][];
            groups: components["schemas"]["AdvanceTaxGroup"][];
            sums: components["schemas"]["AdvanceTaxSums"];
            yearToDate: components["schemas"]["AdvanceTaxSums"];
            toPay: components["schemas"]["Money"];
            overpaid: components["schemas"]["Money"];
            due: components["schemas"]["RuleDueDate"] | null;
            cells: components["schemas"]["AdvanceTaxCell"][];
        };
        /** @description The form the quarters are declared on. `fileAvailable` is always false and `fileNote` says why, for the person to read */
        AdvanceTaxForm: {
            code: string;
            name: components["schemas"]["LocalText"];
            legalRef: string;
            fileAvailable: boolean;
            fileNote: components["schemas"]["LocalText"];
            filingNote: components["schemas"]["LocalText"];
        };
        /** @description A person's advance tax by quarter (`POST .../advance-tax/compute`, TX23) */
        AdvanceTaxResult: {
            taxYear: number;
            currency: string;
            packVersion: string;
            packChecksum: string;
            blocked: boolean;
            form: components["schemas"]["AdvanceTaxForm"];
            quarters: components["schemas"]["AdvanceTaxQuarter"][];
            findings: components["schemas"]["RuleFinding"][];
            verify: components["schemas"]["RuleNote"][];
            notChecked: components["schemas"]["RuleNote"][];
        };
        /** @description The yearly figures of the statements. `separateIncome` and `separateExpenses`: taxed in another way or exempt (rows 4 and 5) */
        CorporateStatements: {
            income: components["schemas"]["Money"];
            expenses: components["schemas"]["Money"];
            netSales?: components["schemas"]["Money"] | null;
            separateIncome?: components["schemas"]["Money"];
            separateExpenses?: components["schemas"]["Money"];
        };
        /** @description One tax adjustment a person entered; `code` is one of the pack's, `ref` the caller's id */
        CorporateAdjustment: {
            code: string;
            /** @enum {string} */
            direction: "INCREASE" | "DECREASE";
            amount: components["schemas"]["Money"];
            ref?: string | null;
        };
        /** @description An asset of the tax plan. `accumulated`: tax depreciation of earlier years. `months` in use in the year. `percent`: a chosen rate, the highest one when left out. `option`: one of the category's higher rates; `limitedYears`: for assets with a limited period of use */
        CorporateAsset: {
            ref: string;
            category: string;
            taxValue: components["schemas"]["Money"];
            accumulated?: components["schemas"]["Money"];
            months?: number;
            /** @description Percent as decimal text */
            percent?: string | null;
            option?: string | null;
            /** Format: date */
            acquiredOn?: string | null;
            limitedYears?: number | null;
        };
        /** @description Depreciation: the accounting expense goes out, the tax amount of `assets` goes in */
        CorporateDepreciation: {
            accounting: components["schemas"]["Money"];
            assets?: components["schemas"]["CorporateAsset"][];
        };
        /** @description A tax loss of `year`; `used` in the years since */
        CorporateLossInput: {
            year: number;
            amount: components["schemas"]["Money"];
            used?: components["schemas"]["Money"];
            foreign?: boolean;
        };
        /** @description Donations booked as an expense, by kind of recipient */
        CorporateDonation: {
            kind: string;
            amount: components["schemas"]["Money"];
            ref?: string | null;
        };
        /** @description Interest that counts for thin capitalisation (`expense`), with the average debt and equity of the year */
        CorporateInterest: {
            expense: components["schemas"]["Money"];
            /** @description Every interest expense, that of banks and leases too, not below `expense`: for the result before interest and the net borrowing cost. Left out: `expense`, with a finding when interest is refused */
            allExpense?: components["schemas"]["Money"] | null;
            income?: components["schemas"]["Money"];
            averageDebt?: components["schemas"]["Money"] | null;
            averageEquity?: components["schemas"]["Money"] | null;
        };
        /** @description Untaxed temporary differences of earlier years that are still open, by adjustment code */
        CorporateOpenDifference: {
            code: string;
            amount: components["schemas"]["Money"];
        };
        /** @description Social expenses in kind: `personMonths` is the number of people times the months they had them */
        CorporateSocialExpense: {
            kind: string;
            amount: components["schemas"]["Money"];
            personMonths?: number;
            ref?: string | null;
        };
        /** @description The yearly `cost` of an asset used privately as well. `FLAT` only for a kind whose `percent` in the layout is not null */
        CorporatePersonalUse: {
            kind: string;
            cost: components["schemas"]["Money"];
            /** @enum {string} */
            method?: "FLAT" | "UNITS";
            privateUnits?: number | null;
            totalUnits?: number | null;
            ref?: string | null;
        };
        /** @description The expenses under the expense tax. `publicDebts`: enforceable public debts existed (they end an exemption). `taxedByCompany`: the choice for this year, made in the return of the year before, to tax benefits in kind here and not as income of the person */
        CorporateExpenseTaxInput: {
            representative?: components["schemas"]["Money"];
            social?: components["schemas"]["CorporateSocialExpense"][];
            personalUse?: components["schemas"]["CorporatePersonalUse"][];
            publicDebts?: boolean | null;
            taxedByCompany?: boolean | null;
        };
        /** @description The advance instalments of the year: `declared` in the declaration, `paid` by the tax account. `voluntary`: a new company chose them. `yearlyInterestPercent`: the legal interest rate of the year; the pack does not hold it */
        CorporateAdvancesMade: {
            /** @enum {string} */
            kind: "NONE" | "QUARTERLY" | "MONTHLY";
            declared: components["schemas"]["Money"];
            paid: components["schemas"]["Money"];
            voluntary?: boolean;
            /** @description Percent as decimal text */
            yearlyInterestPercent?: string | null;
        };
        /** @description Everything the yearly return is computed from (TX13). No name or identifier: the calculation needs none */
        CorporateReturnInput: {
            entityKind: string;
            statements: components["schemas"]["CorporateStatements"];
            adjustments?: components["schemas"]["CorporateAdjustment"][];
            depreciation?: components["schemas"]["CorporateDepreciation"] | null;
            donations?: components["schemas"]["CorporateDonation"][];
            interest?: components["schemas"]["CorporateInterest"] | null;
            losses?: components["schemas"]["CorporateLossInput"][];
            openDifferences?: components["schemas"]["CorporateOpenDifference"][];
            expenseTax?: components["schemas"]["CorporateExpenseTaxInput"] | null;
            advances?: components["schemas"]["CorporateAdvancesMade"] | null;
            relief?: components["schemas"]["Money"];
        };
        /** @description What decides the advance instalments. `netSalesTwoYearsBefore`: of the year before the previous one. `foundedYear` and `reorganised`: a new company makes none unless it chose to (`voluntary`) or came from a reorganisation. `expectedProfit`: what the year now looks like, compared with `forecastProfit` */
        CorporateAdvancesInput: {
            entityKind: string;
            forecastProfit: components["schemas"]["Money"];
            netSalesTwoYearsBefore?: components["schemas"]["Money"] | null;
            foundedYear?: number | null;
            reorganised?: boolean;
            voluntary?: boolean;
            expectedProfit?: components["schemas"]["Money"] | null;
        };
        /** @description One payment under the withholding tax. `date`: of the decision for a dividend, of the accrual for other income. `treatyPercent`: the rate of a tax treaty as the caller read it; `residenceProof`: the certificate is there. `yearTotal`: all income of the person from this payer in the year */
        CorporatePayment: {
            ref: string;
            kind: string;
            /** Format: date */
            date: string;
            amount: components["schemas"]["Money"];
            /** @description Percent as decimal text */
            treatyPercent?: string | null;
            residenceProof?: boolean;
            yearTotal?: components["schemas"]["Money"] | null;
        };
        /** @description The facts a dividend depends on */
        CorporateDistribution: {
            distributableProfit: components["schemas"]["Money"];
            statementsAdopted: boolean;
            decisionMinuted: boolean;
        };
        /** @description Dividends and income of foreign persons (TX13) */
        CorporateWithholdingInput: {
            payments: components["schemas"]["CorporatePayment"][];
            distribution?: components["schemas"]["CorporateDistribution"] | null;
        };
        /** @description The three figures of a year end */
        CorporateYearEnd: {
            year: number;
            assets: components["schemas"]["Money"];
            netSales: components["schemas"]["Money"];
            staff: number;
        };
        /** @description Year ends for the size category and the audit test. `category`: the one of the first year when it is known */
        CorporateSizeInput: {
            entityKind: string;
            years: components["schemas"]["CorporateYearEnd"][];
            category?: string | null;
            publicInterest?: boolean;
            publicBenefit?: boolean;
            /** @description A public-benefit organisation that mediates in international adoption: always audited */
            adoptionMediation?: boolean;
            /** @description Received in the year plus what earlier years left unused on 31 December */
            financingReceived?: components["schemas"]["Money"] | null;
        };
        /** @description One line of the working paper: `source` is the figure it starts from, `percent` what was applied, `amount` the result. `formCode` and `formRow` point into the return. `entered`: a person gave the amount. `verify`: the rule or its row is not confirmed */
        CorporateLine: {
            /** @enum {string} */
            section: "ACCOUNTS" | "INCREASES" | "DECREASES" | "RESULT" | "TAX" | "EXPENSE_TAX";
            key: string;
            ref: string | null;
            formCode: string | null;
            formRow: string | null;
            name: components["schemas"]["LocalText"];
            source: components["schemas"]["Money"] | null;
            percent: string | null;
            amount: components["schemas"]["Money"];
            entered: boolean;
            difference: ("PERMANENT" | "TEMPORARY" | "RECALCULATED" | "LOSS") | null;
            explanation: components["schemas"]["LocalText"];
            legalRef: string | null;
            verify: boolean;
        };
        /** @description An asset after the year */
        CorporateAssetYear: {
            ref: string;
            category: string;
            taxValue: components["schemas"]["Money"];
            highestPercent: string;
            percent: string;
            months: number;
            depreciation: components["schemas"]["Money"];
            accumulated: components["schemas"]["Money"];
            left: components["schemas"]["Money"];
        };
        /** @description A loss after the year: `usableUntil` is the last tax year for what is `left`; null when nothing is left or it may not be used */
        CorporateLossYear: {
            year: number;
            foreign: boolean;
            open: components["schemas"]["Money"];
            used: components["schemas"]["Money"];
            left: components["schemas"]["Money"];
            expired: boolean;
            usableUntil: number | null;
        };
        /** @description The register of temporary differences: opening + added - reversed = closing */
        CorporateDifference: {
            code: string;
            name: components["schemas"]["LocalText"];
            opening: components["schemas"]["Money"];
            added: components["schemas"]["Money"];
            reversed: components["schemas"]["Money"];
            closing: components["schemas"]["Money"];
        };
        /** @description Interest for a forecast that was too low; `percent` and `amount` are null while the rate is not given */
        CorporateForecastInterest: {
            base: components["schemas"]["Money"];
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            days: number;
            percent: string | null;
            amount: components["schemas"]["Money"] | null;
            explanation: components["schemas"]["LocalText"];
            legalRef: string;
        };
        /** @description The result of the year in one place */
        CorporateSummary: {
            accountingResult: components["schemas"]["Money"];
            increases: components["schemas"]["Money"];
            decreases: components["schemas"]["Money"];
            taxResult: components["schemas"]["Money"];
            taxProfit: components["schemas"]["Money"];
            taxLoss: components["schemas"]["Money"];
            lossUsed: components["schemas"]["Money"];
            taxPercent: string;
            tax: components["schemas"]["Money"];
            relief: components["schemas"]["Money"];
            annualTax: components["schemas"]["Money"];
            advancesPaid: components["schemas"]["Money"];
            toPay: components["schemas"]["Money"];
            overpaid: components["schemas"]["Money"];
            expenseTax: components["schemas"]["Money"];
            interest: components["schemas"]["Money"];
            totalDue: components["schemas"]["Money"];
        };
        /** @description A computed yearly return. `topics` picks the unconfirmed rules that were used */
        CorporateReturnComputed: {
            summary: components["schemas"]["CorporateSummary"];
            workingPaper: components["schemas"]["CorporateLine"][];
            assets: components["schemas"]["CorporateAssetYear"][];
            losses: components["schemas"]["CorporateLossYear"][];
            differences: components["schemas"]["CorporateDifference"][];
            interest: components["schemas"]["CorporateForecastInterest"] | null;
            due: components["schemas"]["RuleDueDate"][];
            findings: components["schemas"]["RuleFinding"][];
            blocked: boolean;
        };
        /** @description One instalment */
        CorporateInstalment: {
            period: string;
            amount: components["schemas"]["Money"];
            due: components["schemas"]["RuleDueDate"];
        };
        /** @description The forecast against the year as it now looks; `changeAdvised`: interest would be owed, so file the change until `changeBy` */
        CorporateForecastReview: {
            expectedProfit: components["schemas"]["Money"];
            expectedTax: components["schemas"]["Money"];
            declared: components["schemas"]["Money"];
            interestBase: components["schemas"]["Money"];
            changeAdvised: boolean;
            changeBy: components["schemas"]["RuleDueDate"] | null;
        };
        /** @description The advance instalments of a year; `kind` is null when a fact is missing */
        CorporateAdvancesComputed: {
            kind: ("NONE" | "QUARTERLY" | "MONTHLY") | null;
            reason: components["schemas"]["LocalText"] | null;
            legalRef: string | null;
            taxPercent: string;
            forecastTax: components["schemas"]["Money"];
            total: components["schemas"]["Money"];
            declaration: components["schemas"]["RuleDueDate"] | null;
            instalments: components["schemas"]["CorporateInstalment"][];
            review: components["schemas"]["CorporateForecastReview"] | null;
            findings: components["schemas"]["RuleFinding"][];
        };
        /** @description One payment with its tax */
        CorporatePaymentTax: {
            ref: string;
            kind: string;
            name: components["schemas"]["LocalText"];
            period: string;
            amount: components["schemas"]["Money"];
            percent: string;
            treatyApplied: boolean;
            tax: components["schemas"]["Money"];
            net: components["schemas"]["Money"];
            explanation: components["schemas"]["LocalText"];
            legalRef: string;
        };
        /** @description What one quarter brings to declare and pay */
        CorporateWithholdingPeriod: {
            period: string;
            tax: components["schemas"]["Money"];
            due: components["schemas"]["RuleDueDate"][];
        };
        /** @description The withholding tax of the payments */
        CorporateWithholdingComputed: {
            payments: components["schemas"]["CorporatePaymentTax"][];
            periods: components["schemas"]["CorporateWithholdingPeriod"][];
            /** @description What the whole year brings besides, the declaration of treaty relief applied without a request */
            yearly?: components["schemas"]["RuleDueDate"][];
            amount: components["schemas"]["Money"];
            tax: components["schemas"]["Money"];
            net: components["schemas"]["Money"];
            findings: components["schemas"]["RuleFinding"][];
            blocked: boolean;
        };
        /** @description A year end against the limits: `ownCategory` by its own figures, `category` after the rule of two years in a row */
        CorporateSizeYear: {
            year: number;
            ownCategory: string;
            category: string;
        };
        /** @description Whether an audit is due for the tax year and which limits were passed */
        CorporateAudit: {
            required: boolean;
            passed: string[];
            explanation: components["schemas"]["LocalText"];
            legalRef: string;
        };
        /** @description The size category and the audit test of an entity */
        CorporateSizeComputed: {
            category: string;
            name: components["schemas"]["LocalText"];
            nextYearCategory: string;
            prepares: components["schemas"]["LocalText"];
            publishes: components["schemas"]["LocalText"];
            years: components["schemas"]["CorporateSizeYear"][];
            audit: components["schemas"]["CorporateAudit"];
            legalRef: string;
            findings: components["schemas"]["RuleFinding"][];
        };
        /** @description The rule pack an answer about company tax was made with, and what a person still has to check */
        CorporateBasis: {
            taxYear: number;
            currency: string;
            packVersion: string;
            packChecksum: string;
            verify: components["schemas"]["RuleNote"][];
            notChecked: components["schemas"]["RuleNote"][];
        };
        /** @description The yearly return (`POST .../corporate/return/compute`). `fileAvailable` is always false and `fileNote` says why */
        CorporateReturnResult: {
            basis: components["schemas"]["CorporateBasis"];
            entityKind: string;
            returnForm: string;
            fileAvailable: boolean;
            fileNote: components["schemas"]["LocalText"];
            result: components["schemas"]["CorporateReturnComputed"];
        };
        /** @description Something a person picks in a form; `percent` is its rate, limit or flat share */
        CorporateOption: {
            code: string;
            name: components["schemas"]["LocalText"];
            percent: string | null;
            explanation: components["schemas"]["LocalText"] | null;
            legalRef: string | null;
        };
        /** @description An adjustment; `enter` is empty when the engine computes it */
        CorporateAdjustmentOption: {
            code: string;
            name: components["schemas"]["LocalText"];
            /** @enum {string} */
            kind: "PERMANENT" | "TEMPORARY" | "RECALCULATED" | "LOSS";
            enter: ("INCREASE" | "DECREASE")[];
            rowIncrease: string | null;
            rowDecrease: string | null;
            explanation: components["schemas"]["LocalText"];
            legalRef: string;
            verify: boolean;
        };
        /** @description A higher rate of an asset category; `acquiredFrom` when only later assets have it */
        CorporateAssetOptionView: {
            code: string;
            name: components["schemas"]["LocalText"];
            percent: string;
            /** Format: date */
            acquiredFrom: string | null;
        };
        /** @description An asset category: `percent`, or `minYears` when the rate follows the years of use */
        CorporateAssetCategoryView: {
            code: string;
            name: components["schemas"]["LocalText"];
            percent: string | null;
            minYears: number | null;
            options: components["schemas"]["CorporateAssetOptionView"][];
        };
        /** @description When a kind of instalments is owed: net sales of two years ago above `netSalesAbove` */
        CorporateInstalmentView: {
            /** @enum {string} */
            kind: "NONE" | "QUARTERLY" | "MONTHLY";
            name: components["schemas"]["LocalText"];
            netSalesAbove: string;
            legalRef: string;
        };
        /** @description The lists the forms of company tax are drawn from (`GET .../corporate/layout`) */
        CorporateLayout: {
            basis: components["schemas"]["CorporateBasis"];
            fileAvailable: boolean;
            fileNote: components["schemas"]["LocalText"];
            entityKinds: components["schemas"]["CorporateOption"][];
            adjustments: components["schemas"]["CorporateAdjustmentOption"][];
            assetCategories: components["schemas"]["CorporateAssetCategoryView"][];
            donationKinds: components["schemas"]["CorporateOption"][];
            socialKinds: components["schemas"]["CorporateOption"][];
            useKinds: components["schemas"]["CorporateOption"][];
            paymentKinds: components["schemas"]["CorporateOption"][];
            sizes: components["schemas"]["CorporateOption"][];
            instalments: components["schemas"]["CorporateInstalmentView"][];
        };
        /** @description Advance instalments with their basis */
        CorporateAdvancesResult: {
            basis: components["schemas"]["CorporateBasis"];
            result: components["schemas"]["CorporateAdvancesComputed"];
        };
        /** @description Withholding tax with its basis */
        CorporateWithholdingResult: {
            basis: components["schemas"]["CorporateBasis"];
            result: components["schemas"]["CorporateWithholdingComputed"];
        };
        /** @description Size category and audit test with their basis */
        CorporateSizeResult: {
            basis: components["schemas"]["CorporateBasis"];
            result: components["schemas"]["CorporateSizeComputed"];
        };
    };
    responses: {
        /** @description Error (problem details with a stable `code`) */
        Problem: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `jurisdiction_not_supported`, `tax_year_not_supported`, `obligations_not_defined` (a pack without the file), or `not_found` while the flag `portal.obligations` is off */
        ObligationsNotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `jurisdiction_not_supported` (a country without packs) or `tax_year_not_supported` (no pack for the year) */
        JurisdictionNotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Refused by the permission check; `code` is a deny reason (`DenyReason`) */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["DenyProblem"];
            };
        };
        /** @description `jurisdiction_not_supported`, `tax_year_not_supported`, or `vat_not_defined` (the pack has no VAT rules) */
        VatNotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `jurisdiction_not_supported`, `tax_year_not_supported`, or `payroll_not_defined` (the pack has no payroll rules) */
        PayrollNotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `jurisdiction_not_supported`, `tax_year_not_supported`, or `corporate_not_defined` (the pack has no company tax rules) */
        CorporateNotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `jurisdiction_not_supported`, `tax_year_not_supported`, or `advance_tax_not_defined` (the pack has no advance tax rules; `not_found` while the flag is off) */
        AdvanceTaxNotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `jurisdiction_not_open`: the pack's version is draft, retired or not open yet in the registry (CY07) */
        NotOpen: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `audit_unavailable`: the record of this staff call could not be written, so it is refused; try again shortly */
        AuditUnavailable: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
        Country: string;
        /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
        Year: number;
        /** @description Id of a registered pack version */
        PackId: string;
        /** @description Id of a requested change */
        ChangeId: string;
    };
    requestBodies: never;
    headers: {
        /** @description RFC 9745: `@<unix seconds>` of the day the year-only alias was deprecated (2026-12-17) */
        Deprecation: string;
        /** @description RFC 8594: the HTTP date after which the alias may be removed (end of 2027-03-17, UTC) */
        Sunset: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    nextStep: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NextRequest"];
            };
        };
        responses: {
            /** @description The step */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InterviewStep"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    validateAnswer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ValidateRequest"];
            };
        };
        responses: {
            /** @description Verdict */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ValidateResponse"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getRulePack: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The pack as loaded */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RulePack"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    requiredDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequiredDocumentsRequest"];
            };
        };
        responses: {
            /** @description Documents with counts and the question keys behind each */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: components["schemas"]["RequiredDocument"][];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    documentFields: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
                docType: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Field list */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentFields"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `jurisdiction_not_supported`, `tax_year_not_supported` or `document_type_unknown` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            409: components["responses"]["NotOpen"];
        };
    };
    getDeadlines: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The deadlines of the year */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Deadlines"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `jurisdiction_not_supported`, `tax_year_not_supported` or `deadlines_not_defined` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getEventTerm: {
        parameters: {
            query: {
                /** @description The date of the event, within five years of the tax year */
                date: string;
            };
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
                /** @description A `ruleKey` of `events` */
                ruleKey: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The last day of the term */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EventTerm"];
                };
            };
            /** @description `validation_failed`: no date, not a date, or too far from the tax year */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `jurisdiction_not_supported`, `tax_year_not_supported`, `deadlines_not_defined` or `event_rule_unknown` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getObligationQuestions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The questions of the year */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObligationQuestions"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["ObligationsNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getPersonObligations: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "asOf": "2027-01-10",
                 *       "answers": {
                 *         "resident": "yes",
                 *         "work": [
                 *           "employed"
                 *         ],
                 *         "employer_settled": "all",
                 *         "relief_missed": "no"
                 *       }
                 *     }
                 */
                "application/json": components["schemas"]["PersonObligationsRequest"];
            };
        };
        responses: {
            /** @description The obligations, the next date first, those without a date last */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PersonObligations"];
                };
            };
            /** @description `malformed_request`, or `validation_failed`: `asOf` is missing, not a date or over five years from the tax year; `errors` names a question whose answer does not fit (`not_an_option`, `not_a_date`), or `answers` with `unknown_question` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["ObligationsNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getVatLayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The layout */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatLayout"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["VatNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    computeVatReturn: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatReturnInput"];
            };
        };
        responses: {
            /** @description The computed return */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatReturn"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["VatNotFound"];
            409: components["responses"]["NotOpen"];
            413: components["responses"]["Problem"];
        };
    };
    buildVatFiles: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatReturnInput"];
            };
        };
        responses: {
            /** @description The files */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatFiles"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["VatNotFound"];
            409: components["responses"]["NotOpen"];
            413: components["responses"]["Problem"];
            /** @description `vat_return_blocked`: at least one finding blocks filing; `findings` lists them all */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["VatBlockedProblem"];
                };
            };
        };
    };
    readVatFiles: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatReadRequest"];
            };
        };
        responses: {
            /** @description What the files hold */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatReadResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["VatNotFound"];
            409: components["responses"]["NotOpen"];
            413: components["responses"]["Problem"];
        };
    };
    proposeVatPostings: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatPostingRequest"];
            };
        };
        responses: {
            /** @description The proposal */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatPostingProposal"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["VatNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getPayrollLayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The layout */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollLayout"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["PayrollNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    computePayroll: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollInput"];
            };
        };
        responses: {
            /** @description The computed month */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["PayrollNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    computeCivilContract: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CivilContractInput"];
            };
        };
        responses: {
            /** @description The computed payment */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CivilContractResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["PayrollNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    buildPayrollDeclarations: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollDeclarationsInput"];
            };
        };
        responses: {
            /** @description Both declarations */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollDeclarations"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["PayrollNotFound"];
            409: components["responses"]["NotOpen"];
            413: components["responses"]["Problem"];
        };
    };
    getCorporateLayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The lists */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateLayout"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["CorporateNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    computeCorporateReturn: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CorporateReturnInput"];
            };
        };
        responses: {
            /** @description The computed return */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateReturnResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["CorporateNotFound"];
            409: components["responses"]["NotOpen"];
            413: components["responses"]["Problem"];
        };
    };
    computeCorporateAdvances: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CorporateAdvancesInput"];
            };
        };
        responses: {
            /** @description The instalments */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateAdvancesResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["CorporateNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    computeCorporateWithholding: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CorporateWithholdingInput"];
            };
        };
        responses: {
            /** @description The tax of each payment and quarter */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateWithholdingResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["CorporateNotFound"];
            409: components["responses"]["NotOpen"];
            413: components["responses"]["Problem"];
        };
    };
    computeCorporateSize: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CorporateSizeInput"];
            };
        };
        responses: {
            /** @description The category */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateSizeResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["CorporateNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getAdvanceTaxLayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The layout */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdvanceTaxLayout"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["AdvanceTaxNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    computeAdvanceTax: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdvanceTaxInput"];
            };
        };
        responses: {
            /** @description The quarters */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdvanceTaxResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["AdvanceTaxNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getPayment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The payment details of the year */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `jurisdiction_not_supported`, `tax_year_not_supported`, `payment_not_defined`, or `not_found` while the flag `portal.return_summary` is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            409: components["responses"]["NotOpen"];
        };
    };
    compute: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseInput"];
            };
        };
        responses: {
            /** @description The computation */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Computation"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    validateCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseInput"];
            };
        };
        responses: {
            /** @description The issues */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        currency: string;
                        issues: components["schemas"]["Issue"][];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    missing: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseInput"];
            };
        };
        responses: {
            /** @description The gaps, questions first in questionnaire order */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        currency: string;
                        missing: components["schemas"]["Missing"][];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getPackHeader: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The pack header */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackHeader"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getPackUi: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The wording */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackUi"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    getPackDetails: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The details schema */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackDetails"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["JurisdictionNotFound"];
            409: components["responses"]["NotOpen"];
        };
    };
    suggestCarryOver: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description ISO 3166-1 alpha-2 country code (CY05); lower case is accepted. Selects the rule pack with the year. A country without any pack is 404 `jurisdiction_not_supported`. Today BG has packs. */
                country: components["parameters"]["Country"];
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CarryOverRequest"];
            };
        };
        responses: {
            /** @description The suggestions */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CarryOverResponse"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            /** @description `jurisdiction_not_supported`, `tax_year_not_supported` or `carryover_not_defined` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            409: components["responses"]["NotOpen"];
            /** @description `carryover_year_mismatch`: the answers are of another year than the map carries */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    legacyNextStep: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NextRequest"];
            };
        };
        responses: {
            /** @description The step */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InterviewStep"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["NotOpen"];
        };
    };
    legacyValidateAnswer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ValidateRequest"];
            };
        };
        responses: {
            /** @description Verdict */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ValidateResponse"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["NotOpen"];
        };
    };
    legacyGetRulePack: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The pack as loaded */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RulePack"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["NotOpen"];
        };
    };
    legacyRequiredDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequiredDocumentsRequest"];
            };
        };
        responses: {
            /** @description Documents with counts and the question keys behind each */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: components["schemas"]["RequiredDocument"][];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["NotOpen"];
        };
    };
    legacyDocumentFields: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
                docType: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Field list */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentFields"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `tax_year_not_supported` or `document_type_unknown` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            409: components["responses"]["NotOpen"];
        };
    };
    legacyGetDeadlines: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The deadlines of the year */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Deadlines"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `tax_year_not_supported` or `deadlines_not_defined` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    legacyCompute: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseInput"];
            };
        };
        responses: {
            /** @description The computation */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Computation"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["NotOpen"];
        };
    };
    legacyValidateCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseInput"];
            };
        };
        responses: {
            /** @description The issues */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        currency: string;
                        issues: components["schemas"]["Issue"][];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["NotOpen"];
        };
    };
    legacyMissing: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Tax year; selects the rule pack. Today 2026 has a pack. */
                year: components["parameters"]["Year"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseInput"];
            };
        };
        responses: {
            /** @description The gaps, questions first in questionnaire order */
            200: {
                headers: {
                    Deprecation: components["headers"]["Deprecation"];
                    Sunset: components["headers"]["Sunset"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        currency: string;
                        missing: components["schemas"]["Missing"][];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["NotOpen"];
        };
    };
    estimate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EstimateInput"];
            };
        };
        responses: {
            /** @description The estimate */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EstimateResponse"];
                };
            };
            /** @description `tax_year_required`, `invalid_amount` (detail = field name) or `malformed_request` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `year_not_supported` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listJurisdictions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The jurisdictions */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Jurisdictions"];
                };
            };
            401: components["responses"]["Problem"];
        };
    };
    getPackRegistry: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The registry */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackRegistry"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    publishReleasedPack: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PublishReleasedRequest"];
            };
        };
        responses: {
            /** @description The pending publication */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackChange"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    publishUploadedPack: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PublishUploadRequest"];
            };
        };
        responses: {
            /** @description The pending publication */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackChange"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    requestPackStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id of a registered pack version */
                packId: components["parameters"]["PackId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StatusChangeRequest"];
            };
        };
        responses: {
            /** @description The pending change */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackChange"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    approvePackChange: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id of a requested change */
                changeId: components["parameters"]["ChangeId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Approved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackChange"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    rejectPackChange: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id of a requested change */
                changeId: components["parameters"]["ChangeId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Rejected */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackChange"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    healthLive: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Up */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Down */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    version: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The running build */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VersionInfo"];
                };
            };
        };
    };
}
