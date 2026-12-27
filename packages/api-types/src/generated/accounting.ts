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
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked" | "aml_submitted" | "aml_approved" | "aml_rejected" | "vat_period_checked" | "vat_period_closed";
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate";
            lockReason?: components["schemas"]["LockReason"];
            /** @description Why a delete is not allowed (`not_draft`) */
            reason?: string;
            /** @description With `record_changed` */
            currentVersion?: number;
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
         *     and number), `entries_changed` (the month changed while its return was computed) or `retention_running` (with `keepUntil`)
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
