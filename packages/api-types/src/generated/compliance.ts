/**
 * GENERATED from contracts/openapi/compliance.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/aml-files": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List AML files
         * @description Files of the firm that the caller may see, newest first by default. `counts` holds files per status for the filter chips. `q` is a beneficial owner's whole name or identifier (case ignored), matched through a keyed index since owners are sealed; no partial match. `sort`: `createdAt`, `updatedAt`, `status`, `nextReview`, `rating`.
         */
        get: operations["listAmlFiles"];
        put?: never;
        /**
         * Start an AML file for a client group (draft)
         * @description Creates a `draft` file with empty answers. A group with an open file (`draft`, `submitted`, `rereview`) answers 409 `duplicate`. Rating is computed from the answers; it stays empty until they are given.
         */
        post: operations["createAmlFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one AML file */
        get: operations["getAmlFile"];
        put?: never;
        post?: never;
        /**
         * Delete a draft file
         * @description Only a `draft` (a draft was never submitted); anything else is 409 `delete_not_allowed` with `reason` `not_draft`, and a held draft with `on_hold`. The sealed answers and owners are erased with it. Files are otherwise kept until the retention sweep deletes them (`keepUntil` passed).
         */
        delete: operations["deleteAmlFile"];
        options?: never;
        head?: never;
        /**
         * Edit the file header (review dates, note)
         * @description Merge patch of the file data: `lastReview`, `nextReview` and `note` change here; every other field is kept by the service (sent ones are ignored), and answers, checks, owners and documents have their own operations. 409 `record_locked` when the file is `submitted`, `approved` or `rejected`.
         */
        patch: operations["updateAmlFile"];
        trace?: never;
    };
    "/v1/aml-files/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Submit, approve, reject or reopen a file for review
         * @description `to` is one of the file's `actions`: `submitted` (all checks done, rating set), `approved` or `rejected` (needs `input.comment`), `rereview` (reopen an approved file).
         *     A file rated `high` is approved only with `aml.approve`: a member without it gets 403 `partner_only`; the preparer approving their own file gets 403 `reviewer_must_differ`. Approving sets `lastReview` and `nextReview` (low: 2 years, medium: 1 year, high: 6 months `[verify]`). Submitting emits `aml.submitted` (and `aml.high_risk` for a high rating); approving emits `aml.approved`. A move the state machine does not allow is 409 `transition_not_allowed`; open checks are 422 `checks_incomplete` (member `missing`: the check keys not done, and `rating` while the file has none); `submitted` is offered in `actions` only once nothing is missing. Rejecting needs `input.comment` (the history line's note). `rereview` keeps the round as it was approved (`/rounds`) and starts every check again. Submitting, approving and reopening rate the file again from its answers.
         */
        post: operations["transitionAmlFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one AML file */
        get: operations["listAmlFileHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/rounds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The earlier review rounds of one AML file
         * @description A re-review works on the same file; the round before it is kept as it stood (answers, checks, owners, document
         *     references, rating, who prepared and approved it and when), sealed at rest and read only, until the file itself
         *     is deleted. Newest first; empty for a file that was never reviewed again.
         */
        get: operations["listAmlRounds"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/retention": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Keep a file longer (partner)
         * @description `reason` says which date changes, never what led to it:
         *     `longer_term` (needs `keepUntil`): a later end, at most two years after the ordinary one (`baseUntil`); only for
         *     a file that has an end date (the client is `former`, or the file was rejected for a prospect), else 400 `no_end_date`.
         *     `calendar_year` (needs `countFrom`, a 1 January no later than next year's): the period is counted from the
         *     start of that calendar year when that ends later; it may be set while the client is still active.
         *     Neither ever shortens the time (400 `not_later`); past the limit is 400 `too_late`, another day than 1 January
         *     400 `not_year_start`, a missing date 400 `required`.
         *     Works in every status, a locked file too. No event and no notice is sent.
         */
        put: operations["lengthenAmlRetention"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/hold": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Hold a file (partner)
         * @description While a file is held it is not deleted, whatever its `keepUntil`: the retention sweep leaves it alone and a held
         *     draft cannot be deleted (409 `delete_not_allowed`, `reason` `on_hold`). The hold stays until a partner lifts it,
         *     also when the client comes back and leaves again. Works in every status. Holding it again for the same reason
         *     changes nothing. No event and no notice is sent.
         */
        put: operations["holdAmlFile"];
        post?: never;
        /**
         * Lift the hold of a file (partner)
         * @description A file whose `keepUntil` has passed is then deleted by the next retention sweep. Lifting where there is no hold changes nothing.
         */
        delete: operations["liftAmlHold"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/answers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the risk answers; the rating follows
         * @description Replaces the answers and recomputes `rating` and `ratingReasons` with the rule pack of the firm (country, cash, politically exposed person, ownership structure); a politically exposed person gives `high` whatever the other answers. A rating change on a `submitted` file is refused (409 `record_locked`).
         */
        put: operations["setAmlAnswers"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/checks/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Record the result of one check (identity, register, source of funds, sanctions)
         * @description Check keys: `id`, `reg`, `ubo`, `funds`, `pep`, `rating`, and `partner` (high risk only, set by approval; here 400 `not_allowed` on `key`). A done check records `doneAt` and `doneBy`; marking it not done clears them. A done `reg` needs `evidenceDate` (the extract's date); one older than 6 months is 422 `extract_too_old` `[verify]`. An `evidenceDate` in the future is 400 `in_future`.
         */
        put: operations["setAmlCheck"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/owners": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add a beneficial owner
         * @description Owner details (name, identifier, date of birth, share) are encrypted at rest and never leave the service in events or logs. The service gives the owner its `id`. A retry with the same `Idempotency-Key` answers the file as it is now and adds nothing.
         */
        post: operations["addBeneficialOwner"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/owners/{ownerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove a beneficial owner
         * @description A draft forgets the owner. Once the file was submitted the owner stays on it, marked `supersededAt` and `supersededBy`, and no longer changes (404).
         */
        delete: operations["removeBeneficialOwner"];
        options?: never;
        head?: never;
        /** Edit a beneficial owner */
        patch: operations["updateBeneficialOwner"];
        trace?: never;
    };
    "/v1/aml-files/{id}/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Attach a document reference (the file itself stays in document-service)
         * @description Holds the document id and its kind only (`addedAt` is set by the service), and for an `id_card` the day the
         *     identity document expires (`expiresOn`, AF33; on another kind 400 `not_allowed`). The same document twice is 409 `duplicate` (a superseded reference does not count). The caller must be allowed to read the document (checked by document-service when it is opened).
         */
        post: operations["addAmlDocument"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/aml-files/{id}/documents/{documentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove a document reference
         * @description A draft forgets the reference, and the firm file is no longer held for it (it is not deleted). Once the file was submitted the reference stays, marked `supersededAt` and `supersededBy`.
         */
        delete: operations["removeAmlDocument"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/training-log": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List AML training entries
         * @description Entries of the firm, newest training first; filter by member (account id) or calendar year. `limit` out of range, a `year` outside 2000-2100 or a bad `cursor` is 400 `validation_failed`.
         */
        get: operations["listTrainingLog"];
        put?: never;
        /**
         * Log a training
         * @description Records that a member took an AML training on a date. Entries are not edited; a wrong one is corrected with a new entry and the old one is deleted by a partner (`DELETE`). A `trainedOn` after today (Europe/Sofia) is 400 `validation_failed` (`in_future`). A retry with the same `Idempotency-Key` answers the entry the first request made; the same key with another body is 422 `idempotency_key_reused`. Each entry gets a history line (type `training_entry`) on create and delete.
         */
        post: operations["addTrainingEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/training-log/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Delete a training entry (partner)
         * @description Deletes the entry for good (a history line stays). Another firm's entry is 404.
         */
        delete: operations["deleteTrainingEntry"];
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
            /** @example compliance-service */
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
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked" | "aml_submitted" | "aml_approved" | "aml_rejected";
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate";
            lockReason?: components["schemas"]["LockReason"];
            /** @description Why a delete is not allowed (`not_draft`, `on_hold`) */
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
        /** @enum {string} */
        RiskRating: "low" | "medium" | "high";
        /** @enum {string} */
        CheckKey: "id" | "reg" | "ubo" | "funds" | "pep" | "rating" | "partner";
        /** @description The risk questions of the firm. The rating is computed from them; the answers are encrypted at rest. */
        AmlAnswers: {
            /**
             * @description ISO 3166 code of the client's main country
             * @example BG
             */
            country: string;
            /**
             * @description Cash-intensive business
             * @enum {string}
             */
            cash: "yes" | "no";
            /**
             * @description The client or a beneficial owner is a politically exposed person or related to one; `yes` always rates the file `high`
             * @enum {string}
             */
            pep: "yes" | "no";
            /**
             * @description Ownership structure
             * @enum {string}
             */
            owners: "simple" | "complex";
        };
        AmlCheck: {
            key: components["schemas"]["CheckKey"];
            done: boolean;
            /** Format: date-time */
            doneAt?: string;
            /** @description Member id */
            doneBy?: string;
            /**
             * Format: date
             * @description Date of the evidence (for `reg`, the extract date)
             */
            evidenceDate?: string;
            note?: string;
        };
        AmlCheckInput: {
            done: boolean;
            /** Format: date */
            evidenceDate?: string;
            note?: string;
        };
        /** @description Fields are encrypted at rest. */
        BeneficialOwnerData: {
            /** @example Иван Примерен */
            name: string;
            /**
             * @description National identifier or foreign equivalent (fake in examples)
             * @example 0000000000
             */
            identifier?: string;
            /** Format: date */
            birthDate?: string;
            /** @example BG */
            country?: string;
            /** @example 51.00 */
            sharePercent: string;
            /**
             * @description How control is held
             * @enum {string}
             */
            control?: "shares" | "voting" | "other";
        };
        BeneficialOwner: components["schemas"]["BeneficialOwnerData"] & {
            /** Format: uuid */
            id: string;
            /**
             * Format: date-time
             * @description Set when the owner was taken off a file that had been submitted
             */
            supersededAt?: string;
            /** @description Member id */
            supersededBy?: string;
        };
        AmlDocumentRef: {
            /** Format: uuid */
            documentId: string;
            /** @enum {string} */
            kind: "id_card" | "register_extract" | "ownership_declaration" | "funds_evidence" | "other";
            /** Format: date-time */
            addedAt?: string;
            /**
             * Format: date
             * @description AF33, `id_card` only. The day the identity document expires; the expiry alerts read it
             */
            expiresOn?: string;
            /**
             * Format: date-time
             * @description Set by the service when the reference was taken off a file that had been submitted
             */
            supersededAt?: string;
            /** @description Member id */
            supersededBy?: string;
        };
        AmlFileCreate: {
            /**
             * Format: uuid
             * @description The client group
             */
            clientId: string;
            answers?: components["schemas"]["AmlAnswers"];
            note?: string;
        };
        AmlFileData: {
            /**
             * Format: uuid
             * @description The client group (read only after creation)
             */
            clientId?: string;
            rating?: components["schemas"]["RiskRating"];
            /** @description Answer keys that raised the rating (`country`, `cash`, `pep`, `owners`) */
            ratingReasons?: string[];
            answers?: components["schemas"]["AmlAnswers"];
            checks?: components["schemas"]["AmlCheck"][];
            owners?: components["schemas"]["BeneficialOwner"][];
            documents?: components["schemas"]["AmlDocumentRef"][];
            /** @description Member id */
            preparedBy?: string;
            /**
             * Format: date-time
             * @description When this round was submitted
             */
            submittedAt?: string;
            /** @description Member id of the reviewer */
            approvedBy?: string;
            /**
             * Format: date-time
             * @description When this round was approved
             */
            approvedAt?: string;
            /** Format: date */
            lastReview?: string;
            /** Format: date */
            nextReview?: string;
            /**
             * Format: date
             * @description Set by the system when practice-service reports the client `former`: that day plus the retention period (5 years `[verify]`); or when the file is rejected while the group is not a client: the rejection day plus that period. Removed when the group becomes a client (again). The file is deleted after this date unless it is held; a partner may set a later one (`/retention`).
             */
            keepUntil?: string;
            retention?: components["schemas"]["AmlRetention"];
            hold?: components["schemas"]["AmlHold"];
            note?: string;
        };
        /** @description What `keepUntil` comes from, once a partner changed it (read only) */
        AmlRetention: {
            /**
             * Format: date
             * @description The end of the ordinary period; absent while the client is active
             */
            baseUntil?: string;
            /**
             * Format: date
             * @description The 1 January the period is counted from
             */
            countFrom?: string;
            /**
             * Format: date
             * @description The later end a partner set
             */
            longerUntil?: string;
        };
        /** @description The file is not deleted while it is held (read only) */
        AmlHold: {
            /** @enum {string} */
            reason: "firm_decision" | "legal_claim";
            /** Format: date-time */
            placedAt: string;
            /** @description Member id */
            placedBy: string;
        };
        AmlRetentionInput: {
            /**
             * @description Which date changes (a neutral code)
             * @enum {string}
             */
            reason: "longer_term" | "calendar_year";
            /**
             * Format: date
             * @description With `longer_term`: the new end
             */
            keepUntil?: string;
            /**
             * Format: date
             * @description With `calendar_year`: the 1 January the period is counted from
             */
            countFrom?: string;
        };
        AmlHoldInput: {
            /**
             * @description A neutral code; there is no free text
             * @enum {string}
             */
            reason: "firm_decision" | "legal_claim";
        };
        AmlRound: {
            round: number;
            /**
             * Format: date-time
             * @description When the next review began
             */
            closedAt: string;
            /** @description Member id or `system` */
            closedBy: string;
            data: components["schemas"]["AmlFileData"];
        };
        AmlRoundList: {
            items: components["schemas"]["AmlRound"][];
        };
        AmlFile: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["AmlFileData"];
            status?: {
                /** @enum {unknown} */
                key?: "draft" | "submitted" | "approved" | "rejected" | "rereview";
            };
        };
        AmlFilePage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["AmlFile"][];
        };
        TrainingEntryData: {
            /** Format: uuid */
            memberId: string;
            /** Format: date */
            trainedOn: string;
            /** @example Yearly AML refresher */
            topic: string;
            /** @example 2.0 */
            hours?: string;
            provider?: string;
        };
        TrainingEntry: components["schemas"]["TrainingEntryData"] & {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            createdAt: string;
        };
        TrainingPage: {
            items: components["schemas"]["TrainingEntry"][];
            nextCursor: string | null;
        };
    };
    responses: {
        /** @description `audit_unavailable`: the record of this access decision could not be written; the request is refused, try again shortly (contracts/events/audit.md) */
        AuditUnavailable: {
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
         *     `delete_not_allowed` (with `reason`) or `duplicate`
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
        /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
        Query: string;
        /** @description A field name, `-` in front for descending (`-due`) */
        Sort: string;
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
    listAmlFiles: {
        parameters: {
            query?: {
                status?: "draft" | "submitted" | "approved" | "rejected" | "rereview";
                /** @description Client group id */
                client?: string;
                rating?: components["schemas"]["RiskRating"];
                /** @description Files whose next review is before this date */
                dueBefore?: string;
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description A field name, `-` in front for descending (`-due`) */
                sort?: components["parameters"]["Sort"];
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
            /** @description One page of files */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFilePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createAmlFile: {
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
                "application/json": components["schemas"]["AmlFileCreate"];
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
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getAmlFile: {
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
            /** @description The file (with its answers, checks, owners and document references) */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteAmlFile: {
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
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateAmlFile: {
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
                "application/merge-patch+json": components["schemas"]["AmlFileData"];
            };
        };
        responses: {
            /** @description The updated file */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    transitionAmlFile: {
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
            /** @description The file in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listAmlFileHistory: {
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listAmlRounds: {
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
            /** @description The closed rounds */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlRoundList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    lengthenAmlRetention: {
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
                "application/json": components["schemas"]["AmlRetentionInput"];
            };
        };
        responses: {
            /** @description The file with its new dates */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    holdAmlFile: {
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
                "application/json": components["schemas"]["AmlHoldInput"];
            };
        };
        responses: {
            /** @description The held file */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    liftAmlHold: {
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
            /** @description The file without the hold */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setAmlAnswers: {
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
                "application/json": components["schemas"]["AmlAnswers"];
            };
        };
        responses: {
            /** @description The file with the new rating */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setAmlCheck: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                key: components["schemas"]["CheckKey"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AmlCheckInput"];
            };
        };
        responses: {
            /** @description The file with the check */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    addBeneficialOwner: {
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
                "application/json": components["schemas"]["BeneficialOwnerData"];
            };
        };
        responses: {
            /** @description The file with the owner added */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    removeBeneficialOwner: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                ownerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The file without the owner, or with it superseded */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateBeneficialOwner: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                ownerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["BeneficialOwnerData"];
            };
        };
        responses: {
            /** @description The file with the owner changed */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    addAmlDocument: {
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
                "application/json": components["schemas"]["AmlDocumentRef"];
            };
        };
        responses: {
            /** @description The file with the reference added */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    removeAmlDocument: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                documentId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The file without the reference, or with it superseded */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AmlFile"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listTrainingLog: {
        parameters: {
            query?: {
                member?: string;
                year?: number;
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
                    "application/json": components["schemas"]["TrainingPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    addTrainingEntry: {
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
                "application/json": components["schemas"]["TrainingEntryData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TrainingEntry"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteTrainingEntry: {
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
