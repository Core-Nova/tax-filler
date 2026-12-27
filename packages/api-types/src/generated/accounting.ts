/**
 * GENERATED from contracts/openapi/accounting.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/accounting-profiles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List accounting profiles
         * @description Profiles of the firm that the caller may see. `counts` (first page) holds profiles per status.
         */
        get: operations["listAccountingProfiles"];
        put?: never;
        /**
         * Start the accounting profile of an entity
         * @description One profile per entity (409 `duplicate`). The client group comes from practice-service, read with the caller's own token: an
         *     entity it does not show is 400 `not_found` on `entityId`, and 503 `practice_unavailable` when it does not answer.
         */
        post: operations["createAccountingProfile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/accounting-profiles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one profile with its whole history of facts */
        get: operations["getAccountingProfile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Edit the facts
         * @description Merge patch; a list is replaced as a whole. Periods of one list may not overlap (`overlaps`), an end may not come before its
         *     start (`before_from`), and a year stands once (`duplicate_year`).
         */
        patch: operations["updateAccountingProfile"];
        trace?: never;
    };
    "/v1/accounting-profiles/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Archive or restore a profile */
        post: operations["transitionAccountingProfile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/accounting-profiles/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one profile */
        get: operations["listAccountingProfileHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/accounting-profiles/{id}/on": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What the profile says on one day */
        get: operations["getAccountingProfileOnDay"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/accounting-profiles/{id}/erasure": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Erase an entity's bookkeeping after its retention
         * @description A dry run unless `dryRun` is false. Removes the profile, its VAT months, entries, closes and files for good. Refused with 409
         *     `retention_running` until the client is `former` and the retention is over (10 years from the end of the year `[verify]`).
         *     Payroll and the people in it are kept for 50 years `[verify]`: until then the VAT books go, payroll and the profile stay (`payroll.erased`).
         */
        post: operations["eraseAccountingProfile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/accounting-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The firm's choices for its bookkeeping */
        get: operations["getAccountingSettings"];
        /**
         * Change the choices
         * @description `version` is the one read (0 before the first change); an older one is 409 `record_changed`.
         */
        put: operations["changeAccountingSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List VAT months */
        get: operations["listVatPeriods"];
        put?: never;
        /**
         * Open a VAT month of an entity
         * @description Needs an active accounting profile (400 `no_profile` on `entityId`) and a VAT registration on at least one day of the month
         *     (422 `not_vat_registered`). One month per entity (409 `duplicate`).
         */
        post: operations["openVatPeriod"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one VAT month */
        get: operations["getVatPeriod"];
        put?: never;
        post?: never;
        /**
         * Delete a month opened by mistake
         * @description Only an open month without entries that was never closed.
         */
        delete: operations["deleteVatPeriod"];
        options?: never;
        head?: never;
        /**
         * Enter the cells and the credit a person gives
         * @description Only while the month is `open`.
         */
        patch: operations["updateVatPeriod"];
        trace?: never;
    };
    "/v1/vat/periods/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check, approve, close, file or reopen a month
         * @description `to` is one of the month's `actions`:
         *     - `checked` (from `open`): no drafts and no duplicates left (422 `period_incomplete` with `missing`), and tax-engine finds nothing
         *       that blocks filing (422 `return_blocked` with `findings`, the codes).
         *     - `open` (from `checked` or `approved`): back to work; from `closed` or `filed` a reopening that needs `input.reason`.
         *     - `approved` (from `checked`): by a second person (403 `reviewer_must_differ`); the only active member of a firm may approve alone.
         *     - `closed` (from `approved`; from `checked` when the firm needs no approval, else 403 `approval_required`): numbers the entries and
         *       keeps the computed return and the files. `input.declarantId` (optional) is the filer's personal number; it goes into the files only.
         *     - `filed` (from `closed`): needs `input.incomingNumber` and `input.filedOn` (a day that has come).
         *
         *     `approved`, `closed`, `filed` and a reopening also need `accounting.close`. 409 `entries_changed` when an entry changed while the
         *     return was computed; 503 `engine_unavailable` when tax-engine does not answer.
         */
        post: operations["transitionVatPeriod"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one month */
        get: operations["listVatPeriodHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods/{id}/view": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Totals, findings, return and what is missing
         * @description The return is computed now by tax-engine from the `ready` entries. When it does not answer, `return` is null and `engineProblem`
         *     says why; the rest of the view is still served.
         */
        get: operations["getVatMonthView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods/{id}/entries/bulk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * One action for many entries of the month
         * @description At most 500 entries. Each is decided on its own; `problem` says why one was left as it was: `not_found`, `duplicate_entry`,
         *     `needs_person` (open it and look first) or `transition_not_allowed`.
         */
        post: operations["bulkVatEntries"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods/{id}/postings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Put a confirmed document into the ledgers
         * @description The caller sends the facts of a firm document a person confirmed, with its id and version. tax-engine proposes the rows; they are
         *     kept as `draft` entries with the reasons a person must look at (`needsPerson`). `dryRun` keeps nothing. A document stands once in
         *     each ledger (409 `duplicate_entry`). A refusal of tax-engine is 422 with its own code.
         */
        post: operations["postVatDocument"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods/{id}/imports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Read another program's files into the month
         * @description The files must be of the same month (`other_period`) and VAT number (`other_vat_number`), each row in a shape that can be kept (`invalid_row`). Entries come in `ready`; one that looks
         *     like an entry already there comes in as `draft`. The same files twice are 409 `duplicate`. The uploaded files are not kept.
         */
        post: operations["importVatFiles"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What the month was closed with, newest first */
        get: operations["listVatSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/periods/{id}/snapshots/{revision}/files/{name}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One file of one close, byte for byte */
        get: operations["getVatSnapshotFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/entries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List ledger entries
         * @description By document date, undated last. `counts` (first page) holds entries per status.
         */
        get: operations["listVatEntries"];
        put?: never;
        /**
         * Type an entry
         * @description Shape only is checked here; whether a type, a column or a sum is right is tax-engine's to say in the month view.
         */
        post: operations["createVatEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/entries/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one entry */
        get: operations["getVatEntry"];
        put?: never;
        post?: never;
        /** Delete an entry */
        delete: operations["deleteVatEntry"];
        options?: never;
        head?: never;
        /**
         * Edit an entry
         * @description Only while its month is `open` (409 `record_locked`, `lockReason` `vat_period_checked` or `vat_period_closed`).
         */
        patch: operations["updateVatEntry"];
        trace?: never;
    };
    "/v1/vat/entries/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark ready, exclude or take back to draft
         * @description `ready` clears `needsPerson`: a person has looked. An entry with a twin needs `acceptDuplicate` first (409 `duplicate_entry`).
         */
        post: operations["transitionVatEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vat/entries/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one entry */
        get: operations["listVatEntryHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/people": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List people
         * @description The people of client employers. A list holds names and the birth group only: never an identifier, a health or pension fact or a note.
         */
        get: operations["listPayrollPeople"];
        put?: never;
        /**
         * Add a person
         * @description Needs an active accounting profile of the entity (400 `no_profile` on `entityId`). The same identifier once per employer (409 `duplicate`).
         *     The identifier is stored sealed and is never answered in full again.
         */
        post: operations["createPayrollPerson"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/people/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a person */
        get: operations["getPayrollPerson"];
        put?: never;
        post?: never;
        /**
         * Delete a person entered by mistake
         * @description Only without contracts and payments (409 `delete_not_allowed`, `in_use`); archive a person who left.
         */
        delete: operations["deletePayrollPerson"];
        options?: never;
        head?: never;
        /**
         * Edit a person
         * @description Only an active person. Send `identifier` to replace it; left out, it stays. An open month then has to be computed again.
         */
        patch: operations["updatePayrollPerson"];
        trace?: never;
    };
    "/v1/payroll/people/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Archive or restore a person
         * @description An archived person gets no new contract or payment. Months are computed from contracts and payments, not from this status.
         */
        post: operations["transitionPayrollPerson"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/people/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a person */
        get: operations["listPayrollPersonHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/contracts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List employment contracts
         * @description Contracts with their terms by date, newest first.
         */
        get: operations["listPayrollContracts"];
        put?: never;
        /**
         * Add an employment contract
         * @description The person must be active (400 `archived` on `personId`). `terms` starts on or before `startedOn`. 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        post: operations["createPayrollContract"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/contracts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read an employment contract */
        get: operations["getPayrollContract"];
        put?: never;
        post?: never;
        /**
         * Delete an employment contract entered by mistake
         * @description Only without absences (409 `delete_not_allowed`, `in_use`). 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        delete: operations["deletePayrollContract"];
        options?: never;
        head?: never;
        /**
         * Edit an employment contract
         * @description The person cannot be changed (400 `fixed`). 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        patch: operations["updatePayrollContract"];
        trace?: never;
    };
    "/v1/payroll/contracts/{id}/amendments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add an agreement that changes the contract from a day on
         * @description `changes` is a JSON merge patch over the terms valid the day before `from`; what is not named stays as it was. 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         *     Inside one month only the basic pay may change; any other change on a day in the middle of a month leaves that month
         *     with `terms_changed_mid_month`: end the contract and enter a second one.
         */
        post: operations["amendPayrollContract"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/contracts/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of an employment contract */
        get: operations["listPayrollContractHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/absences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List absences
         * @description Absences, newest first. `kind` is a code of tax-engine's payroll layout (`absences`).
         */
        get: operations["listPayrollAbsences"];
        put?: never;
        /**
         * Add an absence
         * @description Inside its contract (400 `outside_contract`) and never over another one (400 `overlaps`). There is no field for a diagnosis,
         *     the number of a sick note or a reason, and none may be written anywhere else. 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        post: operations["createPayrollAbsence"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/absences/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read an absence */
        get: operations["getPayrollAbsence"];
        put?: never;
        post?: never;
        /**
         * Delete an absence entered by mistake
         * @description 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        delete: operations["deletePayrollAbsence"];
        options?: never;
        head?: never;
        /**
         * Edit an absence
         * @description 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        patch: operations["updatePayrollAbsence"];
        trace?: never;
    };
    "/v1/payroll/absences/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of an absence */
        get: operations["listPayrollAbsenceHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/civil-payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List payments under civil contracts
         * @description Payments, newest first. Each belongs to the month it was paid in.
         */
        get: operations["listPayrollCivilPayments"];
        put?: never;
        /**
         * Add a payment under a civil contract
         * @description `kind` is a code of tax-engine's payroll layout (`civilKinds`). 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        post: operations["createPayrollCivilPayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/civil-payments/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a payment under a civil contract */
        get: operations["getPayrollCivilPayment"];
        put?: never;
        post?: never;
        /**
         * Delete a payment under a civil contract entered by mistake
         * @description 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        delete: operations["deletePayrollCivilPayment"];
        options?: never;
        head?: never;
        /**
         * Edit a payment under a civil contract
         * @description The person cannot be changed (400 `fixed`). 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        patch: operations["updatePayrollCivilPayment"];
        trace?: never;
    };
    "/v1/payroll/civil-payments/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a payment under a civil contract */
        get: operations["listPayrollCivilPaymentHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List payroll months */
        get: operations["listPayrollRuns"];
        put?: never;
        /**
         * Open a payroll month of an employer
         * @description Needs an active accounting profile (400 `no_profile` on `entityId`). One month per entity (409 `duplicate`).
         */
        post: operations["openPayrollRun"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one payroll month */
        get: operations["getPayrollRun"];
        put?: never;
        post?: never;
        /**
         * Delete a month opened by mistake
         * @description Only an open month that was never closed (409 `delete_not_allowed`, `was_closed`).
         */
        delete: operations["deletePayrollRun"];
        options?: never;
        head?: never;
        /**
         * Enter what holds for the month as a whole
         * @description Only while the month is `open`: the month of payment and the tax paid in, for declaration 6.
         */
        patch: operations["updatePayrollRun"];
        trace?: never;
    };
    "/v1/payroll/runs/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check, approve, close, file or reopen a month
         * @description `to` is one of the month's `actions`:
         *     - `checked` (from `open`): the month is computed again; 422 `period_incomplete` (with `missing`) while something it needs is not there,
         *       422 `payroll_blocked` (with `findings`, the codes) when tax-engine finds something that blocks filing.
         *     - `open` (from `checked` or `approved`): back to work; from `closed` or `filed` a reopening that needs `input.reason`.
         *     - `approved` (from `checked`): by a second person (403 `reviewer_must_differ`); the only active member of a firm may approve alone.
         *     - `closed` (from `approved`; from `checked` when the firm needs no approval, else 403 `approval_required`): keeps the approved result as it
         *       is; tax-engine is not asked again.
         *     - `filed` (from `closed`): needs `input.incomingNumber` and `input.filedOn` (a day that has come).
         *
         *     `approved`, `closed`, `filed` and a reopening also need `accounting.payroll.close`. 409 `entries_changed` when something the month is made
         *     from is no longer as it was computed: reopen or go back to `open` and check again. 503 `engine_unavailable` when tax-engine does not answer.
         */
        post: operations["transitionPayrollRun"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one month */
        get: operations["listPayrollRunHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/view": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Payroll sheet, findings and what is missing
         * @description From what is stored; tax-engine is not asked. `stale`: something changed since the month was computed, so compute it again.
         */
        get: operations["getPayrollRunView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Compute the month with tax-engine
         * @description Only while the month is `open`. A result with findings that block filing is stored too. The first computation of a month that was
         *     filed before also says what corrects it (`correction` of the declarations). 422 `period_incomplete` with `missing`: `no_people`,
         *     `person_identifier`, `employer_identifier`, `terms_changed_mid_month`, `too_many_people`.
         */
        post: operations["computePayrollRun"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/inputs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What was entered per contract
         * @description Every contract in force in the month, also those nothing was entered for.
         */
        get: operations["listPayrollInputs"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/inputs/{contractId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Enter the numbers of one contract in the month
         * @description Replaces what was entered. `If-Match` is the version of the month, which must be `open`.
         */
        put: operations["putPayrollInput"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/payslips": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The payroll sheet
         * @description 409 `payroll_not_computed` before the first computation.
         */
        get: operations["listPayslips"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/payslips/{ref}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One person's payslip as data
         * @description `ref` is the contract or the payment. The access record names the person whose pay was read.
         */
        get: operations["getPayslip"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/declarations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Declarations 1 and 6 as checked data
         * @description Rows and sums to check and enter, not a file: `fileAvailable` and `fileNote` are tax-engine's own words, and it makes no file for the
         *     tax authority. Every identifier is masked. `correction` is there when the month was filed before.
         */
        get: operations["getPayrollDeclarations"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payroll/runs/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Every close of the month, newest first */
        get: operations["listPayrollSnapshots"];
        put?: never;
        post?: never;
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
         * @description Build identity for the admin System page: `version` and `commit` come from `TAXFILLER_VERSION` and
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
    "/v1/record-kinds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The lifecycles of the record types this service owns (AF52)
         * @description Every record type of this service with its statuses (the one a record starts in first; `terminal` when no move leaves it) and its moves as the service enforces them: the state machine of `/transitions` and the moves the service makes itself (a client's answer, a payment, an event), the latter with `automatic` naming what makes them. Read from the code, the same for every firm; any member of the active firm may read it. The BFF's Workflows page reads it instead of keeping its own list.
         */
        get: operations["listRecordKinds"];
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
        RecordKindsPage: {
            kinds: components["schemas"]["RecordKindLifecycle"][];
        };
        /** @description One record type's lifecycle (AF52) */
        RecordKindLifecycle: {
            /**
             * @description The record `type` on the wire
             * @example job
             */
            type: string;
            /** @example waiting */
            initialStatus: string;
            /** @description The initial status first, then the others in the machine's order */
            statuses: components["schemas"]["LifecycleStatus"][];
            transitions: components["schemas"]["LifecycleTransition"][];
        };
        LifecycleStatus: {
            key: string;
            /** @enum {string} */
            tone: "neutral" | "info" | "success" | "warning" | "danger";
            /** @description No move leaves this status */
            terminal: boolean;
        };
        LifecycleTransition: {
            /** @example approve */
            key: string;
            from: string[];
            to: string;
            /**
             * @description The catalogue key the move needs
             * @example job.review
             */
            permission: string;
            /** @description The input fields the move asks for */
            input: string[];
            /**
             * @description Set when only the service makes the move, naming what makes it (an event key, a sweep, a received item); a member is never offered it
             * @example billing.firm_invoice.issued.v1
             */
            automatic?: string;
        };
        VersionInfo: {
            /** @example accounting-service */
            service: string;
            /**
             * @description `dev` when not set
             * @example 1.0.0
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
        /**
         * @description Why the request was refused: the closed list `denyReasons` of contracts/permissions/catalogue.yaml
         *     (`pnpm contracts:check` keeps this enum equal to it). `not_found` is answered 404; every other reason is a
         *     403 with the reason as `code`. `reviewer_must_differ` comes from a state machine guard, not the permission check.
         * @enum {string}
         */
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch" | "filer_not_authorised";
        /** @description A 403 from the permission check or a guard */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
        };
        /**
         * @description Why a record no longer changes. Open list; the client shows an unknown code with a generic text.
         * @enum {string}
         */
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked" | "aml_submitted" | "aml_approved" | "aml_rejected" | "vat_period_checked" | "vat_period_closed" | "payroll_run_checked" | "payroll_run_closed";
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate" | "duplicate_entry" | "entries_changed" | "retention_running" | "payroll_month_locked" | "payroll_not_computed";
            lockReason?: components["schemas"]["LockReason"];
            /** @description Why a delete is not allowed (`not_draft`) */
            reason?: string;
            /** @description With `record_changed` */
            currentVersion?: number;
            /** @description With `payroll_month_locked` */
            months?: string[];
        };
        /** @description The record's state. `key` is an open enum per record type; `label` comes from the BFF copy catalogue (services send the key only and leave `label` out). */
        Status: {
            /** @example review */
            key: string;
            /** @example In review */
            label?: string;
            /** @enum {string} */
            tone: "neutral" | "info" | "success" | "warning" | "danger";
        };
        /** @description Something this caller may do to the record now. The server decides; the client never hard-codes guards. */
        Action: {
            /** @example approve */
            key: string;
            /** @description Added by the BFF */
            label?: string;
            /** @enum {string} */
            kind: "transition" | "edit" | "delete" | "command";
            /** @description Target status key of a transition */
            to?: string;
            /** @description Fields the action asks for (`comment`, `nraNumber`, `filedAt`) */
            input?: string[];
        };
        Lock: {
            reason: components["schemas"]["LockReason"];
            /** Format: date-time */
            since?: string;
        } | null;
        /**
         * @description Every firm record has this shape (libs/records). `data` holds the record's own fields (the `*Data` schema
         *     of its type); `version` goes back in `If-Match`; `links` are relative paths.
         */
        RecordEnvelope: {
            /** Format: uuid */
            id: string;
            /** @example job */
            type: string;
            version: number;
            /** Format: uuid */
            firmId: string;
            data: Record<string, unknown>;
            status: components["schemas"]["Status"];
            actions: components["schemas"]["Action"][];
            lock: components["schemas"]["Lock"];
            links?: {
                [key: string]: string;
            };
            /** Format: date-time */
            createdAt?: string;
            /** Format: date-time */
            updatedAt?: string;
        };
        RecordPage: {
            items: components["schemas"]["RecordEnvelope"][];
            nextCursor: string | null;
            /** @description Records per status key for the filter chips (first page only) */
            counts?: {
                [key: string]: number;
            };
        };
        TransitionRequest: {
            /** @description Target status key (one of the record's `actions`) */
            to: string;
            /** @description The fields the action asks for */
            input?: {
                [key: string]: unknown;
            };
        };
        HistoryPage: {
            items: components["schemas"]["HistoryLine"][];
            nextCursor: string | null;
        };
        /** @description One change. Field values are not repeated here when they hold personal data; `changes` names the fields. */
        HistoryLine: {
            /** Format: date-time */
            at: string;
            /** @description Member id, contact id or `system` */
            actorId: string;
            /** @enum {string} */
            kind: "created" | "edited" | "transition" | "deleted" | "restored" | "comment" | "system";
            /** @description Status key before a transition */
            from?: string;
            /** @description Status key after a transition */
            to?: string;
            changes?: string[];
            note?: string;
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /** @description Stable machine-readable code */
            code: string;
            detail?: string;
            requestId?: string;
            errors?: {
                field: string;
                code: string;
            }[];
        };
        /**
         * @description An amount with two places
         * @example 100.00
         */
        Decimal: string;
        /**
         * @description Amounts by the pack's column or cell number
         * @example {
         *       "11": "100.00",
         *       "12": "20.00"
         *     }
         */
        DecimalMap: {
            [key: string]: components["schemas"]["Decimal"];
        };
        BgEn: {
            bg: string;
            en: string;
        };
        /** @description Something tax-engine wants said: an unconfirmed rule, a check it could not make, a question for a person */
        EngineNote: {
            key: string;
            text: components["schemas"]["BgEn"];
        };
        VatRegistration: {
            vatNumber: string;
            /** @description The pack's code of the ground of registration */
            ground: string;
            /** Format: date */
            from: string;
            /** Format: date */
            to?: string | null;
            address?: string | null;
        };
        VatSettings: {
            /** Format: date */
            from: string;
            /** Format: date */
            to?: string | null;
            /**
             * @default monthly
             * @enum {string}
             */
            periodKind: "monthly" | "quarterly";
            cashAccounting?: boolean;
            intrastatArrivals?: boolean;
            intrastatDispatches?: boolean;
            oss?: boolean;
        };
        /** @description The coefficient of partial credit, 0 to 1, as the accountant determined it */
        CreditCoefficient: {
            year: number;
            value: components["schemas"]["Decimal"];
            /** @description Set once the year is over; it wins over the running one */
            final?: boolean;
        };
        Branch: {
            number: number;
            name?: string | null;
            /** Format: date */
            from: string;
            /** Format: date */
            to?: string | null;
        };
        /** @description Who signs for the entity. The personal number is never kept */
        Representative: {
            name: string;
            /** @enum {string} */
            capacity: "authorised" | "representative";
            /** Format: date */
            from: string;
            /** Format: date */
            to?: string | null;
            town?: string | null;
            postCode?: string | null;
            address?: string | null;
        };
        PayrollFacts: {
            hasEmployees: boolean;
            activityCode?: string | null;
            /**
             * @description The guarantee fund covers the employer (field 29 of declaration 1)
             * @default false
             */
            guaranteeFund: boolean;
            /** Format: date */
            from: string;
            /** Format: date */
            to?: string | null;
        };
        CompanyYear: {
            year: number;
            netSales?: components["schemas"]["Decimal"] | null;
            assets?: components["schemas"]["Decimal"] | null;
            averageStaff?: number | null;
        };
        AccountingProfileData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            vatRegistrations: components["schemas"]["VatRegistration"][];
            vatSettings: components["schemas"]["VatSettings"][];
            creditCoefficients: components["schemas"]["CreditCoefficient"][];
            branches: components["schemas"]["Branch"][];
            representatives: components["schemas"]["Representative"][];
            payroll: components["schemas"]["PayrollFacts"][];
            companyYears: components["schemas"]["CompanyYear"][];
            firstInactiveYear: number | null;
        };
        AccountingProfileCreate: {
            /** Format: uuid */
            entityId: string;
            vatRegistrations?: components["schemas"]["VatRegistration"][];
            vatSettings?: components["schemas"]["VatSettings"][];
            creditCoefficients?: components["schemas"]["CreditCoefficient"][];
            branches?: components["schemas"]["Branch"][];
            representatives?: components["schemas"]["Representative"][];
            payroll?: components["schemas"]["PayrollFacts"][];
            companyYears?: components["schemas"]["CompanyYear"][];
            firstInactiveYear?: number | null;
        };
        AccountingProfilePatch: {
            vatRegistrations?: components["schemas"]["VatRegistration"][];
            vatSettings?: components["schemas"]["VatSettings"][];
            creditCoefficients?: components["schemas"]["CreditCoefficient"][];
            branches?: components["schemas"]["Branch"][];
            representatives?: components["schemas"]["Representative"][];
            payroll?: components["schemas"]["PayrollFacts"][];
            companyYears?: components["schemas"]["CompanyYear"][];
            firstInactiveYear?: number | null;
        };
        AccountingProfile: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["AccountingProfileData"];
            status?: {
                /** @enum {unknown} */
                key?: "active" | "archived";
            };
        };
        AccountingProfilePage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["AccountingProfile"][];
        };
        AccountingProfileOnDay: {
            /** Format: date */
            on: string;
            vatRegistration?: components["schemas"]["VatRegistration"] | null;
            vatSettings?: components["schemas"]["VatSettings"] | null;
            creditCoefficient?: components["schemas"]["Decimal"] | null;
            branches: components["schemas"]["Branch"][];
            representative?: components["schemas"]["Representative"] | null;
            payroll?: components["schemas"]["PayrollFacts"] | null;
            companyYear?: components["schemas"]["CompanyYear"] | null;
        };
        ErasureRequest: {
            /** @default true */
            dryRun: boolean;
        };
        ErasureResult: {
            dryRun: boolean;
            periods: number;
            entries: number;
            snapshots: number;
            /**
             * Format: date
             * @description The last day of the retention; null while the client is active
             */
            keepUntil: string | null;
            /** @description Null when the entity has no payroll records */
            payroll?: components["schemas"]["PayrollErasure"] | null;
        };
        AccountingSettings: {
            version: number;
            /** @description A second person approves a month before it is closed (default true) */
            requireApproval: boolean;
            /** Format: date-time */
            updatedAt?: string | null;
        };
        AccountingSettingsChange: {
            version: number;
            requireApproval: boolean;
        };
        /** @example 2026-03 */
        Month: string;
        VatStep: {
            /** Format: date-time */
            at: string;
            /** @description Member id */
            by: string;
        };
        VatFiling: {
            incomingNumber: string;
            /** Format: date */
            date: string;
            /** Format: date-time */
            at: string;
            by: string;
        };
        VatPeriodData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            period: components["schemas"]["Month"];
            enteredCells: components["schemas"]["DecimalMap"];
            /** @description Null means the amount the previous month's close carried on */
            carriedCredit?: components["schemas"]["Decimal"] | null;
            checked?: components["schemas"]["VatStep"] | null;
            approved?: components["schemas"]["VatStep"] | null;
            closed?: components["schemas"]["VatStep"] | null;
            filed?: components["schemas"]["VatFiling"] | null;
            reopenReason?: string | null;
            /** @description How often it was closed */
            closes: number;
            /** @description A return of the month was filed before it was reopened */
            filedBefore: boolean;
        };
        VatPeriodCreate: {
            /** Format: uuid */
            entityId: string;
            period: components["schemas"]["Month"];
        };
        VatPeriodPatch: {
            enteredCells?: components["schemas"]["DecimalMap"];
            carriedCredit?: components["schemas"]["Decimal"] | null;
        };
        VatPeriod: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["VatPeriodData"];
            status?: {
                /** @enum {unknown} */
                key?: "open" | "checked" | "approved" | "closed" | "filed";
            };
        };
        VatPeriodPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["VatPeriod"][];
        };
        /** @enum {string} */
        VatLedgerKey: "sales" | "purchases";
        /** @enum {string} */
        VatEntrySource: "typed" | "document" | "import";
        VatEntryData: {
            /** Format: uuid */
            periodId: string;
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            ledger: components["schemas"]["VatLedgerKey"];
            /**
             * @description The pack's code of the document type
             * @example 01
             */
            documentType: string;
            documentNumber: string;
            /** Format: date */
            documentDate?: string | null;
            /** Format: date */
            taxEventDate?: string | null;
            branch?: number | null;
            partnerId?: string | null;
            partnerName?: string | null;
            subject?: string | null;
            operationKind?: string | null;
            expenseKind?: string | null;
            amounts: components["schemas"]["DecimalMap"];
            acceptDuplicate: boolean;
            /** @description Other entries of the entity with the same partner, type and number */
            duplicates: number;
            source: components["schemas"]["VatEntrySource"];
            /** Format: uuid */
            documentId?: string | null;
            documentVersion?: number | null;
            /** Format: uuid */
            importId?: string | null;
            needsPerson: string[];
            /** @description Given when the month is closed */
            orderNo?: number | null;
            createdBy: string;
        };
        VatEntryCreate: {
            /** Format: uuid */
            periodId: string;
            ledger: components["schemas"]["VatLedgerKey"];
            /**
             * @description The pack's code of the document type
             * @example 01
             */
            documentType: string;
            documentNumber?: string;
            /** Format: date */
            documentDate?: string | null;
            /** Format: date */
            taxEventDate?: string | null;
            branch?: number | null;
            partnerId?: string | null;
            partnerName?: string | null;
            subject?: string | null;
            operationKind?: string | null;
            expenseKind?: string | null;
            amounts?: components["schemas"]["DecimalMap"];
            acceptDuplicate?: boolean;
            /** Format: uuid */
            documentId?: string | null;
            documentVersion?: number | null;
        };
        VatEntryPatch: {
            ledger?: components["schemas"]["VatLedgerKey"];
            /**
             * @description The pack's code of the document type
             * @example 01
             */
            documentType?: string;
            documentNumber?: string;
            /** Format: date */
            documentDate?: string | null;
            /** Format: date */
            taxEventDate?: string | null;
            branch?: number | null;
            partnerId?: string | null;
            partnerName?: string | null;
            subject?: string | null;
            operationKind?: string | null;
            expenseKind?: string | null;
            amounts?: components["schemas"]["DecimalMap"];
            acceptDuplicate?: boolean;
        };
        VatEntry: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["VatEntryData"];
            status?: {
                /** @enum {unknown} */
                key?: "draft" | "ready" | "excluded";
            };
        };
        VatEntryPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["VatEntry"][];
        };
        VatBulkRequest: {
            /** @enum {string} */
            action: "mark_ready" | "exclude" | "mark_draft";
            ids: string[];
        };
        VatBulkEntryResult: {
            /** Format: uuid */
            id: string;
            status?: string | null;
            problem?: string | null;
        };
        VatBulkResult: {
            done: number;
            failed: number;
            results: components["schemas"]["VatBulkEntryResult"][];
        };
        VatPostingPartner: {
            country?: string | null;
            vatNumber?: string | null;
            identifier?: string | null;
            name?: string | null;
        };
        VatPostingLine: {
            rate?: string | null;
            base: components["schemas"]["Decimal"];
            vat?: components["schemas"]["Decimal"] | null;
            noVatReason?: string | null;
        };
        /** @description A confirmed document's facts in the codes of tax-engine's `VatPostingRequest` */
        VatPostingRequest: {
            /** Format: uuid */
            documentId: string;
            documentVersion: number;
            /** @description The document kind of tax-engine `VatPostingRequest` */
            kind: string;
            side: string;
            documentNumber: string;
            /** Format: date */
            documentDate: string;
            /** Format: date */
            taxEventDate?: string | null;
            partner: components["schemas"]["VatPostingPartner"];
            subject?: string | null;
            supply?: string | null;
            privateUse?: boolean | null;
            operationKind?: string | null;
            credit?: string | null;
            expenseKind?: string | null;
            lines: components["schemas"]["VatPostingLine"][];
            protocolNumber?: string | null;
            /** Format: date */
            protocolDate?: string | null;
            /** @description Only show the proposal */
            dryRun?: boolean | null;
        };
        VatRowFields: {
            ledger: components["schemas"]["VatLedgerKey"];
            /**
             * @description The pack's code of the document type
             * @example 01
             */
            documentType: string;
            documentNumber: string;
            /** Format: date */
            documentDate?: string | null;
            /** Format: date */
            taxEventDate?: string | null;
            branch?: number | null;
            partnerId?: string | null;
            partnerName?: string | null;
            subject?: string | null;
            operationKind?: string | null;
            expenseKind?: string | null;
            amounts: components["schemas"]["DecimalMap"];
            acceptDuplicate?: boolean;
        };
        VatProposedRow: {
            fields: components["schemas"]["VatRowFields"];
            month?: components["schemas"]["Month"] | null;
            reasons: components["schemas"]["BgEn"][];
            legalRefs: string[];
            /** @description The rule behind it is not confirmed yet */
            verify: boolean;
        };
        VatPostedDocument: {
            currency: string;
            packVersion: string;
            rows: components["schemas"]["VatProposedRow"][];
            protocolRequired: boolean;
            needsPerson: boolean;
            personReasons: components["schemas"]["EngineNote"][];
            entries: components["schemas"]["VatEntry"][];
        };
        VatSourceFile: {
            name: string;
            contentBase64: string;
        };
        VatImportRequest: {
            files: components["schemas"]["VatSourceFile"][];
        };
        VatFinding: {
            code: string;
            /** @enum {string} */
            severity: "blocks_filing" | "warning";
            ledger?: string | null;
            row?: number | null;
            entryId?: string | null;
            column?: string | null;
            cell?: string | null;
            file?: string | null;
            text: components["schemas"]["BgEn"];
            legalRef?: string | null;
        };
        VatImport: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            periodId: string;
            checksum: string;
            files: string[];
            entries: number;
            duplicates: number;
            declaredCells: components["schemas"]["DecimalMap"];
            findings: components["schemas"]["VatFinding"][];
            /** Format: date-time */
            createdAt: string;
        };
        VatReturnCell: {
            cell: string;
            name: components["schemas"]["BgEn"];
            amount: components["schemas"]["Decimal"];
            /** @description A person gave it */
            entered: boolean;
            explanation: components["schemas"]["BgEn"];
            verify: boolean;
        };
        VatLedgerTotals: {
            rows: number;
            columns: components["schemas"]["DecimalMap"];
        };
        VatViesLine: {
            number: number;
            partnerVatNumber: string;
            goods: components["schemas"]["Decimal"];
            triangular: components["schemas"]["Decimal"];
            services: components["schemas"]["Decimal"];
        };
        VatReturnOutcome: {
            outcome: string;
            payable: components["schemas"]["Decimal"];
            refundRequested: components["schemas"]["Decimal"];
            carriedBefore: components["schemas"]["Decimal"];
            carriedAfter: components["schemas"]["Decimal"];
        };
        /** @description The return as tax-engine computed it; nothing here is computed by this service */
        VatReturn: {
            /** @example EUR */
            currency: string;
            packVersion: string;
            packChecksum: string;
            /** @description A finding blocks filing */
            blocked: boolean;
            cells: components["schemas"]["VatReturnCell"][];
            sales: components["schemas"]["VatLedgerTotals"];
            purchases: components["schemas"]["VatLedgerTotals"];
            viesRequired: boolean;
            vies: components["schemas"]["VatViesLine"][];
            outcome: components["schemas"]["VatReturnOutcome"];
            findings: components["schemas"]["VatFinding"][];
            verify: components["schemas"]["EngineNote"][];
            notChecked: components["schemas"]["EngineNote"][];
        };
        /** @description One ledger; totals are the plain sums of the ready entries */
        VatLedgerSummary: {
            /** @description Entries by status */
            counts: {
                [key: string]: number;
            };
            duplicates: number;
            totals: components["schemas"]["DecimalMap"];
        };
        VatMissingItem: {
            /** @description Open list: draft_entries, duplicate_entries, previous_month_open, representative, no_entries */
            code: string;
            count: number;
            /** @description The month cannot be checked without it */
            blocking: boolean;
        };
        VatMonthView: {
            period: components["schemas"]["VatPeriod"];
            sales: components["schemas"]["VatLedgerSummary"];
            purchases: components["schemas"]["VatLedgerSummary"];
            missing: components["schemas"]["VatMissingItem"][];
            return: components["schemas"]["VatReturn"] | null;
            engineProblem?: string | null;
            snapshotRevision?: number | null;
        };
        VatSnapshotFileInfo: {
            name: string;
            records: number;
            sha256: string;
        };
        VatSnapshot: {
            revision: number;
            packVersion: string;
            packChecksum: string;
            currency: string;
            /** @description SHA-256 over the cells and the files */
            checksum: string;
            /** Format: date-time */
            closedAt: string;
            closedBy: string;
            files: components["schemas"]["VatSnapshotFileInfo"][];
            return: components["schemas"]["VatReturn"];
        };
        VatSnapshotList: {
            items: components["schemas"]["VatSnapshot"][];
        };
        /** @description One person who works for a client employer; the identifier is masked */
        PayrollPersonData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            firstName: string;
            middleName: string | null;
            lastName: string;
            /**
             * @description Born before 1 January 1960 or later: decides the pension fund contribution
             * @enum {string}
             */
            birthGroup: "BEFORE_1960" | "AFTER_1959";
            /**
             * @description The number of a citizen, of a foreigner, or one the tax authority issued
             * @enum {string|null}
             */
            identifierKind: "personal_number" | "foreigner_number" | "revenue_number" | null;
            /** @example ******0000 */
            identifierMasked: string | null;
            /** @description 50 percent or more reduced working capacity; only yes or no, never why */
            reducedCapacity: boolean;
            pensioner: boolean;
            /** @description A pensioner who chose to be insured for pension */
            pensionByChoice: boolean;
            /** @description Never a diagnosis or another medical detail */
            notes: string | null;
        };
        PayrollPersonCreate: {
            /** Format: uuid */
            entityId: string;
            firstName: string;
            middleName?: string | null;
            lastName: string;
            /**
             * @description Born before 1 January 1960 or later: decides the pension fund contribution
             * @enum {string}
             */
            birthGroup: "BEFORE_1960" | "AFTER_1959";
            /**
             * @description The number of a citizen, of a foreigner, or one the tax authority issued
             * @enum {string|null}
             */
            identifierKind?: "personal_number" | "foreigner_number" | "revenue_number" | null;
            /** @description Stored sealed; answered masked */
            identifier?: string | null;
            /** @description 50 percent or more reduced working capacity; only yes or no, never why */
            reducedCapacity?: boolean;
            pensioner?: boolean;
            /** @description A pensioner who chose to be insured for pension */
            pensionByChoice?: boolean;
            /** @description Never a diagnosis or another medical detail */
            notes?: string | null;
        };
        /** @description JSON merge patch: only what changes */
        PayrollPersonPatch: {
            firstName?: string;
            middleName?: string | null;
            lastName?: string;
            /**
             * @description Born before 1 January 1960 or later: decides the pension fund contribution
             * @enum {string}
             */
            birthGroup?: "BEFORE_1960" | "AFTER_1959";
            /**
             * @description The number of a citizen, of a foreigner, or one the tax authority issued
             * @enum {string|null}
             */
            identifierKind?: "personal_number" | "foreigner_number" | "revenue_number" | null;
            /** @description Stored sealed; answered masked */
            identifier?: string | null;
            /** @description 50 percent or more reduced working capacity; only yes or no, never why */
            reducedCapacity?: boolean;
            pensioner?: boolean;
            /** @description A pensioner who chose to be insured for pension */
            pensionByChoice?: boolean;
            /** @description Never a diagnosis or another medical detail */
            notes?: string | null;
        };
        PayrollPerson: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["PayrollPersonData"];
        };
        /** @description A person in a list: no identifier, no health or pension fact, no note */
        PayrollPersonSummary: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            firstName: string;
            middleName: string | null;
            lastName: string;
            /**
             * @description Born before 1 January 1960 or later: decides the pension fund contribution
             * @enum {string}
             */
            birthGroup: "BEFORE_1960" | "AFTER_1959";
        };
        PayrollPersonListed: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["PayrollPersonSummary"];
        };
        PayrollPersonPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["PayrollPersonListed"][];
        };
        /** @description What a contract says from a day on. Codes are those of tax-engine's payroll layout */
        PayrollContractTerms: {
            /**
             * Format: date
             * @description The first day these terms hold
             */
            from: string;
            agreementNumber?: string | null;
            /** @description Agreed basic pay of a full month */
            basicPay: components["schemas"]["Decimal"];
            /**
             * @description Decimal hours
             * @default 8
             */
            statutoryDailyHours: string;
            /**
             * @description Less than the statutory hours: part time
             * @default 8
             */
            agreedDailyHours: string;
            /** @description `insuredKinds` of the layout */
            insuredKind: string;
            /** @default 3 */
            category: number;
            /** @description Row of the minimum insurable income table */
            floorRow?: number | null;
            /** @description Column of the same table */
            professionGroup?: number | null;
            /** @description Only when it is not the main activity of the profile */
            accidentActivity?: string | null;
            /** @description National classification of occupations */
            positionCode?: string | null;
            positionName?: string | null;
            /** @description Field 12.2 of declaration 1 */
            personActivity?: string | null;
            disabilityEnterprise?: boolean;
            /**
             * Format: date
             * @description The day recognised service is counted from; null: no supplement for seniority
             */
            seniorityFrom?: string | null;
            /** @description Percent a year; the legal minimum when left out */
            seniorityPercent?: components["schemas"]["Decimal"] | null;
        };
        /** @description An employment contract with every agreement that changed it */
        PayrollContractData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            personId: string;
            number: string;
            /** Format: date */
            signedOn: string | null;
            /** Format: date */
            startedOn: string;
            /** Format: date */
            endedOn: string | null;
            /** @description The main employment contract of the person */
            main: boolean;
            /**
             * Format: date
             * @description The start as the employment register has it
             */
            registerStartedOn: string | null;
            /** Format: date */
            registerEndedOn: string | null;
            terms: components["schemas"]["PayrollContractTerms"][];
        };
        PayrollContractCreate: {
            /** Format: uuid */
            personId: string;
            number: string;
            /** Format: date */
            signedOn?: string | null;
            /** Format: date */
            startedOn: string;
            /** Format: date */
            endedOn?: string | null;
            /** @description The main employment contract of the person */
            main?: boolean;
            /**
             * Format: date
             * @description The start as the employment register has it
             */
            registerStartedOn?: string | null;
            /** Format: date */
            registerEndedOn?: string | null;
            terms: components["schemas"]["PayrollContractTerms"][];
        };
        /** @description JSON merge patch: only what changes */
        PayrollContractPatch: {
            /** Format: uuid */
            personId?: string;
            number?: string;
            /** Format: date */
            signedOn?: string | null;
            /** Format: date */
            startedOn?: string;
            /** Format: date */
            endedOn?: string | null;
            /** @description The main employment contract of the person */
            main?: boolean;
            /**
             * Format: date
             * @description The start as the employment register has it
             */
            registerStartedOn?: string | null;
            /** Format: date */
            registerEndedOn?: string | null;
            terms?: components["schemas"]["PayrollContractTerms"][];
        };
        PayrollContract: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["PayrollContractData"];
        };
        PayrollContractPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["PayrollContract"][];
        };
        PayrollAmendment: {
            /** Format: date */
            from: string;
            /** @description JSON merge patch over `PayrollContractTerms` */
            changes: {
                [key: string]: unknown;
            };
        };
        /** @description Days not worked under one contract; no diagnosis, no sick note number, no reason */
        PayrollAbsenceData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            contractId: string;
            /** @description `absences` of the layout */
            kind: string;
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            /** @description The sick note continues an earlier one */
            continuation: boolean;
            /** @description Health insurance is paid on another ground */
            insuredElsewhere: boolean;
            /** @description Average daily pay of a leave, or what the employer pays for a sick day */
            dailyPay: components["schemas"]["Decimal"] | null;
        };
        PayrollAbsenceCreate: {
            /** Format: uuid */
            contractId: string;
            /** @description `absences` of the layout */
            kind: string;
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            /** @description The sick note continues an earlier one */
            continuation?: boolean;
            /** @description Health insurance is paid on another ground */
            insuredElsewhere?: boolean;
            /** @description Average daily pay of a leave, or what the employer pays for a sick day */
            dailyPay?: components["schemas"]["Decimal"] | null;
        };
        /** @description JSON merge patch: only what changes */
        PayrollAbsencePatch: {
            /** Format: uuid */
            contractId?: string;
            /** @description `absences` of the layout */
            kind?: string;
            /** Format: date */
            from?: string;
            /** Format: date */
            to?: string;
            /** @description The sick note continues an earlier one */
            continuation?: boolean;
            /** @description Health insurance is paid on another ground */
            insuredElsewhere?: boolean;
            /** @description Average daily pay of a leave, or what the employer pays for a sick day */
            dailyPay?: components["schemas"]["Decimal"] | null;
        };
        PayrollAbsence: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["PayrollAbsenceData"];
        };
        PayrollAbsencePage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["PayrollAbsence"][];
        };
        /** @description One payment under a civil contract */
        PayrollCivilPaymentData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            personId: string;
            /** @description `civilKinds` of the layout */
            kind: string;
            contractNumber: string | null;
            /** Format: date */
            contractDate: string | null;
            amount: components["schemas"]["Decimal"];
            /**
             * Format: date
             * @description Decides the month
             */
            paidOn: string;
            /** @description Days of work (declaration 1) */
            days: number | null;
            /** @description With another payer; a contract with this employer is known */
            insuredElsewhere: boolean;
            /** @description The person declared that they insure themselves */
            selfInsured: boolean;
            withholdInFourthQuarter: boolean;
        };
        PayrollCivilPaymentCreate: {
            /** Format: uuid */
            personId: string;
            /** @description `civilKinds` of the layout */
            kind: string;
            contractNumber?: string | null;
            /** Format: date */
            contractDate?: string | null;
            amount: components["schemas"]["Decimal"];
            /**
             * Format: date
             * @description Decides the month
             */
            paidOn: string;
            /** @description Days of work (declaration 1) */
            days?: number | null;
            /** @description With another payer; a contract with this employer is known */
            insuredElsewhere?: boolean;
            /** @description The person declared that they insure themselves */
            selfInsured?: boolean;
            withholdInFourthQuarter?: boolean;
        };
        /** @description JSON merge patch: only what changes */
        PayrollCivilPaymentPatch: {
            /** Format: uuid */
            personId?: string;
            /** @description `civilKinds` of the layout */
            kind?: string;
            contractNumber?: string | null;
            /** Format: date */
            contractDate?: string | null;
            amount?: components["schemas"]["Decimal"];
            /**
             * Format: date
             * @description Decides the month
             */
            paidOn?: string;
            /** @description Days of work (declaration 1) */
            days?: number | null;
            /** @description With another payer; a contract with this employer is known */
            insuredElsewhere?: boolean;
            /** @description The person declared that they insure themselves */
            selfInsured?: boolean;
            withholdInFourthQuarter?: boolean;
        };
        PayrollCivilPayment: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["PayrollCivilPaymentData"];
        };
        PayrollCivilPaymentPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["PayrollCivilPayment"][];
        };
        /** @description Tax withheld by the day of the final payment, by month of payment */
        PayrollTaxPaid: {
            month: components["schemas"]["Month"];
            withheld: components["schemas"]["Decimal"];
            advance?: components["schemas"]["Decimal"] | null;
        };
        /** @description What one account of the tax authority is owed; the product never starts a payment */
        PayrollAccountSum: {
            /** @enum {string} */
            account: "social" | "pension_funds" | "health" | "tax";
            amount: components["schemas"]["Decimal"];
        };
        /** @description Sums over everyone of the amounts tax-engine computed */
        PayrollRunTotals: {
            people: number;
            gross: components["schemas"]["Decimal"];
            nonTaxable: components["schemas"]["Decimal"];
            employeeContributions: components["schemas"]["Decimal"];
            tax: components["schemas"]["Decimal"];
            deductions: components["schemas"]["Decimal"];
            net: components["schemas"]["Decimal"];
            employerContributions: components["schemas"]["Decimal"];
            employerCost: components["schemas"]["Decimal"];
            accounts: components["schemas"]["PayrollAccountSum"][];
        };
        /** @description The last computation */
        PayrollComputed: {
            /** Format: date-time */
            at: string;
            by: string;
            currency: string;
            /** @description A finding keeps the month from being filed */
            blocked: boolean;
            totals: components["schemas"]["PayrollRunTotals"];
        };
        /** @description One payroll month of an employer */
        PayrollRunData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            period: components["schemas"]["Month"];
            /** @description The month the pay was paid in; the same month when left out */
            paidIn: components["schemas"]["Month"] | null;
            /** @description Pay that was accrued but not paid */
            notAccrued: boolean;
            taxPaid: components["schemas"]["PayrollTaxPaid"][];
            computed: components["schemas"]["PayrollComputed"] | null;
            checked: components["schemas"]["VatStep"] | null;
            approved: components["schemas"]["VatStep"] | null;
            closed: components["schemas"]["VatStep"] | null;
            filed: components["schemas"]["VatFiling"] | null;
            reopenReason: string | null;
            closes: number;
            /** @description The next filing is a correction */
            filedBefore: boolean;
            /** @description The close the last filing was made from */
            filedRevision: number | null;
        };
        PayrollRunCreate: {
            /** Format: uuid */
            entityId: string;
            period: components["schemas"]["Month"];
        };
        /** @description JSON merge patch */
        PayrollRunPatch: {
            /** @description The month the pay was paid in; the same month when left out */
            paidIn?: components["schemas"]["Month"] | null;
            /** @description Pay that was accrued but not paid */
            notAccrued?: boolean;
            taxPaid?: components["schemas"]["PayrollTaxPaid"][];
        };
        PayrollRun: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["PayrollRunData"];
        };
        PayrollRunPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["PayrollRun"][];
        };
        PayrollKindAmount: {
            kind: string;
            amount: components["schemas"]["Decimal"];
            /** @description A deduction the worker agreed to in writing */
            consent?: boolean;
        };
        /** @description What a person enters for one contract in one month; the rest comes from the contract and the absences */
        PayrollInputValues: {
            /** @description `payItems` of the layout */
            items?: components["schemas"]["PayrollKindAmount"][];
            /** @description `deductions` of the layout */
            deductions?: components["schemas"]["PayrollKindAmount"][];
            /** @description Only when they are not those of the calendar */
            daysWorked?: number | null;
            hoursWorked?: number | null;
            overtimeHours?: number | null;
            averagingMonths?: number | null;
            averagingOrder?: number | null;
            /** @description Insurable income of the month with another employer, before this one */
            insurableElsewhere?: components["schemas"]["Decimal"] | null;
            garnishmentLimit?: components["schemas"]["Decimal"] | null;
            leaveBalance?: number | null;
            /** @description Unpaid leave earlier in the year, in working days */
            unpaidDaysBefore?: number;
            /** @description A large change of the gross is explained */
            changeExplained?: boolean;
        };
        PayrollContractInput: {
            /** Format: uuid */
            contractId: string;
            /** Format: uuid */
            personId: string;
            personName: string;
            contractNumber: string;
            /** @description False: nothing was entered yet */
            entered: boolean;
            input: components["schemas"]["PayrollInputValues"];
        };
        PayrollInputList: {
            items: components["schemas"]["PayrollContractInput"][];
        };
        /** @description One line of the payroll sheet */
        PayslipSummary: {
            /** Format: uuid */
            ref: string;
            /** @enum {string} */
            kind: "employment" | "civil";
            /** Format: uuid */
            personId: string;
            personName: string;
            contractNumber: string | null;
            gross: components["schemas"]["Decimal"];
            employeeContributions: components["schemas"]["Decimal"];
            tax: components["schemas"]["Decimal"];
            net: components["schemas"]["Decimal"];
            employerCost: components["schemas"]["Decimal"];
            blocked: boolean;
        };
        PayslipList: {
            /** @description The close these are of; null: the last computation */
            revision: number | null;
            currency: string;
            items: components["schemas"]["PayslipSummary"][];
            totals: components["schemas"]["PayrollRunTotals"];
        };
        /** @description The rule pack an answer was computed with */
        PayrollPackInfo: {
            currency: string;
            packVersion: string;
            packChecksum: string;
        };
        /** @description A part of the month one basic pay holds in */
        PayrollPayPart: {
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            basicPay: components["schemas"]["Decimal"];
            workedDays: number;
        };
        PayrollAbsenceDays: {
            kind: string;
            /** @description Working days */
            days: number;
            continuation: boolean;
            insuredElsewhere: boolean;
            dailyPay: components["schemas"]["Decimal"] | null;
        };
        PayrollPayDays: {
            working: number;
            contract: number;
            worked: number;
            insured: number;
        };
        /** @description One amount of pay with how it was made */
        PayrollPayLine: {
            kind: string;
            name: components["schemas"]["BgEn"];
            days: number | null;
            base: components["schemas"]["Decimal"] | null;
            percent: components["schemas"]["Decimal"] | null;
            amount: components["schemas"]["Decimal"];
            insurable: boolean;
            taxable: boolean;
            paid: boolean;
            explanation: components["schemas"]["BgEn"] | null;
            legalRef: string | null;
        };
        PayrollContributionLine: {
            kind: string;
            name: components["schemas"]["BgEn"];
            base: components["schemas"]["Decimal"];
            employerPercent: components["schemas"]["Decimal"];
            employeePercent: components["schemas"]["Decimal"];
            employer: components["schemas"]["Decimal"];
            employee: components["schemas"]["Decimal"];
            explanation: components["schemas"]["BgEn"];
            legalRef: string | null;
        };
        PayrollInsurableIncome: {
            pay: components["schemas"]["Decimal"];
            floorFullMonth: components["schemas"]["Decimal"] | null;
            floor: components["schemas"]["Decimal"];
            cap: components["schemas"]["Decimal"];
            /** @description What earlier grounds left of the cap */
            capLeft: string;
            amount: components["schemas"]["Decimal"];
            reason: string;
        };
        PayrollIncomeTax: {
            taxable: components["schemas"]["Decimal"];
            contributions: components["schemas"]["Decimal"];
            relief: components["schemas"]["Decimal"];
            base: components["schemas"]["Decimal"];
            percent: components["schemas"]["Decimal"];
            amount: components["schemas"]["Decimal"];
            withheld: components["schemas"]["Decimal"];
            explanation: components["schemas"]["BgEn"];
            legalRef: string | null;
        };
        PayrollPayTotals: {
            gross: components["schemas"]["Decimal"];
            nonTaxable: components["schemas"]["Decimal"];
            employeeContributions: components["schemas"]["Decimal"];
            tax: components["schemas"]["Decimal"];
            deductions: components["schemas"]["Decimal"];
            net: components["schemas"]["Decimal"];
            employerContributions: components["schemas"]["Decimal"];
            employerCost: components["schemas"]["Decimal"];
        };
        /** @description A rule the month breaks; never a name, an identifier or an amount */
        PayrollFinding: {
            code: string;
            /** @enum {string} */
            severity: "blocks_filing" | "warning";
            /** @description The contract or payment */
            ref: string | null;
            /** @description Field of declaration 1 */
            field: string | null;
            /** @description Column of declaration 6 */
            column: number | null;
            text: components["schemas"]["BgEn"];
            legalRef: string | null;
        };
        /** @description From gross to net for one employment contract */
        PayrollComputedPay: {
            pack: components["schemas"]["PayrollPackInfo"];
            blocked: boolean;
            days: components["schemas"]["PayrollPayDays"];
            lines: components["schemas"]["PayrollPayLine"][];
            insurable: components["schemas"]["PayrollInsurableIncome"];
            contributions: components["schemas"]["PayrollContributionLine"][];
            tax: components["schemas"]["PayrollIncomeTax"];
            totals: components["schemas"]["PayrollPayTotals"];
            findings: components["schemas"]["PayrollFinding"][];
            verify: components["schemas"]["EngineNote"][];
            notChecked: components["schemas"]["EngineNote"][];
        };
        /** @description A payment under a civil contract */
        PayrollComputedCivil: {
            pack: components["schemas"]["PayrollPackInfo"];
            income: components["schemas"]["Decimal"];
            expensePercent: components["schemas"]["Decimal"];
            expenses: components["schemas"]["Decimal"];
            base: components["schemas"]["Decimal"];
            insurance: string;
            insurable: components["schemas"]["Decimal"];
            contributions: components["schemas"]["PayrollContributionLine"][];
            tax: components["schemas"]["PayrollIncomeTax"];
            employeeContributions: components["schemas"]["Decimal"];
            payerContributions: components["schemas"]["Decimal"];
            paidOut: components["schemas"]["Decimal"];
            payerCost: components["schemas"]["Decimal"];
            verify: components["schemas"]["EngineNote"][];
            notChecked: components["schemas"]["EngineNote"][];
        };
        /** @description One person's pay on one ground: exactly one of `pay` and `civil` */
        Payslip: {
            /** Format: uuid */
            ref: string;
            /** @enum {string} */
            kind: "employment" | "civil";
            /** Format: uuid */
            personId: string;
            personName: string;
            contractNumber: string | null;
            positionName: string | null;
            /** @description More than one when the pay changed inside the month */
            parts: components["schemas"]["PayrollPayPart"][];
            absences: components["schemas"]["PayrollAbsenceDays"][];
            pay: components["schemas"]["PayrollComputedPay"] | null;
            civil: components["schemas"]["PayrollComputedCivil"] | null;
        };
        PayslipDetail: {
            revision: number | null;
            currency: string;
            packVersion: string;
            payslip: components["schemas"]["Payslip"];
        };
        PayrollDeclaration1Row: {
            /** @description The contract or payment; `<id>:deleted` for a row that deletes an earlier one */
            ref: string;
            /** @description By field number of the form; identifiers masked */
            fields: {
                [key: string]: string;
            };
        };
        PayrollDeclaration6Column: {
            paymentKind: string;
            period: components["schemas"]["Month"];
            amounts: components["schemas"]["DecimalMap"];
            /** Format: date */
            date: string;
            correction: string | null;
        };
        PayrollComputedDeclarations: {
            pack: components["schemas"]["PayrollPackInfo"];
            blocked: boolean;
            declaration1: components["schemas"]["PayrollDeclaration1Row"][];
            declaration6: components["schemas"]["PayrollDeclaration6Column"][];
            accounts: components["schemas"]["PayrollAccountSum"][];
            /** @description False: tax-engine makes no file for the tax authority */
            fileAvailable: boolean;
            fileNote: components["schemas"]["BgEn"];
            findings: components["schemas"]["PayrollFinding"][];
            verify: components["schemas"]["EngineNote"][];
            notChecked: components["schemas"]["EngineNote"][];
        };
        PayrollAccountChange: {
            account: string;
            filed: components["schemas"]["Decimal"];
            now: components["schemas"]["Decimal"];
            difference: components["schemas"]["Decimal"];
        };
        /** @description What follows a filed month that changed. Which column of declaration 6 takes the difference, and whether the term for a correction has passed, a person decides */
        PayrollCorrection: {
            /** @description The close that was filed */
            ofRevision: number;
            /** @description Only what must be sent: corrected (К), deleted (З) and new rows */
            declaration1: components["schemas"]["PayrollDeclaration1Row"][];
            accounts: components["schemas"]["PayrollAccountChange"][];
            findings: components["schemas"]["PayrollFinding"][];
            verify: components["schemas"]["EngineNote"][];
        };
        PayrollDeclarationData: {
            revision: number | null;
            declarations: components["schemas"]["PayrollComputedDeclarations"];
            correction: components["schemas"]["PayrollCorrection"] | null;
        };
        PayrollMissingItem: {
            /** @enum {string} */
            code: "no_people" | "person_identifier" | "terms_changed_mid_month" | "too_many_people" | "previous_month_open";
            count: number;
            blocking: boolean;
        };
        /** @description Everything the payroll month's screen shows */
        PayrollRunView: {
            run: components["schemas"]["PayrollRun"];
            missing: components["schemas"]["PayrollMissingItem"][];
            stale: boolean;
            /** @description The close shown; null: the last computation */
            snapshotRevision: number | null;
            payslips: components["schemas"]["PayslipSummary"][];
            findings: components["schemas"]["PayrollFinding"][];
            verify: components["schemas"]["EngineNote"][];
            notChecked: components["schemas"]["EngineNote"][];
            /** @description The declarations also say what corrects the filed month */
            hasCorrection: boolean;
        };
        PayrollSnapshot: {
            revision: number;
            packVersion: string;
            packChecksum: string;
            currency: string;
            totals: components["schemas"]["PayrollRunTotals"];
            /** @description SHA-256 of the kept result */
            checksum: string;
            /** Format: date-time */
            closedAt: string;
            closedBy: string;
        };
        PayrollSnapshotList: {
            items: components["schemas"]["PayrollSnapshot"][];
        };
        /** @description Payroll has its own, longer term; while it runs the accounting profile stays too */
        PayrollErasure: {
            people: number;
            runs: number;
            snapshots: number;
            /** Format: date */
            keepUntil: string | null;
            /** @description This request removed them */
            erased: boolean;
        };
    };
    responses: {
        /** @description Try again shortly: `audit_unavailable` (the decision record could not be written), `practice_unavailable` or `engine_unavailable` */
        Unavailable: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Refused by the permission check or a state machine guard; `code` is a deny reason (`DenyReason`) */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["DenyProblem"];
            };
        };
        /** @description `not_found`: no such record, or the caller may not know it exists (another firm, a restricted client) */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /**
         * @description `record_changed` (stale `If-Match`), `record_locked` (with `lockReason`), `transition_not_allowed`,
         *     `delete_not_allowed` (with `reason`), `duplicate`, `duplicate_entry` (the same document, or the same partner, type
         *     and number), `entries_changed` (the month changed while it was computed), `payroll_month_locked` (with
         *     `months`), `payroll_not_computed` or `retention_running` (with `keepUntil`)
         */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ConflictProblem"];
            };
        };
        /** @description Error (problem details with a stable `code`) */
        Problem: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        RecordId: string;
        /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
        IfMatch: string;
        /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
        IdempotencyKey: string;
        /** @description The `nextCursor` of the previous page (opaque) */
        Cursor: string;
        Limit: number;
    };
    requestBodies: never;
    headers: {
        /** @description The record `version`, quoted */
        ETag: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listAccountingProfiles: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "active" | "archived";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of profiles */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountingProfilePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    createAccountingProfile: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountingProfileCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountingProfile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getAccountingProfile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The profile */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountingProfile"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    updateAccountingProfile: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["AccountingProfilePatch"];
            };
        };
        responses: {
            /** @description The updated profile */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountingProfile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    transitionAccountingProfile: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TransitionRequest"];
            };
        };
        responses: {
            /** @description The profile in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountingProfile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listAccountingProfileHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getAccountingProfileOnDay: {
        parameters: {
            query: {
                date: string;
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The facts that hold on the day; null where none does */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountingProfileOnDay"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    eraseAccountingProfile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ErasureRequest"];
            };
        };
        responses: {
            /** @description What is removed, or would be in a dry run */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErasureResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getAccountingSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountingSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    changeAccountingSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountingSettingsChange"];
            };
        };
        responses: {
            /** @description The settings as they are now */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountingSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    listVatPeriods: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "open" | "checked" | "approved" | "closed" | "filed";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of months */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatPeriodPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    openVatPeriod: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatPeriodCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatPeriod"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    getVatPeriod: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The month */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatPeriod"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteVatPeriod: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    updateVatPeriod: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["VatPeriodPatch"];
            };
        };
        responses: {
            /** @description The updated month */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatPeriod"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    transitionVatPeriod: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TransitionRequest"];
            };
        };
        responses: {
            /** @description The month in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatPeriod"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listVatPeriodHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getVatMonthView: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The month as its screen shows it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatMonthView"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    bulkVatEntries: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatBulkRequest"];
            };
        };
        responses: {
            /** @description How it ended for each entry */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatBulkResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    postVatDocument: {
        parameters: {
            query?: never;
            header?: {
                /** @description Required unless `dryRun` */
                "Idempotency-Key"?: string;
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatPostingRequest"];
            };
        };
        responses: {
            /** @description The proposal and the drafts made from it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatPostedDocument"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    importVatFiles: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatImportRequest"];
            };
        };
        responses: {
            /** @description What was read */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatImport"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listVatSnapshots: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Every close */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatSnapshotList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getVatSnapshotFile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
                revision: number;
                name: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/octet-stream": string;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listVatEntries: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                /** @description VAT month id */
                period?: string;
                ledger?: components["schemas"]["VatLedgerKey"];
                status?: "draft" | "ready" | "excluded";
                source?: components["schemas"]["VatEntrySource"];
                /** @description Part of a document number, partner name or partner number */
                q?: string;
                /** @description Only entries with a twin */
                duplicates?: boolean;
                limit?: number;
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of entries */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatEntryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    createVatEntry: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VatEntryCreate"];
            };
        };
        responses: {
            /** @description Created (a draft) */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatEntry"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getVatEntry: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The entry */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatEntry"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteVatEntry: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    updateVatEntry: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["VatEntryPatch"];
            };
        };
        responses: {
            /** @description The updated entry */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatEntry"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    transitionVatEntry: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TransitionRequest"];
            };
        };
        responses: {
            /** @description The entry in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatEntry"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listVatEntryHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollPeople: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "active" | "archived";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of people */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollPersonPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["Unavailable"];
        };
    };
    createPayrollPerson: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollPersonCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollPerson"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getPayrollPerson: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollPerson"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deletePayrollPerson: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    updatePayrollPerson: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["PayrollPersonPatch"];
            };
        };
        responses: {
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollPerson"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    transitionPayrollPerson: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TransitionRequest"];
            };
        };
        responses: {
            /** @description The person in the new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollPerson"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollPersonHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollContracts: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                /** @description Person id */
                person?: string;
                /** @description Only what touches this month, `YYYY-MM` */
                month?: components["schemas"]["Month"];
                status?: "recorded";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of employment contracts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollContractPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["Unavailable"];
        };
    };
    createPayrollContract: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollContractCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollContract"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getPayrollContract: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollContract"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deletePayrollContract: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    updatePayrollContract: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["PayrollContractPatch"];
            };
        };
        responses: {
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollContract"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    amendPayrollContract: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollAmendment"];
            };
        };
        responses: {
            /** @description The contract with its new terms */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollContract"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollContractHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollAbsences: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                /** @description Person id */
                person?: string;
                /** @description Contract id */
                contract?: string;
                /** @description Only what touches this month, `YYYY-MM` */
                month?: components["schemas"]["Month"];
                status?: "recorded";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of absences */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollAbsencePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["Unavailable"];
        };
    };
    createPayrollAbsence: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollAbsenceCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollAbsence"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getPayrollAbsence: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollAbsence"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deletePayrollAbsence: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    updatePayrollAbsence: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["PayrollAbsencePatch"];
            };
        };
        responses: {
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollAbsence"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollAbsenceHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollCivilPayments: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                /** @description Person id */
                person?: string;
                /** @description Only what touches this month, `YYYY-MM` */
                month?: components["schemas"]["Month"];
                status?: "recorded";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of payments under civil contracts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollCivilPaymentPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["Unavailable"];
        };
    };
    createPayrollCivilPayment: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollCivilPaymentCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollCivilPayment"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getPayrollCivilPayment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollCivilPayment"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deletePayrollCivilPayment: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    updatePayrollCivilPayment: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["PayrollCivilPaymentPatch"];
            };
        };
        responses: {
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollCivilPayment"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollCivilPaymentHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollRuns: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "open" | "checked" | "approved" | "closed" | "filed";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of months */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollRunPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["Unavailable"];
        };
    };
    openPayrollRun: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollRunCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollRun"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getPayrollRun: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The month */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollRun"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deletePayrollRun: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    updatePayrollRun: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["PayrollRunPatch"];
            };
        };
        responses: {
            /** @description The updated month */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollRun"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    transitionPayrollRun: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TransitionRequest"];
            };
        };
        responses: {
            /** @description The month in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollRun"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollRunHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getPayrollRunView: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The month */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollRunView"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    computePayrollRun: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The computed month */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollRun"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollInputs: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The contracts with their numbers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollInputList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    putPayrollInput: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                contractId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PayrollInputValues"];
            };
        };
        responses: {
            /** @description The month at its next version */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollRun"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayslips: {
        parameters: {
            query?: {
                /** @description The close to read; without it a closed month's last close, else the last computation */
                revision?: number;
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One line per ground */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayslipList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getPayslip: {
        parameters: {
            query?: {
                /** @description The close to read; without it a closed month's last close, else the last computation */
                revision?: number;
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
                ref: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The payslip */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayslipDetail"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    getPayrollDeclarations: {
        parameters: {
            query?: {
                /** @description The close to read; without it a closed month's last close, else the last computation */
                revision?: number;
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The declarations */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollDeclarationData"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["Unavailable"];
        };
    };
    listPayrollSnapshots: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The closes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollSnapshotList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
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
    listRecordKinds: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The record kinds */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordKindsPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
}
