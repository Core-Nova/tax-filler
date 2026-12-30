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
    "/v1/books/accounts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the accounts of a chart, by number */
        get: operations["listBookAccounts"];
        put?: never;
        /**
         * Add an own account
         * @description Needs an active accounting profile (400 `no_profile` on `entityId`). A number exists once per company (409 `duplicate`). An analytic
         *     account names the one it breaks down in `parentCode` and has its type.
         */
        post: operations["createBookAccount"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/accounts/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start a company's chart from the neutral list
         * @description Adds the accounts of the module's list the company has not yet; asking again adds only what is missing. The law names no compulsory
         *     chart (each company's own, approved by its manager), so every account comes with `verify: true` until a person sets it to false.
         */
        post: operations["startBookAccounts"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/accounts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one account */
        get: operations["getBookAccount"];
        put?: never;
        post?: never;
        /**
         * Delete one account
         * @description Only an account nothing uses (409 `delete_not_allowed`, `in_use`).
         */
        delete: operations["deleteBookAccount"];
        options?: never;
        head?: never;
        /**
         * Change one account
         * @description Only while it is `active`. Once the account has lines, its number, type, role and currency stay (400 `in_use`).
         */
        patch: operations["updateBookAccount"];
        trace?: never;
    };
    "/v1/books/accounts/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move one account to another status
         * @description `closed`: nothing more is entered in it; only with a balance of nothing (409 `account_has_balance`). `active`: back in use.
         */
        post: operations["transitionBookAccount"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/accounts/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one account */
        get: operations["listBookAccountHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/entries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List journal entries, newest first */
        get: operations["listJournalEntries"];
        put?: never;
        /**
         * Enter a draft
         * @description Debits equal credits to the cent in the currency of the year (400 `unbalanced` on `lines`); each line stands on one side. A draft
         *     changes nothing in the books. 409 `record_locked` when the day lies in or before a month or year that is not open.
         */
        post: operations["createJournalEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/entries/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one entry */
        get: operations["getJournalEntry"];
        put?: never;
        post?: never;
        /**
         * Delete one entry
         * @description Only a draft; the draft of a bank match goes by undoing the match (409 `delete_not_allowed`, `matched`).
         */
        delete: operations["deleteJournalEntry"];
        options?: never;
        head?: never;
        /**
         * Change one entry
         * @description Only a draft (409 `record_locked`, `journal_entry_posted`). The lines of a bank match change by undoing the match (400 `matched`).
         */
        patch: operations["updateJournalEntry"];
        trace?: never;
    };
    "/v1/books/entries/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move one entry to another status
         * @description `posted` (from `draft`): a person's decision, whatever made the draft. The entry gets the next number of its year, without gaps, and
         *     never changes again; a mistake is taken back with a reversal.
         */
        post: operations["transitionJournalEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/entries/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one entry */
        get: operations["listJournalEntryHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/entries/{id}/reversal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Take a posted entry back
         * @description Posts a new entry with the sides exchanged, on `date` (the day of the entry when left out; never before it). 409 `entry_reversed` when
         *     it was taken back already or is itself a reversal, 409 `entry_settled` while something is settled with it (undo that first; the entry of
         *     a bank movement always goes back by undoing its match).
         */
        post: operations["reverseJournalEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/posting-rules": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The posting rules as they hold for a company
         * @description The rules are data of the service; `verify` says that a rule is common practice without a primary source.
         */
        get: operations["listPostingRules"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/posting-rules/{rule}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Put the company's own accounts in a rule, or switch it off
         * @description `version` is the one last read (0: never changed); 409 `record_changed` otherwise. `accounts` replaces the earlier choice.
         */
        put: operations["changePostingRule"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Make draft entries from records
         * @description Nothing is posted: every answer is a draft with its rule and reasons, for a person to post, change or delete. By `source`:
         *     - `vat_entry`: ready entries of the VAT ledgers, by `refs` or a whole month by `vatPeriodId`;
         *     - `payroll_run`: closed payroll months by `refs`, as sums over everyone; also needs `accounting.payroll.read` on the client;
         *     - `bank`: bank movements by `refs` that no open item was found for; `rule: bank_fee` for a fee;
         *     - `depreciation`: one draft for `month` with everything the accounting plans have that the books lack;
         *     - `asset_disposal`: disposed assets by `refs`, once their depreciation is in the books;
         *     - `year_close`: income and expense of `year` to the account of the result.
         *
         *     A record already in the books, or one no rule covers, is named in `skipped` with the reason. 422 `posting_account_missing` (with
         *     `account`) when the chart lacks a number the rule names; 422 `nothing_to_post`.
         */
        post: operations["proposeJournalEntries"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/bank-movements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List bank movements, newest first */
        get: operations["listBankMovements"];
        put?: never;
        /**
         * Store the movements of a statement
         * @description In the shape document-service reads statements in; the caller passes them, this service reads no file. A movement is known by its
         *     statement and position, so sending a statement again adds nothing. `bookAmount` is needed when the currency is not that of the books.
         *     Who paid and why is kept sealed.
         */
        post: operations["importBankMovements"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/bank-movements/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one movement */
        get: operations["getBankMovement"];
        put?: never;
        post?: never;
        /**
         * Delete one movement
         * @description Only a movement nothing was matched with (409 `delete_not_allowed`, `matched`).
         */
        delete: operations["deleteBankMovement"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/bank-movements/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move one movement to another status
         * @description `ignored`: the books do not need it. `open`: they do. `partly` and `matched` follow from the matches and are never asked for.
         */
        post: operations["transitionBankMovement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/bank-movements/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one movement */
        get: operations["listBankMovementHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/bank-movements/{id}/suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Open items the movement may pay
         * @description Best first, with a score from 0 to 100 and why (amount, document number in the reference, partner, date). Only a hint: nothing is
         *     accepted by itself.
         */
        get: operations["listMatchSuggestions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/bank-movements/{id}/matches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Settle open items with the movement
         * @description In full or in part, also several items at once; the sum is at most what is left of the movement (400 `more_than_movement`). Makes a
         *     draft entry of the bank account against the items.
         */
        post: operations["acceptBankMatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/bank-movements/{id}/undo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Take a match back
         * @description Its draft is deleted; its posted entry is reversed on `date` (the day of the entry when left out). The items and that part of the
         *     movement are open again.
         */
        post: operations["undoBankMatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/assets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List fixed assets, by inventory number */
        get: operations["listFixedAssets"];
        put?: never;
        /**
         * Enter a fixed asset
         * @description The accounting and the tax plan are separate. The yearly tax rate is the one entered; the plan compares it with the highest one of the
         *     category in tax-engine's company tax rules (`aboveCap`). `notChecked` says `tax_rate_cap` when tax-engine did not answer or has no
         *     rate for it, and `tax_rate_condition` when only a condition of the category allows such a rate. An inventory number exists once per company (409 `duplicate`).
         */
        post: operations["createFixedAsset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/assets/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one asset */
        get: operations["getFixedAsset"];
        put?: never;
        post?: never;
        /**
         * Delete one asset
         * @description Only an asset nothing was entered for (409 `delete_not_allowed`, `in_use`).
         */
        delete: operations["deleteFixedAsset"];
        options?: never;
        head?: never;
        /**
         * Change one asset
         * @description Only while it is `active`. Once depreciation is in the books, the cost, the accounts and the accounting plan stay (400 `in_use`).
         */
        patch: operations["updateFixedAsset"];
        trace?: never;
    };
    "/v1/books/assets/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move one asset to another status
         * @description `disposed`: needs `input.disposedOn` and `input.reason`; that month is the last with accounting depreciation. `active`: undoes it, unless
         *     the disposal is in the books.
         */
        post: operations["transitionFixedAsset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/assets/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one asset */
        get: operations["listFixedAssetHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/assets/{id}/plan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Both plans of an asset by year */
        get: operations["getFixedAssetPlan"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/months": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the months of the books */
        get: operations["listBookMonths"];
        put?: never;
        /**
         * Open a month of the books
         * @description Entries need no open month; it is what a month is checked and closed by. 409 `duplicate`; 409 `later_period_closed` when a later one is
         *     not open.
         */
        post: operations["openBookMonth"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/months/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one month */
        get: operations["getBookMonth"];
        put?: never;
        post?: never;
        /**
         * Delete one month
         * @description Only an open month that was never closed (409 `delete_not_allowed`, `was_closed`).
         */
        delete: operations["deleteBookMonth"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/months/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move one month to another status
         * @description `to` is one of the month's `actions`:
         *     - `checked` (from `open`): 422 `period_incomplete` (with `missing`) while a blocking point of the checklist is there. From here on nothing
         *       dated in or before the month is written (409 `record_locked`).
         *     - `approved` (from `checked`): by a second person (403 `reviewer_must_differ`); the only active member of a firm may approve alone.
         *     - `closed` (from `approved`; from `checked` when the firm needs no approval, else 403 `approval_required`): keeps the trial balance as a
         *       snapshot with a checksum.
         *     - `open`: back to work; from `closed` a reopening that needs `input.reason`. 409 `later_period_closed` under a later month, or a year, that
         *       is not open.
         *
         *     `approved`, `closed` and a reopening also need `accounting.close`.
         */
        post: operations["transitionBookMonth"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/months/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one month */
        get: operations["listBookMonthHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/months/{id}/view": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The checklist and the trial balance of a month
         * @description As the books are now; of the last close while the period is closed (`snapshotRevision`, and no checklist).
         */
        get: operations["getBookMonthView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/months/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What a month was closed with, newest first */
        get: operations["listBookMonthSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/years": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the years of the books */
        get: operations["listBookYears"];
        put?: never;
        /**
         * Open a year of the books
         * @description Entries need no open year; it is what a year is checked and closed by. 409 `duplicate`; 409 `later_period_closed` when a later one is
         *     not open.
         */
        post: operations["openBookYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/years/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one year */
        get: operations["getBookYear"];
        put?: never;
        post?: never;
        /**
         * Delete one year
         * @description Only an open year that was never closed (409 `delete_not_allowed`, `was_closed`).
         */
        delete: operations["deleteBookYear"];
        options?: never;
        head?: never;
        /**
         * Change one year
         * @description Ticks the points of the checklist only a person can say (`confirm_*`); `confirmed` names all that are ticked. Only while the year is
         *     `open`.
         */
        patch: operations["updateBookYear"];
        trace?: never;
    };
    "/v1/books/years/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move one year to another status
         * @description `to` is one of the year's `actions`:
         *     - `checked` (from `open`): 422 `period_incomplete` (with `missing`) while a blocking point of the checklist is there. From here on nothing
         *       dated in or before the year is written (409 `record_locked`).
         *     - `approved` (from `checked`): by a second person (403 `reviewer_must_differ`); the only active member of a firm may approve alone.
         *     - `closed` (from `approved`; from `checked` when the firm needs no approval, else 403 `approval_required`): keeps the trial balance as a
         *       snapshot with a checksum.
         *     - `filed` (from `closed`): the yearly reports were filed; needs `input.incomingNumber` and `input.filedOn`.
         *     - `open`: back to work; from `closed` or `filed` a reopening that needs `input.reason`. 409 `later_period_closed` under a later year that
         *       is not open.
         *
         *     `approved`, `closed`, `filed` and a reopening also need `accounting.close`.
         */
        post: operations["transitionBookYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/years/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one year */
        get: operations["listBookYearHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/years/{id}/view": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The checklist and the trial balance of a year
         * @description As the books are now; of the last close while the period is closed (`snapshotRevision`, and no checklist).
         */
        get: operations["getBookYearView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/years/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What a year was closed with, newest first */
        get: operations["listBookYearSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/trial-balance": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Trial balance of posted entries
         * @description Opening balance, turnover and closing balance per account. The months are of years with one currency (400 `other_currency`).
         */
        get: operations["getTrialBalance"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/ledger": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** General ledger of one account */
        get: operations["getAccountLedger"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/open-items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Open receivables and payables by partner and age
         * @description As the books stood at the end of `asOf` (today when left out).
         */
        get: operations["getOpenItems"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/books/year-figures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the yearly closing and the corporate return start from
         * @description Entries that only carry the result over are left out. `tags` sum the accounts a person marked for the return (fines, donations ...); no
         *     tax is computed here.
         */
        get: operations["getYearFigures"];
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
    "/v1/corporate/years": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List company tax years
         * @description The newest tax year first. `counts` (first page) holds years per status.
         */
        get: operations["listCorporateYears"];
        put?: never;
        /**
         * Open a tax year of a company
         * @description Needs an active accounting profile (400 `no_profile` on `entityId`). One record per entity and tax year (409 `duplicate`). When the
         *     year before is closed, its registers are carried here: losses still to be used, open temporary differences and the tax plan.
         */
        post: operations["openCorporateYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/corporate/years/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one tax year */
        get: operations["getCorporateYear"];
        put?: never;
        post?: never;
        /**
         * Delete a year opened by mistake
         * @description Only an open year that was never closed (409 `delete_not_allowed`, `was_closed`).
         */
        delete: operations["deleteCorporateYear"];
        options?: never;
        head?: never;
        /**
         * Enter the figures of the year
         * @description Only while the year is `open`. A merge patch: a list or a part that is sent replaces the one that is there. The codes, kinds and
         *     categories are the rule pack's (tax-engine's `corporate/layout`); the shape is checked here, the rules when the year is computed.
         *     What was computed before is `stale` afterwards.
         */
        patch: operations["updateCorporateYear"];
        trace?: never;
    };
    "/v1/corporate/years/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check, approve, close, file or reopen a year
         * @description `to` is one of the year's `actions`, the same steps as a VAT month:
         *     - `checked` (from `open`): the year is computed again; 422 `period_incomplete` with `missing` (`statements`) while the statements are
         *       not entered, 422 `return_blocked` with `findings` (the codes) when tax-engine finds something that blocks filing.
         *     - `open` (from `checked` or `approved`): back to work; from `closed` or `filed` a reopening that needs `input.reason`.
         *     - `approved` (from `checked`): by a second person (403 `reviewer_must_differ`); the only active member of a firm may approve alone.
         *     - `closed` (from `approved`; from `checked` when the firm needs no approval, else 403 `approval_required`): keeps what was entered and
         *       the approved result as they are, and carries the registers to the next tax year when that one is open and nobody changed them there.
         *     - `filed` (from `closed`): a person filed the return on the tax authority's portal; needs `input.incomingNumber` and `input.filedOn`
         *       (a day that has come).
         *
         *     `approved`, `closed`, `filed` and a reopening also need `accounting.close`. 422 with tax-engine's own code when it refuses the year
         *     (`corporate_not_defined`: the rule pack has no company tax for it). 503 `engine_unavailable` when tax-engine does not answer.
         */
        post: operations["transitionCorporateYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/corporate/years/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one tax year */
        get: operations["listCorporateYearHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/corporate/years/{id}/view": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The working paper, the findings and what is missing
         * @description From what is stored; tax-engine is not asked. An open year shows its last computation (`data.computed.stale`: something was entered since), a closed one its last close.
         */
        get: operations["getCorporateYearView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/corporate/years/{id}/compute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Compute the year with tax-engine
         * @description Only while the year is `open`. A result with findings that block filing is stored too. 422 as for the move to `checked`, but never `return_blocked`.
         */
        post: operations["computeCorporateYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/corporate/years/{id}/carry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Take the registers of the year before again
         * @description Only while the year is `open`. Losses and open differences become those the year before was last closed with; assets get their
         *     accumulated tax depreciation from there, and assets entered here stay. 409 `previous_year_open` when the year before is not closed or not here.
         */
        post: operations["carryCorporateYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/corporate/years/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Every close of the year, newest first */
        get: operations["listCorporateSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/corporate/years/{id}/snapshots/{revision}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What one close kept */
        get: operations["getCorporateSnapshot"];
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
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked" | "aml_submitted" | "aml_approved" | "aml_rejected" | "vat_period_checked" | "vat_period_closed" | "payroll_run_checked" | "payroll_run_closed" | "journal_entry_posted" | "books_checked" | "books_closed" | "corporate_year_checked" | "corporate_year_closed";
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate" | "duplicate_entry" | "entries_changed" | "retention_running" | "payroll_month_locked" | "payroll_not_computed" | "account_has_balance" | "entry_settled" | "entry_reversed" | "later_period_closed" | "previous_year_open";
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
            /** @description Null when the entity has no double-entry books */
            bookkeeping?: components["schemas"]["BookkeepingErasure"] | null;
            /** @description Company tax years; kept as long as the other books */
            corporateYears?: number;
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
            /** @description The month `carriedCredit` arose in: it is deducted in the next two months only */
            carriedCreditMonth?: components["schemas"]["Month"] | null;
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
            /** @description An earlier month than the period */
            carriedCreditMonth?: components["schemas"]["Month"] | null;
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
            /** @description The credit carried on by the month it arose in */
            openCredits?: components["schemas"]["VatOpenCredit"][];
        };
        /** @description VAT to recover of one month's return that is still open */
        VatOpenCredit: {
            month: components["schemas"]["Month"];
            amount: components["schemas"]["Decimal"];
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
            /** @description The part of `pay` that comes on top of the minimum: social expenses */
            outsideFloor?: components["schemas"]["Decimal"];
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
            /** @description What a person has to decide */
            findings?: components["schemas"]["PayrollFinding"][];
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
        /**
         * @description Where an account stands: in the balance, or in the result of the year
         * @enum {string}
         */
        BookAccountType: "asset" | "liability" | "equity" | "income" | "expense";
        /**
         * @description What the service does with an account beside summing it: open items are kept for receivable and payable ones, movements for bank and cash ones, the result of a year goes to result
         * @enum {string}
         */
        BookAccountRole: "cash" | "bank" | "receivable" | "payable" | "result";
        /**
         * @description What the yearly closing asks about an account
         * @enum {string}
         */
        BookAccountTag: "representative" | "social_in_kind" | "fine" | "donation" | "undocumented" | "private_use" | "related_party" | "depreciation" | "income_tax";
        /** @description One account of a company */
        BookAccountData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            code: string;
            name: string;
            nameEn: string | null;
            type: components["schemas"]["BookAccountType"];
            role: components["schemas"]["BookAccountRole"] | null;
            taxTag: components["schemas"]["BookAccountTag"] | null;
            /** @description Null: the currency of the books */
            currency: string | null;
            /** @description The account this one breaks down */
            parentCode: string | null;
            /** @description Nobody confirmed the account for this company yet */
            verify: boolean;
            /** @enum {string} */
            origin: "list" | "own";
        };
        BookAccountCreate: {
            /** Format: uuid */
            entityId: string;
            code: string;
            name: string;
            nameEn?: string | null;
            type: components["schemas"]["BookAccountType"];
            role?: components["schemas"]["BookAccountRole"] | null;
            taxTag?: components["schemas"]["BookAccountTag"] | null;
            /** @description Null: the currency of the books */
            currency?: string | null;
            /** @description The account this one breaks down */
            parentCode?: string | null;
            /** @description Nobody confirmed the account for this company yet */
            verify?: boolean;
        };
        /** @description A merge patch of the fields to change */
        BookAccountPatch: {
            code?: string;
            name?: string;
            nameEn?: string | null;
            type?: components["schemas"]["BookAccountType"];
            role?: components["schemas"]["BookAccountRole"] | null;
            taxTag?: components["schemas"]["BookAccountTag"] | null;
            /** @description Null: the currency of the books */
            currency?: string | null;
            /** @description The account this one breaks down */
            parentCode?: string | null;
            /** @description Nobody confirmed the account for this company yet */
            verify?: boolean;
        };
        /** @description An account as a record (`active`, `closed`) */
        BookAccount: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["BookAccountData"];
        };
        BookAccountPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["BookAccount"][];
        };
        BookChartStart: {
            /** Format: uuid */
            entityId: string;
        };
        BookChartStarted: {
            added: number;
        };
        /**
         * @description What an entry was made from
         * @enum {string}
         */
        JournalSource: "manual" | "import" | "vat_entry" | "payroll_run" | "bank" | "depreciation" | "asset_disposal" | "year_close";
        /** @description The paper behind an entry or asset */
        BookDocument: {
            type?: string | null;
            number?: string | null;
            /** Format: date */
            date?: string | null;
            /**
             * Format: uuid
             * @description document-service's id, when the paper is there
             */
            id?: string | null;
        };
        /** @description An amount on one side of one account; the other side is left out or 0 */
        JournalLineInput: {
            /** Format: uuid */
            accountId: string;
            debit?: components["schemas"]["Decimal"];
            credit?: components["schemas"]["Decimal"];
            /** @description An identifier of the partner; a name alone serves too */
            partnerId?: string | null;
            partnerName?: string | null;
            /** Format: date */
            dueOn?: string | null;
            note?: string | null;
            /** @description The other currency of the amount, only noted */
            currency?: string | null;
            currencyAmount?: components["schemas"]["Decimal"] | null;
        };
        JournalLine: {
            /** Format: uuid */
            accountId: string;
            /** @description The number of the account */
            accountCode: string;
            debit: components["schemas"]["Decimal"];
            credit: components["schemas"]["Decimal"];
            /** @description An identifier of the partner; a name alone serves too */
            partnerId: string | null;
            partnerName: string | null;
            /** Format: date */
            dueOn: string | null;
            note: string | null;
            /** @description The other currency of the amount, only noted */
            currency: string | null;
            currencyAmount: components["schemas"]["Decimal"] | null;
        };
        /** @description What a draft was made from, by which rule and why */
        JournalOrigin: {
            /** @description An id, a month or a year */
            ref: string;
            rule: string | null;
            ruleName: components["schemas"]["BgEn"] | null;
            reasons: components["schemas"]["EngineNote"][];
        };
        /** @description One entry of the journal */
        JournalEntryData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: date */
            entryDate: string;
            description: string;
            document: components["schemas"]["BookDocument"] | null;
            source: components["schemas"]["JournalSource"];
            origin: components["schemas"]["JournalOrigin"] | null;
            currency: string;
            /** @description Given when it is posted: 1, 2, 3 ... within the year, without gaps */
            number: number | null;
            total: components["schemas"]["Decimal"];
            lines: components["schemas"]["JournalLine"][];
            /**
             * Format: uuid
             * @description The entry this one takes back
             */
            reversalOf: string | null;
            /**
             * Format: uuid
             * @description The entry that took this one back
             */
            reversedBy: string | null;
            createdBy: string;
            postedBy: string | null;
            /** Format: date-time */
            postedAt: string | null;
        };
        JournalEntryCreate: {
            /** Format: uuid */
            entityId: string;
            /** Format: date */
            entryDate: string;
            description: string;
            document?: components["schemas"]["BookDocument"] | null;
            /**
             * @default manual
             * @enum {string}
             */
            source: "manual" | "import";
            lines: components["schemas"]["JournalLineInput"][];
        };
        /** @description A merge patch; `lines` are replaced as a whole */
        JournalEntryPatch: {
            /** Format: date */
            entryDate?: string;
            description?: string;
            document?: components["schemas"]["BookDocument"] | null;
            lines?: components["schemas"]["JournalLineInput"][];
        };
        /** @description An entry as a record (`draft`, `posted`) */
        JournalEntry: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["JournalEntryData"];
        };
        JournalEntryPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["JournalEntry"][];
        };
        JournalEntryReversal: {
            reason: string;
            /** Format: date */
            date?: string | null;
        };
        /** @description One line of a rule: the sum of `amounts` on a side of an account; without `account` the record names it */
        PostingRuleLine: {
            key: string;
            /** @enum {string} */
            side: "debit" | "credit";
            amounts: string[];
            /** @description The usual number */
            account: string | null;
            /** @description The line carries the document's partner */
            partner: boolean;
        };
        /** @description A rule as it holds for one company */
        PostingRule: {
            key: string;
            source: components["schemas"]["JournalSource"];
            /** @description Which records of the source: a ledger, or money in or out */
            selector: string | null;
            /** @description Used only when a proposal names it */
            optional: boolean;
            /** @description Common practice without a primary source */
            verify: boolean;
            name: components["schemas"]["BgEn"];
            description: components["schemas"]["BgEn"];
            lines: components["schemas"]["PostingRuleLine"][];
            enabled: boolean;
            /** @description 0: the company never changed it */
            version: number;
            /** @description The account numbers in force, by line key */
            accounts: {
                [key: string]: string;
            };
        };
        PostingRuleList: {
            items: components["schemas"]["PostingRule"][];
        };
        PostingRuleChange: {
            /** Format: uuid */
            entityId: string;
            version: number;
            /** @default true */
            enabled: boolean;
            /** @description Account numbers of the chart by line key; the usual ones for the rest */
            accounts?: {
                [key: string]: string;
            };
        };
        BookProposalRequest: {
            /** Format: uuid */
            entityId: string;
            /** @enum {string} */
            source: "vat_entry" | "payroll_run" | "bank" | "depreciation" | "asset_disposal" | "year_close";
            refs?: string[];
            /** Format: uuid */
            vatPeriodId?: string | null;
            month?: components["schemas"]["Month"] | null;
            year?: number | null;
            rule?: string | null;
            /** @description Accounts for this time only, by line key */
            accounts?: {
                [key: string]: string;
            };
            /** Format: date */
            entryDate?: string | null;
        };
        BookProposalSkipped: {
            ref: string;
            reason: components["schemas"]["EngineNote"];
        };
        /** @description `skipped` is said once: a retry with the same key answers with the drafts only */
        BookProposalResult: {
            entries: components["schemas"]["JournalEntry"][];
            skipped: components["schemas"]["BookProposalSkipped"][];
        };
        BankMovementInput: {
            /** @description The place in the statement */
            position: number;
            /** Format: date */
            bookingDate: string;
            /** Format: date */
            valueDate?: string | null;
            /** @description Over zero came in, under zero went out */
            amount: components["schemas"]["Decimal"];
            currency: string;
            /** @description The amount in the currency of the books, when it is another one */
            bookAmount?: components["schemas"]["Decimal"] | null;
            counterpartyName?: string | null;
            counterpartyIban?: string | null;
            reference?: string | null;
            /** @description The same movement in another file has the same key */
            entryKey?: string | null;
        };
        BankStatementImport: {
            /** Format: uuid */
            entityId: string;
            /**
             * Format: uuid
             * @description An account with the role bank or cash
             */
            accountId: string;
            /**
             * Format: uuid
             * @description The document id of the statement
             */
            statementId: string;
            movements: components["schemas"]["BankMovementInput"][];
        };
        BankStatementImported: {
            created: number;
            /** @description Of the statement, there already */
            known: number;
        };
        /** @description One movement of a statement; it never changes */
        BankMovementData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            accountId: string;
            /** Format: uuid */
            statementId: string;
            /** @description The place in the statement */
            position: number;
            /** Format: date */
            bookingDate: string;
            /** Format: date */
            valueDate: string | null;
            /** @description Over zero came in, under zero went out */
            amount: components["schemas"]["Decimal"];
            currency: string;
            /** @description The amount in the currency of the books, when it is another one */
            bookAmount: components["schemas"]["Decimal"] | null;
            counterpartyName: string | null;
            counterpartyIban: string | null;
            reference: string | null;
            /** @description The same movement in another file has the same key */
            entryKey: string | null;
        };
        /** @description A movement as a record (`open`, `partly`, `matched`, `ignored`) */
        BankMovement: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["BankMovementData"];
        };
        BankMovementPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["BankMovement"][];
        };
        /** @description What was accepted for a movement */
        BankMatch: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            entryId: string;
            amount: components["schemas"]["Decimal"];
            /** @description Null when the entry came from a posting rule */
            score: number | null;
            reasons: components["schemas"]["EngineNote"][];
            matchedBy: string;
            /** Format: date-time */
            matchedAt: string;
        };
        BankMovementView: {
            movement: components["schemas"]["BankMovement"];
            matches: components["schemas"]["BankMatch"][];
            /** @description Not covered yet, without a sign */
            left: components["schemas"]["Decimal"];
            /** @description Another statement holds a movement with the same key */
            seenBefore: boolean;
        };
        /** @description A line of a receivable or payable account that is not settled in full; amounts are debit less credit */
        OpenItem: {
            /** Format: uuid */
            entryId: string;
            lineNo: number;
            /** Format: uuid */
            accountId: string;
            accountCode: string;
            partnerId: string | null;
            partnerName: string | null;
            documentNumber: string | null;
            /** Format: date */
            date: string;
            /** Format: date */
            dueOn: string | null;
            amount: components["schemas"]["Decimal"];
            remaining: components["schemas"]["Decimal"];
            /** @description After the day it was due; null in a suggestion */
            days: number | null;
            band: components["schemas"]["AgeBand"] | null;
        };
        /**
         * @description How old an open item is, in days after it was due
         * @enum {string}
         */
        AgeBand: "not_due" | "to_30" | "to_60" | "to_90" | "to_365" | "over_365";
        MatchSuggestion: {
            item: components["schemas"]["OpenItem"];
            /** @description What the movement would settle of it */
            amount: components["schemas"]["Decimal"];
            score: number;
            reasons: components["schemas"]["EngineNote"][];
        };
        MatchSuggestionList: {
            items: components["schemas"]["MatchSuggestion"][];
        };
        BankMatchItem: {
            /** Format: uuid */
            entryId: string;
            lineNo: number;
            amount: components["schemas"]["Decimal"];
        };
        BankMatchAccept: {
            items: components["schemas"]["BankMatchItem"][];
        };
        BankMatchUndo: {
            /** Format: uuid */
            matchId: string;
            /** Format: date */
            date?: string | null;
        };
        /** @description Equal parts over the months */
        AccountingPlan: {
            from: components["schemas"]["Month"];
            months: number;
            residual?: components["schemas"]["Decimal"];
        };
        /** @description For the corporate return */
        TaxPlan: {
            /** @description The rule pack's code of the category */
            category: string;
            value: components["schemas"]["Decimal"];
            /** @description Percent a year, as a person entered it */
            yearlyRate: components["schemas"]["Decimal"];
            from: components["schemas"]["Month"];
            /** @description Depreciated for tax before the books were kept here */
            before?: components["schemas"]["Decimal"];
        };
        AssetDisposal: {
            /** Format: date */
            on: string;
            reason: string;
        };
        FixedAssetData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            inventoryNumber: string;
            name: string;
            /** Format: date */
            acquiredOn: string;
            /** Format: date */
            inUseFrom: string | null;
            cost: components["schemas"]["Decimal"];
            /** Format: uuid */
            assetAccountId: string;
            /** Format: uuid */
            depreciationAccountId: string;
            /** Format: uuid */
            expenseAccountId: string;
            /** @description Null for what is not depreciated */
            accounting: components["schemas"]["AccountingPlan"] | null;
            tax: components["schemas"]["TaxPlan"] | null;
            /** @description Depreciated in the accounts before the books were kept here */
            depreciatedBefore: components["schemas"]["Decimal"];
            document: components["schemas"]["BookDocument"] | null;
            disposal: components["schemas"]["AssetDisposal"] | null;
        };
        FixedAssetCreate: {
            /** Format: uuid */
            entityId: string;
            inventoryNumber: string;
            name: string;
            /** Format: date */
            acquiredOn: string;
            /** Format: date */
            inUseFrom?: string | null;
            cost: components["schemas"]["Decimal"];
            /** Format: uuid */
            assetAccountId: string;
            /** Format: uuid */
            depreciationAccountId: string;
            /** Format: uuid */
            expenseAccountId: string;
            /** @description Null for what is not depreciated */
            accounting?: components["schemas"]["AccountingPlan"] | null;
            tax?: components["schemas"]["TaxPlan"] | null;
            /** @description Depreciated in the accounts before the books were kept here */
            depreciatedBefore?: components["schemas"]["Decimal"];
            document?: components["schemas"]["BookDocument"] | null;
        };
        /** @description A merge patch of the fields to change */
        FixedAssetPatch: {
            inventoryNumber?: string;
            name?: string;
            /** Format: date */
            acquiredOn?: string;
            /** Format: date */
            inUseFrom?: string | null;
            cost?: components["schemas"]["Decimal"];
            /** Format: uuid */
            assetAccountId?: string;
            /** Format: uuid */
            depreciationAccountId?: string;
            /** Format: uuid */
            expenseAccountId?: string;
            /** @description Null for what is not depreciated */
            accounting?: components["schemas"]["AccountingPlan"] | null;
            tax?: components["schemas"]["TaxPlan"] | null;
            /** @description Depreciated in the accounts before the books were kept here */
            depreciatedBefore?: components["schemas"]["Decimal"];
            document?: components["schemas"]["BookDocument"] | null;
        };
        /** @description A fixed asset as a record (`active`, `disposed`) */
        FixedAsset: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["FixedAssetData"];
        };
        FixedAssetPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["FixedAsset"][];
        };
        PlanYear: {
            year: number;
            months: number;
            amount: components["schemas"]["Decimal"];
            accumulated: components["schemas"]["Decimal"];
            left: components["schemas"]["Decimal"];
            /** @description The rate is over the pack's highest for the category (tax plan) */
            aboveCap: boolean;
        };
        FixedAssetPlans: {
            accounting: components["schemas"]["PlanYear"][];
            tax: components["schemas"]["PlanYear"][];
            /** @description A usual month of the accounting plan */
            monthly: components["schemas"]["Decimal"];
            /** @description In the books, drafts too, with what was depreciated before */
            booked: components["schemas"]["Decimal"];
            carrying: components["schemas"]["Decimal"];
            notChecked: components["schemas"]["EngineNote"][];
        };
        BookFiling: {
            incomingNumber: string;
            /** Format: date */
            date: string;
            by: string;
        };
        /** @description A month (`YYYY-MM`) or a year (`YYYY`) of the books */
        BookPeriodData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            period: string;
            checked: components["schemas"]["VatStep"] | null;
            approved: components["schemas"]["VatStep"] | null;
            closed: components["schemas"]["VatStep"] | null;
            filed: components["schemas"]["BookFiling"] | null;
            reopenReason: string | null;
            /** @description How often it was closed */
            closes: number;
            /** @description The points of the yearly checklist a person ticked */
            confirmed: string[];
        };
        /** @description A month or year as a record (`open`, `checked`, `approved`, `closed`; a year also `filed`) */
        BookPeriod: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["BookPeriodData"];
        };
        BookPeriodPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["BookPeriod"][];
        };
        BookMonthCreate: {
            /** Format: uuid */
            entityId: string;
            period: components["schemas"]["Month"];
        };
        BookYearCreate: {
            /** Format: uuid */
            entityId: string;
            year: number;
        };
        BookYearPatch: {
            confirmed: ("confirm_inventory" | "confirm_balances" | "confirm_receivables" | "confirm_provisions" | "confirm_currency" | "confirm_cut_off" | "confirm_unpaid_fees" | "confirm_private_use" | "confirm_tax_plan" | "confirm_losses")[];
        };
        ChecklistItem: {
            point: components["schemas"]["EngineNote"];
            count: number;
            /** @description The period cannot be checked while it is there */
            blocking: boolean;
        };
        /** @description An amount on the side it stands on; the other is zero */
        Sides: {
            debit: components["schemas"]["Decimal"];
            credit: components["schemas"]["Decimal"];
        };
        TrialBalanceRow: {
            /** Format: uuid */
            accountId: string;
            code: string;
            name: string;
            type: components["schemas"]["BookAccountType"];
            role: components["schemas"]["BookAccountRole"] | null;
            taxTag: components["schemas"]["BookAccountTag"] | null;
            opening: components["schemas"]["Sides"];
            turnover: components["schemas"]["Sides"];
            closing: components["schemas"]["Sides"];
        };
        TrialBalance: {
            from: components["schemas"]["Month"];
            to: components["schemas"]["Month"];
            currency: string;
            rows: components["schemas"]["TrialBalanceRow"][];
            opening: components["schemas"]["Sides"];
            turnover: components["schemas"]["Sides"];
            closing: components["schemas"]["Sides"];
            balanced: boolean;
        };
        BookPeriodView: {
            period: components["schemas"]["BookPeriod"];
            checklist: components["schemas"]["ChecklistItem"][];
            balance: components["schemas"]["TrialBalance"];
            /** @description Null: as the books are now */
            snapshotRevision: number | null;
        };
        /** @description What a period was closed with */
        BookSnapshot: {
            revision: number;
            /** @description SHA-256 of the kept trial balance */
            checksum: string;
            /** Format: date-time */
            closedAt: string;
            closedBy: string;
            balance: components["schemas"]["TrialBalance"];
        };
        BookSnapshotList: {
            items: components["schemas"]["BookSnapshot"][];
        };
        AccountLedgerRow: {
            /** Format: uuid */
            entryId: string;
            lineNo: number;
            number: number;
            /** Format: date */
            date: string;
            description: string;
            documentNumber: string | null;
            source: components["schemas"]["JournalSource"];
            partnerId: string | null;
            partnerName: string | null;
            /** @description The account numbers on the other side of the entry */
            against: string[];
            debit: components["schemas"]["Decimal"];
            credit: components["schemas"]["Decimal"];
            /** @description Of the account after the line, debit less credit */
            balance: components["schemas"]["Decimal"];
        };
        AccountLedger: {
            /** Format: uuid */
            accountId: string;
            code: string;
            name: string;
            from: components["schemas"]["Month"];
            to: components["schemas"]["Month"];
            currency: string;
            opening: components["schemas"]["Sides"];
            turnover: components["schemas"]["Sides"];
            closing: components["schemas"]["Sides"];
            items: components["schemas"]["AccountLedgerRow"][];
            nextCursor: string | null;
        };
        /** @description What a partner owes (over zero) or is owed (under zero) */
        PartnerItems: {
            partnerId: string | null;
            partnerName: string | null;
            total: components["schemas"]["Decimal"];
            /** @description Sums by `AgeBand` */
            bands: {
                [key: string]: components["schemas"]["Decimal"];
            };
            items: components["schemas"]["OpenItem"][];
        };
        OpenItems: {
            /** Format: date */
            asOf: string;
            currency: string;
            receivable: components["schemas"]["Decimal"];
            payable: components["schemas"]["Decimal"];
            partners: components["schemas"]["PartnerItems"][];
        };
        TagAmount: {
            tag: components["schemas"]["BookAccountTag"];
            amount: components["schemas"]["Decimal"];
            /** @description The numbers of the accounts summed */
            accounts: string[];
        };
        YearDepreciation: {
            /** @description In the books */
            accounting: components["schemas"]["Decimal"];
            /** @description By the tax plans */
            tax: components["schemas"]["Decimal"];
            notChecked: components["schemas"]["EngineNote"][];
        };
        YearFigures: {
            year: number;
            currency: string;
            income: components["schemas"]["Decimal"];
            expense: components["schemas"]["Decimal"];
            result: components["schemas"]["Decimal"];
            /** @description Income and expense were carried to the account of the result */
            resultCarried: boolean;
            assets: components["schemas"]["Decimal"];
            liabilities: components["schemas"]["Decimal"];
            equity: components["schemas"]["Decimal"];
            tags: components["schemas"]["TagAmount"][];
            depreciation: components["schemas"]["YearDepreciation"];
            accounts: components["schemas"]["TrialBalanceRow"][];
        };
        /** @description The double-entry books go with the VAT months */
        BookkeepingErasure: {
            accounts: number;
            entries: number;
            movements: number;
            assets: number;
            /** @description Months and years */
            periods: number;
        };
        /** @description The yearly figures of the statements. The separate ones are exempt or taxed in another way */
        CorporateStatements: {
            income: components["schemas"]["Decimal"];
            expenses: components["schemas"]["Decimal"];
            netSales?: components["schemas"]["Decimal"] | null;
            separateIncome?: components["schemas"]["Decimal"];
            separateExpenses?: components["schemas"]["Decimal"];
        };
        /** @description A tax adjustment by the code of the rule pack; `ref` is what the person calls it (never a persons name) */
        CorporateAdjustment: {
            code: string;
            /** @enum {string} */
            direction: "INCREASE" | "DECREASE";
            amount: components["schemas"]["Decimal"];
            ref?: string | null;
        };
        /** @description An asset of the tax plan, named by `ref` (once per year). `accumulated`: tax depreciation of earlier years. `accounting`: depreciation of the year in the books. `percent`: a chosen rate, the highest one when left out */
        CorporateAsset: {
            ref: string;
            category: string;
            taxValue: components["schemas"]["Decimal"];
            accumulated?: components["schemas"]["Decimal"];
            accounting?: components["schemas"]["Decimal"];
            /** @default 12 */
            months: number;
            /** @description Percent as decimal text */
            percent?: string | null;
            option?: string | null;
            /** Format: date */
            acquiredOn?: string | null;
            limitedYears?: number | null;
        };
        CorporateDonation: {
            kind: string;
            amount: components["schemas"]["Decimal"];
            ref?: string | null;
        };
        /** @description Interest that counts for thin capitalisation; the equity can be negative */
        CorporateInterest: {
            expense: components["schemas"]["Decimal"];
            /** @description Every interest expense, that of banks and leases too; not below `expense` */
            allExpense?: components["schemas"]["Decimal"] | null;
            income?: components["schemas"]["Decimal"];
            averageDebt?: components["schemas"]["Decimal"] | null;
            averageEquity?: components["schemas"]["Decimal"] | null;
        };
        /** @description A tax loss of `year`; `used` in the years since. Once per year and kind */
        CorporateLoss: {
            year: number;
            amount: components["schemas"]["Decimal"];
            used?: components["schemas"]["Decimal"];
            foreign?: boolean;
        };
        /** @description Untaxed temporary differences of earlier years that are still open */
        CorporateOpenDifference: {
            code: string;
            amount: components["schemas"]["Decimal"];
        };
        /** @description Social expenses in kind; `personMonths` is people times months */
        CorporateSocialExpense: {
            kind: string;
            amount: components["schemas"]["Decimal"];
            personMonths?: number;
            ref?: string | null;
        };
        /** @description The yearly cost of an asset that is used privately as well */
        CorporatePersonalUse: {
            kind: string;
            cost: components["schemas"]["Decimal"];
            /**
             * @default FLAT
             * @enum {string}
             */
            method: "FLAT" | "UNITS";
            privateUnits?: number | null;
            totalUnits?: number | null;
            ref?: string | null;
        };
        /** @description The expenses under the tax on expenses. `publicDebts` and `taxedByCompany`: null while nobody answered */
        CorporateExpenseTax: {
            representative?: components["schemas"]["Decimal"];
            social?: components["schemas"]["CorporateSocialExpense"][];
            personalUse?: components["schemas"]["CorporatePersonalUse"][];
            publicDebts?: boolean | null;
            taxedByCompany?: boolean | null;
        };
        /** @description The advance instalments of the year as declared and paid. `yearlyInterestPercent`: the legal interest rate, which the rule pack does not hold */
        CorporateAdvances: {
            /** @enum {string} */
            kind: "NONE" | "QUARTERLY" | "MONTHLY";
            declared: components["schemas"]["Decimal"];
            paid: components["schemas"]["Decimal"];
            voluntary?: boolean;
            /** @description Percent as decimal text */
            yearlyInterestPercent?: string | null;
        };
        CorporateYearCreate: {
            /** Format: uuid */
            entityId: string;
            taxYear: number;
        };
        /** @description JSON merge patch. `otherDepreciation`: depreciation in the books of assets that are not in `assets`. `relief`: a tax relief the person worked out */
        CorporateYearPatch: {
            /** @description The rule packs kind of entity: `company`, `sole_trader` */
            entityKind?: string;
            statements?: components["schemas"]["CorporateStatements"] | null;
            adjustments?: components["schemas"]["CorporateAdjustment"][];
            assets?: components["schemas"]["CorporateAsset"][];
            otherDepreciation?: components["schemas"]["Decimal"];
            donations?: components["schemas"]["CorporateDonation"][];
            interest?: components["schemas"]["CorporateInterest"] | null;
            losses?: components["schemas"]["CorporateLoss"][];
            openDifferences?: components["schemas"]["CorporateOpenDifference"][];
            expenseTax?: components["schemas"]["CorporateExpenseTax"] | null;
            advances?: components["schemas"]["CorporateAdvances"] | null;
            relief?: components["schemas"]["Decimal"];
        };
        /** @description What was entered for a year */
        CorporateInputs: {
            /** @description The rule packs kind of entity: `company`, `sole_trader` */
            entityKind: string;
            statements: components["schemas"]["CorporateStatements"] | null;
            adjustments: components["schemas"]["CorporateAdjustment"][];
            assets: components["schemas"]["CorporateAsset"][];
            otherDepreciation: components["schemas"]["Decimal"];
            donations: components["schemas"]["CorporateDonation"][];
            interest: components["schemas"]["CorporateInterest"] | null;
            losses: components["schemas"]["CorporateLoss"][];
            openDifferences: components["schemas"]["CorporateOpenDifference"][];
            expenseTax: components["schemas"]["CorporateExpenseTax"] | null;
            advances: components["schemas"]["CorporateAdvances"] | null;
            relief: components["schemas"]["Decimal"];
        };
        /** @description The last computation. `stale`: something was entered since */
        CorporateComputed: {
            /** Format: date-time */
            at: string;
            by: string;
            currency: string;
            blocked: boolean;
            totalDue: components["schemas"]["Decimal"];
            taxLoss: components["schemas"]["Decimal"];
            stale: boolean;
        };
        /** @description One tax year of a client company; the fields up to `relief` are what a person enters */
        CorporateYearData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            taxYear: number;
            /** @description The rule packs kind of entity: `company`, `sole_trader` */
            entityKind: string;
            statements: components["schemas"]["CorporateStatements"] | null;
            adjustments: components["schemas"]["CorporateAdjustment"][];
            assets: components["schemas"]["CorporateAsset"][];
            otherDepreciation: components["schemas"]["Decimal"];
            donations: components["schemas"]["CorporateDonation"][];
            interest: components["schemas"]["CorporateInterest"] | null;
            losses: components["schemas"]["CorporateLoss"][];
            openDifferences: components["schemas"]["CorporateOpenDifference"][];
            expenseTax: components["schemas"]["CorporateExpenseTax"] | null;
            advances: components["schemas"]["CorporateAdvances"] | null;
            relief: components["schemas"]["Decimal"];
            computed: components["schemas"]["CorporateComputed"] | null;
            checked: components["schemas"]["VatStep"] | null;
            approved: components["schemas"]["VatStep"] | null;
            closed: components["schemas"]["VatStep"] | null;
            filed: components["schemas"]["VatFiling"] | null;
            reopenReason: string | null;
            closes: number;
            /** @description The next filing is a correction */
            filedBefore: boolean;
        };
        CorporateYear: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["CorporateYearData"];
        };
        CorporateYearPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["CorporateYear"][];
        };
        /** @description The rule pack a year was computed with, and what a person still has to check */
        CorporateBasis: {
            taxYear: number;
            currency: string;
            packVersion: string;
            packChecksum: string;
            verify: components["schemas"]["EngineNote"][];
            notChecked: components["schemas"]["EngineNote"][];
        };
        /** @description One line of the working paper: `source` is the figure it starts from, `percent` what was applied, `amount` the result. `entered`: a person gave the amount. `verify`: the rule or its row is not confirmed */
        CorporateLine: {
            /** @enum {string} */
            section: "ACCOUNTS" | "INCREASES" | "DECREASES" | "RESULT" | "TAX" | "EXPENSE_TAX";
            key: string;
            ref: string | null;
            formCode: string | null;
            formRow: string | null;
            name: components["schemas"]["BgEn"];
            source: components["schemas"]["Decimal"] | null;
            /** @description Percent as decimal text */
            percent: string | null;
            amount: components["schemas"]["Decimal"];
            entered: boolean;
            difference: string | null;
            explanation: components["schemas"]["BgEn"];
            legalRef: string | null;
            verify: boolean;
        };
        /** @description An asset after the year */
        CorporateAssetYear: {
            ref: string;
            category: string;
            taxValue: components["schemas"]["Decimal"];
            /** @description Percent as decimal text */
            highestPercent: string;
            /** @description Percent as decimal text */
            percent: string;
            months: number;
            depreciation: components["schemas"]["Decimal"];
            accumulated: components["schemas"]["Decimal"];
            left: components["schemas"]["Decimal"];
        };
        /** @description A loss after the year; `usableUntil` is the last tax year for what is `left` */
        CorporateLossYear: {
            year: number;
            foreign: boolean;
            open: components["schemas"]["Decimal"];
            used: components["schemas"]["Decimal"];
            left: components["schemas"]["Decimal"];
            expired: boolean;
            usableUntil: number | null;
        };
        /** @description A temporary difference over the year: opening + added - reversed = closing */
        CorporateDifference: {
            code: string;
            name: components["schemas"]["BgEn"];
            opening: components["schemas"]["Decimal"];
            added: components["schemas"]["Decimal"];
            reversed: components["schemas"]["Decimal"];
            closing: components["schemas"]["Decimal"];
        };
        /** @description Interest for a forecast that was too low; `percent` and `amount` are null while the legal rate is not entered */
        CorporateForecastInterest: {
            base: components["schemas"]["Decimal"];
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            days: number;
            /** @description Percent as decimal text */
            percent: string | null;
            amount: components["schemas"]["Decimal"] | null;
            explanation: components["schemas"]["BgEn"];
            legalRef: string;
        };
        /** @description Something to file or pay; `effectiveDue` is moved past days off */
        CorporateDue: {
            ruleKey: string;
            title: components["schemas"]["BgEn"];
            period: string;
            /** Format: date */
            due: string;
            /** Format: date */
            effectiveDue: string | null;
            legalRef: string;
        };
        /** @description A rule the year breaks or comes near to; never an amount */
        CorporateFinding: {
            code: string;
            /** @enum {string} */
            severity: "blocks_filing" | "warning";
            ref: string | null;
            field: string | null;
            text: components["schemas"]["BgEn"];
            legalRef: string | null;
        };
        /** @description The year in one place */
        CorporateSummary: {
            accountingResult: components["schemas"]["Decimal"];
            increases: components["schemas"]["Decimal"];
            decreases: components["schemas"]["Decimal"];
            taxResult: components["schemas"]["Decimal"];
            taxProfit: components["schemas"]["Decimal"];
            taxLoss: components["schemas"]["Decimal"];
            lossUsed: components["schemas"]["Decimal"];
            /** @description Percent as decimal text */
            taxPercent: string;
            tax: components["schemas"]["Decimal"];
            relief: components["schemas"]["Decimal"];
            annualTax: components["schemas"]["Decimal"];
            advancesPaid: components["schemas"]["Decimal"];
            toPay: components["schemas"]["Decimal"];
            overpaid: components["schemas"]["Decimal"];
            expenseTax: components["schemas"]["Decimal"];
            interest: components["schemas"]["Decimal"];
            totalDue: components["schemas"]["Decimal"];
        };
        /** @description The working paper, the registers after the year and what the rules say about it */
        CorporateYearResult: {
            summary: components["schemas"]["CorporateSummary"];
            workingPaper: components["schemas"]["CorporateLine"][];
            assets: components["schemas"]["CorporateAssetYear"][];
            losses: components["schemas"]["CorporateLossYear"][];
            differences: components["schemas"]["CorporateDifference"][];
            interest: components["schemas"]["CorporateForecastInterest"] | null;
            due: components["schemas"]["CorporateDue"][];
            findings: components["schemas"]["CorporateFinding"][];
            blocked: boolean;
        };
        /** @description tax-engine's answer as it was. `fileAvailable` is always false: no file for the tax authority is made, and `fileNote` says why */
        CorporateResult: {
            basis: components["schemas"]["CorporateBasis"];
            entityKind: string;
            returnForm: string;
            fileAvailable: boolean;
            fileNote: components["schemas"]["BgEn"];
            result: components["schemas"]["CorporateYearResult"];
        };
        /** @description `previous_year_open`: the year before is here and not closed. `opening_differs`: losses, open differences or assets are not those it was closed with */
        CorporateMissingItem: {
            /** @enum {string} */
            code: "statements" | "previous_year_open" | "opening_differs";
            count: number;
            blocking: boolean;
        };
        /** @description Everything the year's screen shows */
        CorporateYearView: {
            year: components["schemas"]["CorporateYear"];
            missing: components["schemas"]["CorporateMissingItem"][];
            result: components["schemas"]["CorporateResult"] | null;
            /** @description The close shown; null: the last computation */
            snapshotRevision: number | null;
        };
        /** @description One close of a year */
        CorporateSnapshot: {
            revision: number;
            packVersion: string;
            packChecksum: string;
            currency: string;
            totalDue: components["schemas"]["Decimal"];
            /** @description SHA-256 of the kept JSON */
            checksum: string;
            /** Format: date-time */
            closedAt: string;
            closedBy: string;
        };
        CorporateSnapshotList: {
            items: components["schemas"]["CorporateSnapshot"][];
        };
        /** @description A close with what was entered and what it was computed to */
        CorporateSnapshotDetail: {
            snapshot: components["schemas"]["CorporateSnapshot"];
            inputs: components["schemas"]["CorporateInputs"];
            result: components["schemas"]["CorporateResult"];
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
         *     `months`), `payroll_not_computed`, `account_has_balance`, `entry_settled`, `entry_reversed`, `later_period_closed`,
         *     `previous_year_open` (the registers of a year that is not closed) or `retention_running` (with `keepUntil`)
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
    listBookAccounts: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "active" | "closed";
                type?: components["schemas"]["BookAccountType"];
                role?: components["schemas"]["BookAccountRole"];
                /** @description The beginning of the number, or part of the name */
                q?: string;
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
            /** @description One page of accounts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookAccountPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    createBookAccount: {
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
                "application/json": components["schemas"]["BookAccountCreate"];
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
                    "application/json": components["schemas"]["BookAccount"];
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
    startBookAccounts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BookChartStart"];
            };
        };
        responses: {
            /** @description How many were added */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookChartStarted"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getBookAccount: {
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
            /** @description The account */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookAccount"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteBookAccount: {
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
    updateBookAccount: {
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
                "application/merge-patch+json": components["schemas"]["BookAccountPatch"];
            };
        };
        responses: {
            /** @description The changed account */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookAccount"];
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
    transitionBookAccount: {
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
            /** @description The account in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookAccount"];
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
    listBookAccountHistory: {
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
    listJournalEntries: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "draft" | "posted";
                source?: components["schemas"]["JournalSource"];
                /** @description Entries with a line in this account */
                account?: string;
                from?: string;
                to?: string;
                /** @description Part of the description or of a document number */
                q?: string;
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
            /** @description One page of entries */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JournalEntryPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    createJournalEntry: {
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
                "application/json": components["schemas"]["JournalEntryCreate"];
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
                    "application/json": components["schemas"]["JournalEntry"];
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
    getJournalEntry: {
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
                    "application/json": components["schemas"]["JournalEntry"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteJournalEntry: {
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
    updateJournalEntry: {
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
                "application/merge-patch+json": components["schemas"]["JournalEntryPatch"];
            };
        };
        responses: {
            /** @description The changed entry */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JournalEntry"];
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
    transitionJournalEntry: {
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
                    "application/json": components["schemas"]["JournalEntry"];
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
    listJournalEntryHistory: {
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
    reverseJournalEntry: {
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
                "application/json": components["schemas"]["JournalEntryReversal"];
            };
        };
        responses: {
            /** @description The reversing entry */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JournalEntry"];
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
    listPostingRules: {
        parameters: {
            query: {
                /** @description The company: an entity id of practice-service */
                entityId: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The rules */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PostingRuleList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    changePostingRule: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The rule's `key` */
                rule: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PostingRuleChange"];
            };
        };
        responses: {
            /** @description The rule as it holds now */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PostingRule"];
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
    proposeJournalEntries: {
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
                "application/json": components["schemas"]["BookProposalRequest"];
            };
        };
        responses: {
            /** @description The drafts and what was left out */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookProposalResult"];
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
    listBankMovements: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "open" | "partly" | "matched" | "ignored";
                account?: string;
                statement?: string;
                from?: string;
                to?: string;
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
            /** @description One page of movements */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BankMovementPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    importBankMovements: {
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
                "application/json": components["schemas"]["BankStatementImport"];
            };
        };
        responses: {
            /** @description How many were stored */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BankStatementImported"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getBankMovement: {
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
            /** @description The movement */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BankMovementView"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteBankMovement: {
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
    transitionBankMovement: {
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
            /** @description The movement in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BankMovementView"];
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
    listBankMovementHistory: {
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
    listMatchSuggestions: {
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
            /** @description The suggestions */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MatchSuggestionList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    acceptBankMatch: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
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
                "application/json": components["schemas"]["BankMatchAccept"];
            };
        };
        responses: {
            /** @description The movement with its matches */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BankMovementView"];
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
    undoBankMatch: {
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
                "application/json": components["schemas"]["BankMatchUndo"];
            };
        };
        responses: {
            /** @description The movement */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BankMovementView"];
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
    listFixedAssets: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "active" | "disposed";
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
            /** @description One page of assets */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FixedAssetPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    createFixedAsset: {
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
                "application/json": components["schemas"]["FixedAssetCreate"];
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
                    "application/json": components["schemas"]["FixedAsset"];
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
    getFixedAsset: {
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
            /** @description The asset */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FixedAsset"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteFixedAsset: {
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
    updateFixedAsset: {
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
                "application/merge-patch+json": components["schemas"]["FixedAssetPatch"];
            };
        };
        responses: {
            /** @description The changed asset */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FixedAsset"];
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
    transitionFixedAsset: {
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
            /** @description The asset in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FixedAsset"];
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
    listFixedAssetHistory: {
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
    getFixedAssetPlan: {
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
            /** @description The plans */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FixedAssetPlans"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listBookMonths: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                status?: "open" | "checked" | "approved" | "closed";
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
                    "application/json": components["schemas"]["BookPeriodPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    openBookMonth: {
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
                "application/json": components["schemas"]["BookMonthCreate"];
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
                    "application/json": components["schemas"]["BookPeriod"];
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
    getBookMonth: {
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
                    "application/json": components["schemas"]["BookPeriod"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteBookMonth: {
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
    transitionBookMonth: {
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
                    "application/json": components["schemas"]["BookPeriod"];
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
    listBookMonthHistory: {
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
    getBookMonthView: {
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
                    "application/json": components["schemas"]["BookPeriodView"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listBookMonthSnapshots: {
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
            /** @description The snapshots */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookSnapshotList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listBookYears: {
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
            /** @description One page of years */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookPeriodPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    openBookYear: {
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
                "application/json": components["schemas"]["BookYearCreate"];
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
                    "application/json": components["schemas"]["BookPeriod"];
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
    getBookYear: {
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
            /** @description The year */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookPeriod"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteBookYear: {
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
    updateBookYear: {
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
                "application/merge-patch+json": components["schemas"]["BookYearPatch"];
            };
        };
        responses: {
            /** @description The changed year */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookPeriod"];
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
    transitionBookYear: {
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
            /** @description The year in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookPeriod"];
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
    listBookYearHistory: {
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
    getBookYearView: {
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
            /** @description The year */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookPeriodView"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    listBookYearSnapshots: {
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
            /** @description The snapshots */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookSnapshotList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getTrialBalance: {
        parameters: {
            query: {
                /** @description The company: an entity id of practice-service */
                entityId: string;
                /** @description First month; the last one when left out */
                from?: components["schemas"]["Month"];
                /** @description Last month; the first one when left out */
                to?: components["schemas"]["Month"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The trial balance */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TrialBalance"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getAccountLedger: {
        parameters: {
            query: {
                accountId: string;
                /** @description First month; the last one when left out */
                from?: components["schemas"]["Month"];
                /** @description Last month; the first one when left out */
                to?: components["schemas"]["Month"];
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
            /** @description One page of lines with a running balance */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountLedger"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getOpenItems: {
        parameters: {
            query: {
                /** @description The company: an entity id of practice-service */
                entityId: string;
                asOf?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The open items */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OpenItems"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getYearFigures: {
        parameters: {
            query: {
                /** @description The company: an entity id of practice-service */
                entityId: string;
                year: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The figures */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["YearFigures"];
                };
            };
            400: components["responses"]["Problem"];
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
    listCorporateYears: {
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
            /** @description One page of years */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateYearPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    openCorporateYear: {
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
                "application/json": components["schemas"]["CorporateYearCreate"];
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
                    "application/json": components["schemas"]["CorporateYear"];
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
    getCorporateYear: {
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
            /** @description The year */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateYear"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    deleteCorporateYear: {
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
    updateCorporateYear: {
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
                "application/merge-patch+json": components["schemas"]["CorporateYearPatch"];
            };
        };
        responses: {
            /** @description The updated year */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateYear"];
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
    transitionCorporateYear: {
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
            /** @description The year in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateYear"];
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
    listCorporateYearHistory: {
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
    getCorporateYearView: {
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
            /** @description The year */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateYearView"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    computeCorporateYear: {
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
            /** @description The computed year */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateYear"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    carryCorporateYear: {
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
            /** @description The year with its new opening figures */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateYear"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["Unavailable"];
        };
    };
    listCorporateSnapshots: {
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
                    "application/json": components["schemas"]["CorporateSnapshotList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
    getCorporateSnapshot: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
                revision: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The close */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateSnapshotDetail"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Unavailable"];
        };
    };
}
