/**
 * GENERATED from contracts/openapi/bff-firm.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/api/firm/v1/today": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** My work today: waiting for my review, risk, my time this week */
        get: operations["firmToday"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/triage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The triage inbox with counts */
        get: operations["firmTriage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/planner": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The planner for one week */
        get: operations["firmPlanner"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/reports/{name}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One report */
        get: operations["firmReport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Search across clients, entities, jobs and more */
        get: operations["firmSearch"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/overview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One client: group, entities, people, facts, open work, requests, invoices */
        get: operations["firmClientOverview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Server-sent events for the open screens */
        get: operations["firmEvents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/firm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read the firm settings */
        get: operations["getFirm"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit the firm settings */
        patch: operations["patchFirm"];
        trace?: never;
    };
    "/api/firm/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The signed-in member: roles, permissions and the CSRF token */
        get: operations["getMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/jobs/{id}/checklist": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The checklist of a job */
        get: operations["getJobChecklist"];
        /** Tick, add or reorder checklist steps */
        put: operations["saveJobChecklist"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/comments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The comment thread of a record, oldest first */
        get: operations["listComments"];
        put?: never;
        /** Comment on a record, mentioning colleagues */
        post: operations["createComment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/{records}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List records of one type */
        get: operations["listRecords"];
        put?: never;
        /** Create a record */
        post: operations["createRecord"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/{records}/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one record */
        get: operations["getRecord"];
        put?: never;
        post?: never;
        /** Delete or archive a record (types that allow it) */
        delete: operations["deleteRecord"];
        options?: never;
        head?: never;
        /** Edit a record */
        patch: operations["editRecord"];
        trace?: never;
    };
    "/api/firm/v1/{records}/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Move a record to another status */
        post: operations["transitionRecord"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Check the uploaded bytes of a firm file */
        post: operations["completeFirmFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/timesheets/{memberId}/{week}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One member's week (created empty on first read) */
        get: operations["getTimesheet"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/timesheets/{memberId}/{week}/{action}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Submit, approve or send back a week */
        post: operations["timesheetAction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/aml-files/{id}/answers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Set the risk answers of an AML file; the rating follows */
        put: operations["setAmlAnswers"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/aml-files/{id}/checks/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Record the result of one AML check */
        put: operations["setAmlCheck"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/aml-files/{id}/owners": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add a beneficial owner to an AML file */
        post: operations["addAmlOwner"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/invoices/{id}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Record a payment received outside the portal */
        post: operations["recordInvoicePayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/invoices/{id}/remind": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Ask the client to pay an issued invoice */
        post: operations["remindInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The signed-in person's notification settings (event x channel, quiet hours) */
        get: operations["getNotificationPreferences"];
        /** Change language, quiet hours or channel switches */
        put: operations["updateNotificationPreferences"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/devices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The push devices of the signed-in person */
        get: operations["listNotificationDevices"];
        put?: never;
        /** Register this install for push */
        post: operations["registerNotificationDevice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/devices/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove a push device */
        delete: operations["removeNotificationDevice"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/inbox": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The in-app notices of the signed-in person, newest first */
        get: operations["listNotificationInbox"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/inbox/{id}/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mark one in-app notice read */
        post: operations["markNotificationRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/access-log": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Who reached the firm's records (partners) */
        get: operations["firmAccessLog"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/penalties": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The filing deadlines of a tax year with the fine of each rule */
        get: operations["firmPenalties"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/proposals/{id}/send": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Send a draft proposal for e-signature */
        post: operations["sendProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/portal-access/{id}/invite": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mail the contact of a portal access an invitation to the portal (again)
         * @description practice-service `POST /v1/portal-access/{id}/invite`, with the caller's token and `If-Match`. The access must be
         *     `invited` (else 409 `transition_not_allowed`), the contact active and with an address (else 400 `validation_failed`
         *     on `email`). 503 `identity_unavailable`: nothing was sent and nothing changed. The record's `invite` action says
         *     when it may be used. The answer is the record with `invitedAt` and `invitationId`.
         */
        post: operations["invitePortalAccess"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/{records}/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Changes of one record */
        get: operations["recordHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/{records}/bulk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Apply one action to several records */
        post: operations["bulkRecords"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/home": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** To-dos: sign, approve, power of attorney, meetings, requested items, pay */
        get: operations["portalHome"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/entities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The entities the contact may see (switcher)
         * @description The entities of each client group the contact has portal access to (practice-service, read with the contact's
         *     token; narrowed to the entities the access names). A refusal by practice-service is passed on.
         */
        get: operations["portalEntities"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/requests/{id}/items/{itemId}/upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask for a pre-signed upload URL for a requested item
         * @description Registers the file with document-service (`source: portal`, shared, this year's folder, linked to the request
         *     item) and returns where to PUT the bytes. `Idempotency-Key` is passed on when sent.
         */
        post: operations["portalRequestItemUpload"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/requests/{id}/items/{itemId}/upload/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Finish an upload: the bytes are in the object store
         * @description Call after the PUT to the address `upload` returned. The file must be the contact's own upload for this client
         *     group, request and item (else 404, nothing completed); document-service then checks the bytes (the file becomes
         *     `received`, or `rejected` with 422 `size_mismatch`, `unsupported_file_type`, `unreadable_file`,
         *     `too_many_pages`, `malware_detected`, `polyglot_file` or `active_content`, P08) and publishes `document.received`, which work-service files against the request item.
         *     Repeating the call is harmless.
         */
        post: operations["portalRequestItemUploadComplete"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/approvals/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve, or ask a question
         * @description The answer goes to work-service (`comment` is its `question`); `If-Match` is passed on when sent.
         */
        post: operations["portalAnswerApproval"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/proposals/{id}/sign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Sign a proposal */
        post: operations["portalSignProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/poas/{id}/sign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Sign a power of attorney */
        post: operations["portalSignPoa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/meetings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Meetings of the contact entities */
        get: operations["portalListMeetings"];
        put?: never;
        /** Book a meeting */
        post: operations["portalBookMeeting"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/meetings/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Accept, move or cancel a meeting */
        post: operations["portalMeetingTransition"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/invoices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Invoices addressed to the contact entities */
        get: operations["portalListInvoices"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/invoices/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One invoice */
        get: operations["portalGetInvoice"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/invoices/{id}/pay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Start payment of an invoice */
        post: operations["portalPayInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Messages with the firm
         * @description The chat of the client group (conversation-service), oldest first.
         */
        get: operations["portalListMessages"];
        put?: never;
        /**
         * Send a message to the firm
         * @description Into `threadId`, else the chat of the client group (`client`, or the one whose entity is `entityId`).
         */
        post: operations["portalSendMessage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Documents the firm shared with the contact
         * @description The client group's files shared with the contact and their own uploads (document-service).
         */
        get: operations["portalListDocuments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Tell the firm about a change (creates a triage item) */
        post: operations["portalReportChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/colleagues": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Colleagues of the contact at the same entities */
        get: operations["portalListColleagues"];
        put?: never;
        /** Invite a colleague */
        post: operations["portalInviteColleague"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/account": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The contact account
         * @description The contact (from the portal access); names come with the service operations that offer them.
         */
        get: operations["portalAccount"];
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
        /**
         * @description Why the request was refused: the closed list `denyReasons` of contracts/permissions/catalogue.yaml
         *     (`pnpm contracts:check` keeps this enum equal to it). `not_found` is answered 404; every other reason is a
         *     403 with the reason as `code`. `reviewer_must_differ` comes from a state machine guard, not the permission check.
         * @enum {string}
         */
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch";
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
            /** @description Why a delete is not allowed (`has_invoices`, `has_filed_jobs`, ...) */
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
        /** @description JSON Merge Patch (RFC 7396) of the record's `data`; `null` clears a field. Sent as `application/merge-patch+json`. */
        MergePatch: Record<string, unknown>;
        TransitionRequest: {
            /** @description Target status key (one of the record's `actions`) */
            to: string;
            /** @description The fields the action asks for */
            input?: {
                [key: string]: unknown;
            };
        };
        AmlAnswers: {
            /** @description Main country of the client (ISO 3166) */
            country: string;
            /** @enum {string} */
            cash: "yes" | "no";
            /** @enum {string} */
            pep: "yes" | "no";
            /** @enum {string} */
            owners: "simple" | "complex";
        };
        AmlCheckInput: {
            done: boolean;
            /** Format: date */
            evidenceDate?: string;
            note?: string;
        };
        AmlOwnerInput: {
            name: string;
            identifier?: string;
            /** Format: date */
            birthDate?: string;
            country?: string;
            sharePercent: string;
            /** @enum {string} */
            control?: "shares" | "voting" | "other";
        };
        PaymentInput: {
            /** @description Above zero, in the invoice's currency */
            amount: string;
            /** Format: date */
            paidOn: string;
            /** @enum {string} */
            method: "bank_transfer" | "cash" | "card" | "other";
            /** @description The bank reference, never card data */
            reference?: string;
        };
        NotificationQuietHours: {
            enabled: boolean;
            start?: string;
            end?: string;
        };
        NotificationChannelState: {
            /** @enum {string} */
            channel: "email" | "push" | "sms" | "viber" | "in_app";
            enabled: boolean;
            default: boolean;
        };
        NotificationSetting: {
            eventKey: string;
            /** @enum {string} */
            audience: "member" | "contact" | "account";
            /** @description Name for the settings screen in the caller's language */
            label: string;
            /** @description true: the channels cannot be switched (security notices) */
            locked: boolean;
            channels: components["schemas"]["NotificationChannelState"][];
        };
        NotificationPreferences: {
            /** @enum {string} */
            locale: "bg" | "en";
            timeZone: string;
            quietHours: components["schemas"]["NotificationQuietHours"];
            notifications: components["schemas"]["NotificationSetting"][];
        };
        NotificationPreferencesUpdate: {
            /** @enum {string} */
            locale?: "bg" | "en";
            quietHours?: components["schemas"]["NotificationQuietHours"];
            settings?: {
                eventKey: string;
                channel: string;
                enabled: boolean;
            }[];
        };
        NotificationDeviceInput: {
            /** @description The push token of this install; stored sealed, never returned */
            token: string;
            /** @enum {string} */
            platform: "ios" | "android" | "web";
        };
        NotificationDevice: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            platform: "ios" | "android" | "web";
            /** Format: date-time */
            registeredAt: string;
            /** Format: date-time */
            lastSeenAt: string;
        };
        NotificationDevices: {
            devices: components["schemas"]["NotificationDevice"][];
        };
        NotificationInboxItem: {
            /** Format: uuid */
            id: string;
            eventKey: string;
            title: string;
            body: string;
            /** @description App path to open */
            path: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            readAt?: string | null;
        };
        NotificationInbox: {
            items: components["schemas"]["NotificationInboxItem"][];
        };
        AccessLogEntry: {
            /** Format: uuid */
            decisionId: string;
            /** Format: date-time */
            time: string;
            actor: {
                /** @enum {string|null} */
                relationship: "owner" | "delegate" | "staff" | "service" | "member" | "contact" | null;
                bundle: string | null;
                /** @description The acting party's id (an account or service id), never a name */
                id: string;
            };
            service: string;
            permission: string;
            resourceType: string;
            /** @enum {string} */
            result: "allow" | "deny";
        };
        AccessLogPage: {
            items: components["schemas"]["AccessLogEntry"][];
            nextCursor: string | null;
        };
        Penalty: {
            key: string;
            legalRef: string | null;
            /** @description null: the rule pack does not know the amount */
            min: string | null;
            max: string | null;
            repeatMax: string | null;
            /** @description true: not checked against the primary source */
            verify: boolean;
        };
        PenaltyRule: {
            ruleKey: string;
            /** @description The rule's title from the pack's `deadlines.yaml`, a LocalText (language tag to text, CY19) */
            title: null | {
                [key: string]: string;
            };
            period: string;
            due: string;
            legalRef: string | null;
            verify: boolean;
            penalty: null | components["schemas"]["Penalty"];
        };
        PenaltyView: {
            taxYear: number | null;
            /** @enum {string|null} */
            currency: "BGN" | "EUR" | null;
            rules: components["schemas"]["PenaltyRule"][];
        };
        SendProposalRequest: {
            /** @description Cover text, passed to the e-signature provider only */
            message?: string;
            /**
             * @description How the signer is reached (default `portal`)
             * @enum {string}
             */
            channel?: "portal" | "email";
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
        BulkRequest: {
            ids: string[];
            /** @description An action key (`assign`, `approve`, `archive`) */
            action: string;
            input?: {
                [key: string]: unknown;
            };
        };
        BulkResult: {
            results: {
                /** Format: uuid */
                id: string;
                ok: boolean;
                /** @description The error code when not ok */
                code?: string;
            }[];
        };
        /** @description A decimal amount as a string, with its currency (BGN for periods up to 2025, EUR from 2026) */
        Money: {
            /** @example 120.00 */
            amount: string;
            /** @enum {string} */
            currency: "BGN" | "EUR";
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
        RecordType: "clients" | "entities" | "contacts" | "engagements" | "services" | "proposals" | "poas" | "keps" | "jobs" | "tasks" | "deadlines" | "requests" | "meetings" | "nra-letters" | "approvals" | "time-entries" | "timesheets" | "automations" | "mailboxes" | "triage-items" | "messages" | "templates" | "files" | "invoices" | "extra-work" | "aml-files" | "members" | "invites" | "absences" | "assignments" | "facts" | "intake-forms" | "portal-access";
        /** @description Names of the sections that failed or timed out (2 s per call); the screen shows them with "try again". Absent when all parts answered. */
        Partial: string[];
        /** @description One block of a composed screen. `items` are record envelopes or small rows, depending on the section; they hold ids and codes, labels come from the BFF. */
        Section: {
            /** @example waiting-for-review */
            key?: string;
            count?: number;
            items?: {
                [key: string]: unknown;
            }[];
        };
        /** @description A composed firm screen (fan-out over the services) */
        Screen: {
            sections: components["schemas"]["Section"][];
            partial?: components["schemas"]["Partial"];
        };
        ChecklistItem: {
            text: string;
            done: boolean;
            /** Format: uuid */
            readonly doneBy?: string;
            /** Format: date-time */
            readonly doneAt?: string;
        };
        Checklist: {
            /** Format: uuid */
            jobId: string;
            /** @description Sent back as `If-Match` when saving */
            version: number;
            items: components["schemas"]["ChecklistItem"][];
            lock?: components["schemas"]["Lock"];
        };
        ChecklistInput: {
            items: components["schemas"]["ChecklistItem"][];
        };
        CommentInput: {
            /** @example work:job:2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a */
            record: string;
            /** @description Personal data; never in events or logs */
            body: string;
            /** @description Member ids mentioned in the text */
            mentions?: string[];
        };
        Comment: {
            /** Format: uuid */
            id: string;
            record: string;
            /** Format: uuid */
            authorId: string;
            body: string;
            mentions: string[];
            version?: number;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            editedAt?: string | null;
            /** Format: date-time */
            deletedAt?: string | null;
        };
        CommentPage: {
            items: components["schemas"]["Comment"][];
            nextCursor: string | null;
        };
        SearchResult: {
            items: {
                type: components["schemas"]["RecordType"];
                /** Format: uuid */
                id: string;
                /** @example Sample Trade EOOD */
                title: string;
                /** Format: uuid */
                clientId?: string;
                /** @description The record's status key */
                state?: string;
                /** @description The status in the language asked for */
                stateLabel?: string;
            }[];
            partial?: components["schemas"]["Partial"];
        };
        Firm: {
            /** Format: uuid */
            id: string;
            /** @example Sample Accounting Ltd */
            name: string;
            /** @enum {string} */
            defaultLanguage?: "bg" | "en";
            /** @example Europe/Sofia */
            timezone?: string;
            /** @example firm.example */
            mailDomain?: string;
        };
        FirmPatch: {
            name?: string;
            /** @enum {string} */
            defaultLanguage?: "bg" | "en";
            timezone?: string;
        };
        /**
         * @description `memberId` is the member's account id (token `sub`), the id the firm services use for assignees and preparers.
         *     `roles` are the token's `ws_roles`; `permissions` follow from them by the catalogue (contracts/permissions).
         */
        Me: {
            /** Format: uuid */
            memberId: string;
            /** Format: uuid */
            firmId: string;
            /** @example Sample Member */
            displayName?: string;
            roles: string[];
            permissions?: string[];
            /** @description Cookie sessions only */
            csrfToken: string;
            /** @description The active firm from identity-service; absent when identity did not answer in time (then `partial` is `[firm]`) */
            firm?: components["schemas"]["Firm"];
            partial?: components["schemas"]["Partial"];
        };
        /** @enum {string} */
        TodoKind: "sign" | "approve" | "poa" | "meeting" | "request_item" | "pay";
        PortalTodo: {
            kind: components["schemas"]["TodoKind"];
            /**
             * Format: uuid
             * @description Id of the record the to-do comes from
             */
            id: string;
            title: string;
            /** Format: date */
            due?: string;
            status?: components["schemas"]["Status"];
            actions?: components["schemas"]["Action"][];
        };
        PortalHome: {
            todos: components["schemas"]["PortalTodo"][];
            partial?: components["schemas"]["Partial"];
        };
        PortalEntity: {
            /** Format: uuid */
            id: string;
            /**
             * Format: uuid
             * @description The client group of the entity (the `client` parameter)
             */
            clientId: string;
            /** @example Sample Trade EOOD */
            name: string;
            /** @example company */
            kind?: string;
        };
        UploadRequest: {
            /** @example statement.pdf */
            fileName: string;
            /** @example application/pdf */
            contentType: string;
            /** @description Bytes */
            size: number;
        };
        CompleteUploadRequest: {
            /**
             * Format: uuid
             * @description `fileId` of the UploadTarget
             */
            fileId: string;
        };
        UploadTarget: {
            /**
             * Format: uri
             * @description Pre-signed object-store URL: the client PUTs the bytes there, not through the BFF
             */
            uploadUrl: string;
            /** @description Headers the PUT must send */
            headers?: {
                [key: string]: string;
            };
            /** Format: date-time */
            expiresAt: string;
            /** Format: uuid */
            fileId?: string;
        };
        ApprovalAnswer: {
            /** @enum {string} */
            answer: "approve" | "question";
            /** @description Required with `question` */
            comment?: string;
        };
        SignResult: {
            /**
             * Format: uri
             * @description Where the e-signature provider continues, when the signature is not done in the page
             */
            signUrl?: string;
            status?: components["schemas"]["Status"];
        };
        MeetingRequest: {
            /** Format: date-time */
            slot: string;
            /** Format: uuid */
            entityId?: string;
            topic?: string;
        };
        PortalMeetingTransition: {
            /** @enum {string} */
            action: "accept" | "move" | "cancel";
            /**
             * Format: date-time
             * @description With `move`
             */
            slot?: string;
            reason?: string;
        };
        PortalMessageRequest: {
            /**
             * Format: uuid
             * @description Absent starts a new thread
             */
            threadId?: string;
            /** Format: uuid */
            entityId?: string;
            body: string;
        };
        CheckoutLink: {
            amount?: components["schemas"]["Money"];
            /**
             * Format: uri
             * @description Payment provider page: the invoice turns paid through the provider webhook
             */
            checkoutUrl: string;
        };
        ChangeRequest: {
            /**
             * @description What changed
             * @example address_changed
             */
            kind: string;
            /** Format: uuid */
            entityId?: string;
            text: string;
            fileIds?: string[];
        };
        ColleagueInvite: {
            /**
             * Format: email
             * @example colleague@example.com
             */
            email: string;
            entityIds: string[];
        };
        Account: {
            /** Format: uuid */
            contactId?: string;
            /** @example Sample Contact */
            displayName?: string;
            /** @enum {string} */
            language?: "bg" | "en";
            firmName?: string;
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
        /** @description `not_implemented`: no service offers this to portal contacts yet */
        NotImplemented: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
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
        /**
         * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
         *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
         */
        CsrfToken: string;
        /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
        AcceptLanguage: "bg" | "en";
        /** @description The record type (see the list in the API description) */
        Records: components["schemas"]["RecordType"];
        /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
        PortalClient: string;
        /** @description The record `version` the caller last read, quoted (`"7"`); passed on to the service */
        OptionalIfMatch: string;
        /** @description A client-made UUID, passed on to the service so a retry registers nothing new */
        OptionalIdempotencyKey: string;
        ItemId: string;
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
    firmToday: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The screen */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Screen"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmTriage: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The screen */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Screen"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmPlanner: {
        parameters: {
            query?: {
                /** @description ISO week (`2026-W50`); default the current week */
                week?: string;
            };
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The screen */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Screen"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmReport: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                /** @description Report name (insights-service owns the list) */
                name: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The screen */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Screen"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmSearch: {
        parameters: {
            query: {
                /** @description Free text */
                q: string;
            };
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Hits (at most 20) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SearchResult"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmClientOverview: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The screen */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Screen"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmEvents: {
        parameters: {
            query?: never;
            header?: {
                /** @description The `id` of the last event the client received; the events after it that the BFF still holds (5 minutes) are sent first */
                "Last-Event-ID"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /**
             * @description `text/event-stream`. Each event is `id: <id>` and `data: {"type":"job.changed","id":"<record id>"}`: the type
             *     and the record id only, never content; the client re-reads what it shows. An event reaches only members of the
             *     same firm who may see the record's client (asked of practice-service). A comment line `:hb` is sent as a
             *     heartbeat every 25 s (the gateway idle timeout is 60 s). The stream ends when the access token expires or the
             *     member is deactivated; the client reconnects with `Last-Event-ID`.
             */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/event-stream": string;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFirm: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The firm */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Firm"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    patchFirm: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["FirmPatch"];
            };
        };
        responses: {
            /** @description The firm after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Firm"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The member */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Me"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getJobChecklist: {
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
            /** @description The checklist */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Checklist"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    saveJobChecklist: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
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
                "application/json": components["schemas"]["ChecklistInput"];
            };
        };
        responses: {
            /** @description The checklist after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Checklist"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listComments: {
        parameters: {
            query: {
                /** @description Record reference `service:type:id`, for example `work:job:<id>` */
                record: string;
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of comments */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CommentPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createComment: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CommentInput"];
            };
        };
        responses: {
            /** @description The new comment */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Comment"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listRecords: {
        parameters: {
            query?: {
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description A field name, `-` in front for descending (`-due`) */
                sort?: components["parameters"]["Sort"];
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                /** @description A status key, or several separated by commas */
                status?: string;
                /** @description Member id, or `me` */
                assignee?: string;
                /** @description Client id */
                client?: string;
                /** @description Entity id */
                entity?: string;
                /** @description Powers of attorney and KEP certificates that run out within this many days, or already did (0 to 3650) */
                expiringWithin?: number;
                /** @description KEP certificates of this holder (a member's account id or a contact) */
                holder?: string;
                /** @description Files: the tax year of the folder */
                year?: number;
                /** @description Files: the folder kind (sales_invoices, bank_statements, ...) */
                kind?: string;
                /** @description Files: the bin instead of the folders */
                deleted?: "true" | "false";
                /** @description Time entries and timesheets: the ISO week */
                week?: string;
                /** @description Time entries and timesheets: the member */
                member?: string;
                /** @description Invoices: the period (YYYY-MM) */
                period?: string;
            };
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                /** @description The record type (see the list in the API description) */
                records: components["parameters"]["Records"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page (filters that do not apply to the type are ignored) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createRecord: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                /** @description The record type (see the list in the API description) */
                records: components["parameters"]["Records"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": Record<string, unknown>;
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    Location?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getRecord: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                /** @description The record type (see the list in the API description) */
                records: components["parameters"]["Records"];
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
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteRecord: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                /** @description The record type (see the list in the API description) */
                records: components["parameters"]["Records"];
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted or archived */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editRecord: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                /** @description The record type (see the list in the API description) */
                records: components["parameters"]["Records"];
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["MergePatch"];
            };
        };
        responses: {
            /** @description The record after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    transitionRecord: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                /** @description The record type (see the list in the API description) */
                records: components["parameters"]["Records"];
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
            /** @description The record after the transition */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    completeFirmFile: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The file */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTimesheet: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                memberId: string;
                /** @description ISO week such as `2026-W49` */
                week: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The timesheet */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    timesheetAction: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                memberId: string;
                week: string;
                action: "submit" | "approve" | "sendback";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The timesheet in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setAmlAnswers: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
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
            /** @description The file with its new rating */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setAmlCheck: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                key: "id" | "reg" | "ubo" | "funds" | "pep" | "rating";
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
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    addAmlOwner: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
                /** @description A client-made UUID, passed on to the service so a retry registers nothing new */
                "Idempotency-Key"?: components["parameters"]["OptionalIdempotencyKey"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AmlOwnerInput"];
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
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    recordInvoicePayment: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
                /** @description A client-made UUID, passed on to the service so a retry registers nothing new */
                "Idempotency-Key"?: components["parameters"]["OptionalIdempotencyKey"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PaymentInput"];
            };
        };
        responses: {
            /** @description The invoice with the payment */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    remindInvoice: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Reminder requested */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getNotificationPreferences: {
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
                    "application/json": components["schemas"]["NotificationPreferences"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateNotificationPreferences: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NotificationPreferencesUpdate"];
            };
        };
        responses: {
            /** @description The settings after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationPreferences"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listNotificationDevices: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The devices */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationDevices"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    registerNotificationDevice: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NotificationDeviceInput"];
            };
        };
        responses: {
            /** @description The device */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationDevice"];
                };
            };
            /** @description The device */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationDevice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    removeNotificationDevice: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed */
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
    listNotificationInbox: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The notices */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationInbox"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    markNotificationRead: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Marked read */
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
    firmAccessLog: {
        parameters: {
            query?: {
                cursor?: string;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page, newest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccessLogPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmPenalties: {
        parameters: {
            query?: {
                /** @description Tax year (default: the current year) */
                year?: number;
                /** @description ISO 3166-1 alpha-2 country of the rule pack (CY05; default BG until the registry default, CY17). A country without packs is 404 `jurisdiction_not_supported`. */
                country?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The rules of the year */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PenaltyView"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    sendProposal: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["SendProposalRequest"];
            };
        };
        responses: {
            /** @description The proposal, now sent */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    invitePortalAccess: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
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
            /** @description The portal access, with its invitation */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            /** @description `identity_unavailable`: the invitation could not be made, nothing was sent; or `audit_unavailable` */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    recordHistory: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path: {
                /** @description The record type (see the list in the API description) */
                records: components["parameters"]["Records"];
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page, newest first */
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
    bulkRecords: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description The record type (see the list in the API description) */
                records: components["parameters"]["Records"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BulkRequest"];
            };
        };
        responses: {
            /** @description One result per id; a failed id does not stop the others */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkResult"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalHome: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The home screen */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalHome"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalEntities: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Entities */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalEntity"][];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRequestItemUpload: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
            };
            header?: {
                /** @description A client-made UUID, passed on to the service so a retry registers nothing new */
                "Idempotency-Key"?: components["parameters"]["OptionalIdempotencyKey"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: components["parameters"]["ItemId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UploadRequest"];
            };
        };
        responses: {
            /** @description Where to PUT the bytes (object store, not the BFF) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UploadTarget"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRequestItemUploadComplete: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
            };
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: components["parameters"]["ItemId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CompleteUploadRequest"];
            };
        };
        responses: {
            /** @description The file after the check */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalAnswerApproval: {
        parameters: {
            query?: never;
            header?: {
                /** @description The record `version` the caller last read, quoted (`"7"`); passed on to the service */
                "If-Match"?: components["parameters"]["OptionalIfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalAnswer"];
            };
        };
        responses: {
            /** @description The approval after the answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalSignProposal: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signature started or done */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SignResult"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            501: components["responses"]["NotImplemented"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalSignPoa: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signature started or done */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SignResult"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            501: components["responses"]["NotImplemented"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListMeetings: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            501: components["responses"]["NotImplemented"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalBookMeeting: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MeetingRequest"];
            };
        };
        responses: {
            /** @description Booked (proposed to the firm) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            501: components["responses"]["NotImplemented"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalMeetingTransition: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PortalMeetingTransition"];
            };
        };
        responses: {
            /** @description The meeting after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            501: components["responses"]["NotImplemented"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListInvoices: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalGetInvoice: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The invoice */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalPayInvoice: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Where to pay */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutLink"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListMessages: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalSendMessage: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
            };
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PortalMessageRequest"];
            };
        };
        responses: {
            /** @description Sent */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListDocuments: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalReportChange: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChangeRequest"];
            };
        };
        responses: {
            /** @description The triage item created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["Problem"];
            501: components["responses"]["NotImplemented"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListColleagues: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            501: components["responses"]["NotImplemented"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalInviteColleague: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ColleagueInvite"];
            };
        };
        responses: {
            /** @description Invited */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordEnvelope"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            501: components["responses"]["NotImplemented"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalAccount: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The account */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Account"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
}
