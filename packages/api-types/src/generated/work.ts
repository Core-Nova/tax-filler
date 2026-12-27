/**
 * GENERATED from contracts/openapi/work.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/jobs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List jobs
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listJobs"];
        put?: never;
        /**
         * Create job
         * @description A retry with the same `Idempotency-Key` returns the first answer. Another record with the same natural key is 409 `duplicate`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        post: operations["createJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read job */
        get: operations["getJob"];
        put?: never;
        post?: never;
        /**
         * Delete job
         * @description A record that may not go is 409 `delete_not_allowed` with `reason` (`has_tasks`, `has_requests`, `has_approvals`, `has_time_entries`).
         */
        delete: operations["deleteJob"];
        options?: never;
        head?: never;
        /**
         * Edit job
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. `preparerId` changes only while the job is waiting or in_progress (else 400 `immutable`); `sendback` frees it. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editJob"];
        trace?: never;
    };
    "/v1/jobs/{id}/document-request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the document list of the job's template to the client
         * @description TX04, flag `firm.service_catalogue` (off: 404). One request on the portal with a line per `requestItems` entry of the job's template (`docType` and `kind` kept), wanted by `due`, else `requestDaysBefore` days before the job's due date. Once per job: 409 `already_requested` while a request of the template or of the return is not cancelled; 409 `no_request_list` for a job without such a template; 409 `record_locked` for a filed job.
         */
        post: operations["sendJobDocumentRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of job */
        get: operations["getJobHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/bulk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Act on several jobs
         * @description Partial success is reported per id. `action` is `assign` (`input.preparerId` and/or `input.reviewerId`, null unassigns; the preparer is fixed from review on, `validation_failed`) or a move's action key (`start`, `approve`, ...), each id decided and moved on its own.
         */
        post: operations["bulkJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tasks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List tasks
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listTasks"];
        put?: never;
        /**
         * Create task
         * @description A retry with the same `Idempotency-Key` returns the first answer. Another record with the same natural key is 409 `duplicate`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        post: operations["createTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tasks/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read task */
        get: operations["getTask"];
        put?: never;
        post?: never;
        /**
         * Delete task
         * @description A record that may not go is 409 `delete_not_allowed` with `reason`.
         */
        delete: operations["deleteTask"];
        options?: never;
        head?: never;
        /**
         * Edit task
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editTask"];
        trace?: never;
    };
    "/v1/tasks/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move task to another status
         * @description The target must be one of the record's `actions`; otherwise 409 `transition_not_allowed`.
         */
        post: operations["transitionTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tasks/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of task */
        get: operations["getTaskHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/tasks/bulk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Act on several tasks
         * @description Partial success is reported per id. `action` is `assign` (`input.assigneeId`) or a move's action key (`start`, `done`, `back`, `cancel`, `reopen`).
         */
        post: operations["bulkTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/deadlines": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List deadlines
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listDeadlines"];
        put?: never;
        /**
         * Create deadline
         * @description A retry with the same `Idempotency-Key` returns the first answer. One deadline per entity, `ruleKey`, `year` and `period` (409 `duplicate`). A `jobId` gives the job's client group (another `clientId` is 400 `not_job_client`); without client the deadline is firm-wide. `generated` is the server's. The firm comes from the token `ws`; a restricted client the caller may not see is 400 `not_found` on `clientId`.
         */
        post: operations["createDeadline"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/deadlines/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read deadline */
        get: operations["getDeadline"];
        put?: never;
        post?: never;
        /**
         * Delete deadline
         * @description A record that may not go is 409 `delete_not_allowed` with `reason`.
         */
        delete: operations["deleteDeadline"];
        options?: never;
        head?: never;
        /**
         * Edit deadline
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editDeadline"];
        trace?: never;
    };
    "/v1/deadlines/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move deadline to another status
         * @description The target must be one of the record's `actions`, otherwise 409 `transition_not_allowed`. Target status keys (action key in brackets): `met` (`met`, from upcoming), `missed` (`miss`, from upcoming), `upcoming` (`reopen`, from met or missed).
         */
        post: operations["transitionDeadline"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/deadlines/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of deadline */
        get: operations["getDeadlineHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/deadlines/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Make the deadline instances of a year from the rule packs
         * @description Reads the `deadlines` section of the year's tax-engine rule pack (`GET /v1/{year}/deadlines`, expected as `{deadlines: [{ruleKey, serviceKeys, period, due}]}`, AX11; the caller's token is forwarded) and creates, for each company or person the firm has jobs for, the deadlines whose `serviceKeys` name one of those jobs' services, with the rule pack's `due` and `period` (`generated: true`, history actor the caller). Dates, periods and fines are never computed here. Running it twice creates nothing twice. A deadline the rule pack ties to a fact this service does not have (`conditions`, TX02), an optional one and one that comes once are not created: they are in `conditional`, for a person to decide and create with `POST /v1/deadlines`. Behind the flag `firm.deadline_generation` (off: 404) until the rule pack section exists; a rule pack without the section makes nothing; tax-engine not answering is 503 `engine_unavailable`. `year` outside 2020-2100 is 400. An entry the firm said does not apply (`PUT /v1/deadlines/decisions`) stays in the list with `notApplicable: true`.
         */
        post: operations["generateDeadlines"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/deadlines/decisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Keep or take back that an open deadline does not apply (TX31)
         * @description For a deadline of `conditional` in the answer of `/v1/deadlines/generate`: `notApplicable: true` keeps for the year that the rule does not apply to the company or person, with who said so and when; `false` takes that back. No deadline is made, changed or deleted by it. Repeating it changes nothing. 404 for a company or person the firm has no job for, and while the flag `firm.deadline_generation` is off.
         */
        put: operations["decideDeadline"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List document requests
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listRequests"];
        put?: never;
        /**
         * Create document request
         * @description A retry with the same `Idempotency-Key` returns the first answer. Another record with the same natural key is 409 `duplicate`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        post: operations["createRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read document request */
        get: operations["getRequest"];
        put?: never;
        post?: never;
        /**
         * Delete document request
         * @description A record that may not go is 409 `delete_not_allowed` with `reason`.
         */
        delete: operations["deleteRequest"];
        options?: never;
        head?: never;
        /**
         * Edit document request
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editRequest"];
        trace?: never;
    };
    "/v1/requests/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move document request to another status
         * @description The target must be one of the record's `actions`, otherwise 409 `transition_not_allowed`. Target status keys (action key in brackets): `viewed` (`view`, the client opened it), `cancelled` (`cancel` from sent, viewed or partial), `sent` (`reopen` from cancelled; publishes `work.request.sent.v1`). `partial` and `complete` are set by items received, never moved to.
         */
        post: operations["transitionRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of document request */
        get: operations["getRequestHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/{id}/items/{itemId}/received": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark one requested item as received
         * @description With `If-Match`. Only while the request is open (sent, viewed, partial; otherwise 409 `transition_not_allowed`): the first item makes it `partial`, the last `complete` (publishes `work.request.completed.v1`) and the linked job may start; the job's `documents` are recounted. An unknown `itemId` is 404; an item already received with the same document changes nothing. The `document.received` event will do the same when a portal upload matches the item (not consumed yet).
         */
        post: operations["markRequestItemReceived"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/{id}/items/{itemId}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept the file of a line
         * @description AF58, flag `portal.return_documents` (off: 404). With `If-Match` on the request. A `sent` line becomes `accepted` (else 409 `transition_not_allowed`); writes `work.request.item_changed.v1` (reason `firm`).
         */
        post: operations["acceptRequestItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/{id}/items/{itemId}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the file of a line back with a reason
         * @description AF58, flag `portal.return_documents` (off: 404). With `If-Match` on the request. A `sent` or `accepted` line becomes `rejected` with `rejectReason` {code, note}, shown to the client and never in a notice; the line is open again for a new upload (the rejected file stays in Documents). Sends `notify.requested` key `work.request.item_rejected` to the client group's contacts with `upload` (ids only) and writes `work.request.item_changed.v1` (reason `firm`).
         */
        post: operations["rejectRequestItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/{id}/items/{itemId}/reopen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Need a line again
         * @description AF58, flag `portal.return_documents` (off: 404). With `If-Match` on the request. A `dont_have` or `not_available_yet` line is `needed` again (else 409 `transition_not_allowed`); the request's status follows (a complete request is partial again).
         */
        post: operations["reopenRequestItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/requests/{id}/remind": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the client a reminder
         * @description Issues the command `notify.requested` (event key `work.request.reminder`, recipients the client group's portal contacts with the `upload` right, refs `requestId` and `clientId`); counted in `data.reminders` (a new version and a history line). Only while the request is open, otherwise 409 `transition_not_allowed`.
         */
        post: operations["remindRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The document requests a portal contact answers (AF09)
         * @description Flag `firm.document_requests` or (AF58) `portal.return_documents` (both off: 404). Called by the BFF for a portal contact (`ws_roles: [contact]`): the requests that went out (not cancelled) of the client groups the contact holds the `upload` right on, narrowed to the entities their access names (a request without entities is for the whole group), newest first, at most 100, each with its lines and `progress` {received, required}. A line carries the firm-file `kind` and `period` the upload is stored as. Files are uploaded line by line through document-service (`requestId` and `requestItemId`); `document.received` marks the line. A firm member or a contact without the right gets an empty list. AF58, with `portal.return_documents` on: each line carries its `state` and the return's fields, a withdrawn line without a file is left out, the request its `version` (the `If-Match` of the line routes), `kind` and `caseId`; with it off a return's request is not listed.
         */
        get: operations["listPortalRequests"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/requests/{id}/items/{itemId}/dont-have": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The client does not have a document
         * @description AF58, flag `portal.return_documents` (off: 404). Called by the BFF for a portal contact with the `upload` right on the request's client group who also holds one of its entities (another client's contact: 404). With `If-Match` on the request (its `version` in the portal list). A `needed` line becomes `dont_have` with her optional note for the firm (`stateNote`, at most 500 characters; never in an event or a notice). Writes `work.request.item_changed.v1` (reason `client`).
         */
        post: operations["portalRequestItemDontHave"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/requests/{id}/items/{itemId}/later": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The document comes later
         * @description AF58, flag `portal.return_documents` (off: 404). Called by the BFF for a portal contact with the `upload` right on the request's client group who also holds one of its entities (another client's contact: 404). With `If-Match` on the request (its `version` in the portal list). A `needed` line becomes `not_available_yet` until `until` (after today, at most 12 months ahead: 400 `until_too_far`; stored as `availableFrom`). No reminder about the line before that day; on it the sweep makes it `needed` again and sends `work.request.item_available`.
         */
        post: operations["portalRequestItemLater"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/requests/{id}/items/{itemId}/reopen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The client takes back her answer
         * @description AF58, flag `portal.return_documents` (off: 404). Called by the BFF for a portal contact with the `upload` right on the request's client group who also holds one of its entities (another client's contact: 404). With `If-Match` on the request (its `version` in the portal list). A `dont_have` or `not_available_yet` line is `needed` again (else 409 `transition_not_allowed`).
         */
        post: operations["portalRequestItemReopen"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/returns": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The client group's personal returns (AF59, AF60)
         * @description Flag `portal.journey` (off: 404). Called by the BFF for a portal contact with any access to `client` (`portal.read`; another client group, or a member, gets 404; `client` missing is 400). One item per job that carries a return's case (`caseId`), newest year first: the client-visible `status` (`preparing`, `awaiting_approval`, `approved`, `filed`), the job's `due`, the NRA receipt number and time once filed, the approval waiting for her and the job's `holds` (`aml`: the firm waits for its AML check before starting).
         */
        get: operations["listPortalReturns"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/meetings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List meetings
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listMeetings"];
        put?: never;
        /**
         * Create meeting
         * @description A retry with the same `Idempotency-Key` returns the first answer. `end` after `start` (400 `before_start`). A `slotId` books that free slot (400 `not_free` or `not_found` on `slotId`); without `hostId` the slot's member hosts. The firm comes from the token `ws`; a restricted client the caller may not see is 400 `not_found` on `clientId`.
         */
        post: operations["createMeeting"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/meetings/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read meeting */
        get: operations["getMeeting"];
        put?: never;
        post?: never;
        /**
         * Delete meeting
         * @description A record that may not go is 409 `delete_not_allowed` with `reason`.
         */
        delete: operations["deleteMeeting"];
        options?: never;
        head?: never;
        /**
         * Edit meeting
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editMeeting"];
        trace?: never;
    };
    "/v1/meetings/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move meeting to another status
         * @description The target must be one of the record's `actions`, otherwise 409 `transition_not_allowed`. Target status keys (action key in brackets): `accepted` (`accept`), `done` (`done`, optional `input.notes`, saved as `data.notes`), `cancelled` (`cancel` from scheduled or accepted; frees its slot), `scheduled` (`reschedule` from cancelled).
         */
        post: operations["transitionMeeting"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/meetings/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of meeting */
        get: operations["getMeetingHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/slots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List booking slots
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listSlots"];
        put?: never;
        /**
         * Create booking slot
         * @description A retry with the same `Idempotency-Key` returns the first answer. One slot per member and start (409 `duplicate`); `end` after `start` (400 `before_start`). Firm-wide (no client); a meeting books it (`booked`, `meetingId`) and frees it when cancelled or deleted. A booked slot is not deleted (409 `delete_not_allowed`, `booked`).
         */
        post: operations["createSlot"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/slots/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read booking slot */
        get: operations["getSlot"];
        put?: never;
        post?: never;
        /**
         * Delete booking slot
         * @description A record that may not go is 409 `delete_not_allowed` with `reason`.
         */
        delete: operations["deleteSlot"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/nra-letters": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List NRA letters
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listNraLetters"];
        put?: never;
        /**
         * Create NRA letter
         * @description A retry with the same `Idempotency-Key` returns the first answer. Another record with the same natural key is 409 `duplicate`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        post: operations["createNraLetter"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/nra-letters/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read NRA letter */
        get: operations["getNraLetter"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Edit NRA letter
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. `ownerId` changes only while the letter is received or drafting (else 400 `immutable`); `sendback` frees it. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editNraLetter"];
        trace?: never;
    };
    "/v1/nra-letters/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move NRA letter to another status
         * @description The target must be one of the record's `actions`, otherwise 409 `transition_not_allowed`. Target status keys (action key in brackets): `drafting` (`start` from received, or `sendback` from approval with an optional `input.comment`, `job.review`), `received` (`back`), `approval` (`toapproval`; the sender becomes the owner of a letter without one), `filed` (`approve`, `job.review`; the approver is not the letter's `ownerId`, 403 `reviewer_must_differ`, unless they are the firm's only active member, then the history note is `no_second_reviewer`; stored as `partnerApprovedBy`), `closed` (`close`, the NRA confirmed).
         */
        post: operations["transitionNraLetter"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/nra-letters/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of NRA letter */
        get: operations["getNraLetterHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/registrations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List registrations and certificates
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listRegistrations"];
        put?: never;
        /**
         * Create registration
         * @description Only `kind` and `clientId` are needed, and `entityId` unless the kind makes a new company or trader. The kind gives the title and the documents when none are sent, the form, the authority, the fee by `channel` and, from `eventDate`, the day it is due. That day is also a deadline of the entity until the application is filed. A retry with the same `Idempotency-Key` returns the first answer. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        post: operations["createRegistration"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/registrations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read registration */
        get: operations["getRegistration"];
        put?: never;
        post?: never;
        /**
         * Delete registration
         * @description One that has reached the authority stays: 409 `delete_not_allowed`, `reason` `filed`. Its open deadlines go with it.
         */
        delete: operations["deleteRegistration"];
        options?: never;
        head?: never;
        /**
         * Edit registration
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. `kind`, `clientId` and a set `entityId` never change (400 `immutable`); another `eventDate` moves the deadline. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editRegistration"];
        trace?: never;
    };
    "/v1/registrations/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move registration to another status
         * @description The target must be one of the record's `actions`, otherwise 409 `transition_not_allowed`. Target status keys (action key in brackets, optional input unless said): `waiting_client` (`ask-client`), `preparing` (`back`; `prepare-again` from refused or withdrawn clears dates and numbers), `signed` (`sign`, `signedOn`), `filed` (`file` from signed, `job.file`: `incomingNumber` required, `filedOn`; `answer` from instructions, `job.file`), `instructions` (`instruct`: `instructionsDue` required, `comment`), `entered` (`enter`, also a certificate issued: `enteredOn`, `entryNumber`), `refused` (`refuse`: `refusedOn`, `comment`), `withdrawn` (`withdraw`, `comment`). Dates are ISO dates, today when left out, and not in the future (400 `in_future`).
         */
        post: operations["transitionRegistration"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/registrations/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of registration */
        get: operations["getRegistrationHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/registrations/{id}/follow-ups": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Make the jobs of the work after the entry
         * @description One job per chosen follow-up of the kind (all when `keys` is left out), due by its own term from the day of the entry when a law sets one. One that has its job is left alone. Before the entry 409 `not_entered`; an unknown key is 400 `not_found` on `keys[i]`; without an entity 400 `required` on `entityId`.
         */
        post: operations["makeRegistrationFollowUps"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/registration-types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The kinds of registrations and certificates
         * @description The country's data (libs/service-catalogue), the same for every firm; form, documents, term, state fee and the work after the entry of each kind. What no source gave is left out; `verify` marks what must still be checked.
         */
        get: operations["listRegistrationTypes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/approvals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List client approvals
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listApprovals"];
        put?: never;
        /**
         * Create client approval
         * @description A retry with the same `Idempotency-Key` returns the first answer. The job must be in review or client_approval (else 400 `not_in_review` on `jobId`) with no other approval waiting (409 `duplicate`); `clientId` is the job's (`not_job_client`), `entityId` defaults to the job's. A job in review moves to client_approval (as the job's `request-approval` does, which also opens an approval), so the caller must be its reviewer: `job.review`, and not the preparer (403 `reviewer_must_differ`, except the firm's only active member). Publishes `work.approval.requested.v1`. The firm comes from the token `ws`; a restricted client the caller may not see is 400 `not_found` on `clientId`.
         */
        post: operations["createApproval"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/approvals/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read client approval */
        get: operations["getApproval"];
        put?: never;
        post?: never;
        /**
         * Delete client approval
         * @description A record that may not go is 409 `delete_not_allowed` with `reason`.
         */
        delete: operations["deleteApproval"];
        options?: never;
        head?: never;
        /**
         * Edit client approval
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editApproval"];
        trace?: never;
    };
    "/v1/approvals/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move client approval to another status
         * @description The target must be one of the record's `actions`, otherwise 409 `transition_not_allowed`. `sent` (`resend`, from query: the question was answered, ask again; publishes `work.approval.requested.v1`). `approved` and `query` are the client's answers (`/answer`).
         */
        post: operations["transitionApproval"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/approvals/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of client approval */
        get: operations["getApprovalHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/approvals/{id}/answer": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record the client's answer (approve or ask a question)
         * @description Called by the BFF for a portal contact (`ws_roles: [contact]`) who holds the approval's entity. Approving moves the linked job to `ready_to_file`; a question sets the approval to `query` and the job stays in `client_approval`.
         */
        post: operations["answerApproval"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/time-entries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List time entrys
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listTimeEntrys"];
        put?: never;
        /**
         * Create time entry
         * @description A retry with the same `Idempotency-Key` returns the first answer. A member logs their own time; another member's (`memberId`) needs `time.approve` too (403 with the deny reason). The client group is the job's, else the task's, else `clientId` (another one is 400 `not_job_client`), or none (firm time). `week` is set from `date`; a week that is submitted or approved takes no entries (409 `record_locked`, `timesheet_submitted`). The week's timesheet is made with its first entry and the job's `spentHours` follow every change. `billable` defaults to true. The firm comes from the token `ws`; a restricted client the caller may not see is 400 `not_found` on `clientId`.
         */
        post: operations["createTimeEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/time-entries/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read time entry */
        get: operations["getTimeEntry"];
        put?: never;
        post?: never;
        /**
         * Delete time entry
         * @description A record that may not go is 409 `delete_not_allowed` with `reason`.
         */
        delete: operations["deleteTimeEntry"];
        options?: never;
        head?: never;
        /**
         * Edit time entry
         * @description Merge patch of `data`; a history line is written. `memberId` never changes (400 `immutable`). An entry of a submitted or approved week, or moved into one, is 409 `record_locked` with `lockReason` `timesheet_submitted`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editTimeEntry"];
        trace?: never;
    };
    "/v1/timesheets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List weekly timesheets
         * @description For approvers: filter by `status` (open, submitted, approved), `week` or member. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listTimesheets"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timesheets/{memberId}/{week}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read one member's week
         * @description Created empty on first read. Members read their own week; another member's week also needs `time.approve` (otherwise 404). `totalMinutes`, `billableMinutes` and `entryIds` are counted from the week's entries on every read. `lock` is `timesheet_submitted` while the week is submitted or approved; `actions` are `submit` (the member, open), `approve` and `sendback` (approvers, submitted). A week that is not an ISO week of its year is 400.
         */
        get: operations["getTimesheet"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timesheets/{memberId}/{week}/submit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Submit the week
         * @description With `If-Match`. Locks the entries of the week (`timesheet_submitted`), stores `submittedAt` and publishes `work.timesheet.submitted.v1`. Only the member's own week: an approver submitting another member's week is 403 `permission_missing`, anyone else 404. Not open: 409 `transition_not_allowed`.
         */
        post: operations["submitTimesheet"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timesheets/{memberId}/{week}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve the week
         * @description With `If-Match`, a submitted week only. Stores `approvedBy`, moves the entries to approved and publishes `work.timesheet.approved.v1` (billing reads time-based fees from it). An approver may not approve their own week: 403 `reviewer_must_differ`.
         */
        post: operations["approveTimesheet"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timesheets/{memberId}/{week}/sendback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the week back
         * @description With `If-Match`, a submitted week only. Back to open, unlocks the entries; the comment is written to the history (never to an event).
         */
        post: operations["sendTimesheetBack"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timesheets/{memberId}/{week}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a week */
        get: operations["getTimesheetHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/checklists/{jobId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The checklist of a job
         * @description Steps come from the template of the service when the job is made.
         */
        get: operations["getChecklist"];
        /**
         * Tick, add or reorder checklist steps
         * @description Replaces the steps. A filed job's checklist is locked (409 `record_locked`, `job_filed`).
         */
        put: operations["saveChecklist"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/capacity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Planned hours against capacity
         * @description Per member and ISO week touching `from`..`to` (at most 26 weeks, else 400 `too_long`; `to` before `from` is 400 `before_start`): `capacityHours` are the working hours of Monday to Friday (8 a day by default, `taxfiller.work.capacity.hours-per-day`; public holidays are not known here) less `absenceHours`, the days of identity's absences (`identity.member.absence_set.v1`); `plannedHours` is the budget not yet spent (`budgetHours` - `spentHours`) of the member's open jobs as preparer due that week. Recurring admin is not counted yet. Members are the firm's active members and the preparers of jobs due in the range, or `member`. Read only, computed on each call. The firm comes from the token `ws`.
         */
        get: operations["getCapacity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/capacity/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's weekly working hours (AF36)
         * @description Behind the flag `firm.reports` (404 while it is off for the firm). The hours of a week the firm set for members without their own (`defaultWeeklyHours`; `firmDefaultSet` false when it has set none, then the configured 40) and the members' own hours. `GET /v1/capacity` takes a day as a fifth of a member's week, less their absences. Ids and hours only.
         */
        get: operations["getCapacitySettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/capacity/settings/default": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Sets the firm's default weekly hours (AF36)
         * @description Behind the flag `firm.reports`. `weeklyHours` is required: 0 to 80, at most two decimals (400 `validation_failed`). Announces `work.capacity.changed.v1`.
         */
        put: operations["setDefaultCapacity"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/capacity/settings/members/{memberId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Sets one member's own weekly hours, or takes them away (AF36)
         * @description Behind the flag `firm.reports`. `weeklyHours` 0 to 80 with at most two decimals, or null to take the member's own hours away (the firm's default applies again). Only an active member of the firm can be given hours (404 otherwise). Announces `work.capacity.changed.v1`.
         */
        put: operations["setMemberCapacity"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/planner/week": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The planner's week (AF36)
         * @description Behind the flag `firm.reports` (404 while it is off for the firm). Per member of the firm (as in `GET /v1/capacity`) the capacity, absence and planned hours of the ISO `week` (required, 400 `validation_failed`) and the open jobs (by preparer) and tasks (by assignee) due that week; work nobody has is in `unassigned`. Work of restricted clients the caller may not see is left out of the items. Read only.
         */
        get: operations["getPlannerWeek"];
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
    "/v1/planner/moves": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Hands a job or task to another member (AF36)
         * @description Behind the flag `firm.reports`. Sets the job's `preparerId` or the task's `assigneeId` through the ordinary edit of the record, so its rules apply (the reviewer is never the preparer, 403 `reviewer_must_differ`; a preparer is fixed from review on, 400 `immutable`; a locked record is 409 `record_locked`; a client the caller may not write is 403) and the same history line and events follow (`work.job.assigned.v1`, `work.job.planned.v1`). Only an active member of the firm can be given work (400 `validation_failed` on `memberId`, `not_member`).
         */
        post: operations["movePlannerWork"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timer": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The member's own timer (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). `timer` is null when none runs. `elapsedSeconds` is counted by the server at `serverTime`, so a device with a wrong clock shows the right time and a timer survives a restart of the app. Only ever the caller's own timer.
         */
        get: operations["getTimer"];
        put?: never;
        post?: never;
        /**
         * Discards the timer without logging time (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). 400 `validation_failed` (`no_timer`) when none runs.
         */
        delete: operations["discardTimer"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timer/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Starts the member's timer on a job or task (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). One timer per member: starting the same job or task again resumes a paused timer; starting another stops the running one first and logs it as a time entry (`stoppedEntryId`, `stoppedMinutes`). `billable` defaults to the service's setting. A job or task the caller may not reach is 400 `validation_failed` on `jobId` or `taskId`; if the stopped timer cannot be logged (a submitted week) the start is refused with that 409 `record_locked`.
         */
        post: operations["startTimer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timer/pause": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Pauses the timer (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). 400 `validation_failed` (`no_timer`) when none runs; pausing a paused timer changes nothing.
         */
        post: operations["pauseTimer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timer/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Resumes a paused timer (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). 400 `validation_failed` (`no_timer`) when none runs.
         */
        post: operations["resumeTimer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/timer/stop": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Stops the timer into a time entry (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). Logs an entry of the member for today (`source: timer`) with the minutes rounded by the firm's rule, at least one step, at most a day. A timer that ran no second logs nothing (`entry` null, `minutes` 0). A submitted or approved week refuses with 409 `record_locked` and keeps the timer. The entry is made by the same rules as a manual one, so its history names the member.
         */
        post: operations["stopTimer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/time-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's rounding rule and rates (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). Everyone who reads jobs reads the rounding and the billable rates (per member and per service, decimal strings with two places, in the currency of the rule pack for this year). The cost rate per member is only in the answer for a caller with `firm.manage` (`canManage`); for anyone else it is never sent.
         */
        get: operations["getTimeSettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/time-settings/rounding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Sets the rounding of a timer's time (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). `minutes` is one of 1, 5, 6, 10, 15, 30, 60 (1: none); `mode` `up` or `nearest` (400 `validation_failed` otherwise).
         */
        put: operations["setTimeRounding"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/time-settings/members/{memberId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Sets a member's billable and cost rate, or takes them away (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). Each rate 0 to 10 000 with at most two places, or null; both null takes the row away. Only an active member of the firm can be given rates (404 otherwise). A rate set later does not reprice time already logged.
         */
        put: operations["setMemberRates"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/time-settings/services/{serviceKey}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Sets a service's billable rate and billable default (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). `billableRate` 0 to 10 000 with at most two places or null; `billable` false makes time on jobs of the service not billable unless an entry says so. Both null takes the row away. A member's own rate wins over the service's.
         */
        put: operations["setServiceRates"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/time-values": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What logged time is worth per client group and currency (AF24)
         * @description Behind the flag `firm.time_tracking` (404 while it is off for the firm). Read by insights-service with the caller's token for the profitability report. Each entry is valued at the rates of the day it was logged; `wipValue` is the billable value of time not on an invoiced job. Client groups the caller may not see are left out; `cost` and `costedMinutes` are only in the answer for `firm.manage`. At most 366 days (400 `validation_failed` on `to`).
         */
        get: operations["getTimeValues"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/hand-back": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the cover took of my tasks while I was away
         * @description Behind the flag `firm.absence_cover` (off for the firm: `summary` is null). For the caller's own latest absence that ended within 14 days: the tasks the cover took for them (`coveredFor` the caller; the sweep moves open tasks due while they are away, and what the system assigns goes to the cover too), as ids and counts only. `summary` is null when there was no such absence. Reassigning a task back is an ordinary edit.
         */
        get: operations["getHandBack"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/automations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List automation rules
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        get: operations["listAutomations"];
        put?: never;
        /**
         * Create automation rule
         * @description A retry with the same `Idempotency-Key` returns the first answer. The rule is checked (see `AutomationData`): an unknown `trigger.event` or `action.command` is 400 `unknown` on that field, missing or wrong command parameters 400 on `action.params.<name>`, an `in` condition without a list 400 `invalid`. A new rule is `on`. The firm comes from the token `ws`.
         */
        post: operations["createAutomation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/automations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read automation rule */
        get: operations["getAutomation"];
        put?: never;
        post?: never;
        /**
         * Delete automation rule
         * @description A record that may not go is 409 `delete_not_allowed` with `reason`.
         */
        delete: operations["deleteAutomation"];
        options?: never;
        head?: never;
        /**
         * Edit automation rule
         * @description Merge patch of `data`; a history line is written. A locked record is 409 `record_locked` with `lockReason`. The firm comes from the token `ws`; a record of another firm or of a restricted client answers 404.
         */
        patch: operations["editAutomation"];
        trace?: never;
    };
    "/v1/automations/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move automation rule to another status
         * @description The target must be one of the record's `actions`, otherwise 409 `transition_not_allowed`. Target status keys (action key in brackets): `off` (`pause`; waiting runs are cancelled when they come due), `on` (`resume`).
         */
        post: operations["transitionAutomation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/automations/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of automation rule */
        get: operations["getAutomationHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/job-templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List job templates of recurring work
         * @description Pages of `limit` records (default 50) with `counts` per status on the first page (AF08, flag `firm.recurring_work`; off, every `/v1/job-templates` route is 404). The firm comes from the token `ws`.
         */
        get: operations["listJobTemplates"];
        put?: never;
        /**
         * Create job template
         * @description A retry with the same `Idempotency-Key` returns the first answer. Exactly one of `dueRule` and `dueDaysAfterPeriod` (neither: 400 `required` on `dueRule`, both: 400 `conflict` on `dueRule`); checklist steps of 1 to 200 characters, none twice (400 `invalid` / `duplicate` on `checklist[i]`); `leadDays` defaults to 45. A new template is `active`.
         */
        post: operations["createJobTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/job-templates/seed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Make job templates from the ready-made services
         * @description TX04, flags `firm.recurring_work` and `firm.service_catalogue` (off: 404). One template per chosen key of practice-service's `GET /v1/service-catalogue`, with checklist, tasks, the documents to ask for, who prepares and reviews, and the deadline rule. A service the firm has a template for (active or paused) is left alone and reported in `skipped`; an unknown key is 400 `not_found` on `keys[i]` and nothing is made. A rule that no rule pack of this or the next year holds becomes `pendingDueRule`, the template counts `dueDaysAfterPeriod` meanwhile, and `ruleFallbacks` names it. tax-engine not answering is 503 `engine_unavailable`.
         */
        post: operations["seedJobTemplates"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/job-templates/{id}/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start the work of a once or event template for a client
         * @description TX04, flags `firm.recurring_work` and `firm.service_catalogue` (off: 404). `date` is the day the work begins (`once`) or the event happened (`event`). The due date is the first date of the template's rule whose period holds that day and that is not before it (`dueSource` `rule`), else `dueDaysAfterPeriod` days after it (`days`), else none (`none`: the rule has no date for the day). The job gets the checklist, the tasks and the period of the rule's date (or the month of `date`); with `sendRequest` its document list is sent to the client in the same step. The caller needs `job.write` on the client. A periodic template is 409 `not_on_demand`, a paused one 409 `template_paused`; an engagement's second job of a period 409 `duplicate`.
         */
        post: operations["startJobFromTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/job-templates/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Make the jobs of recurring work due within each template's lead days
         * @description For every active job template: one `waiting` job per engagement of its `serviceKey` (the engagements the firm's jobs name, made from signed proposals) and per period due from `asOf` (default today, Europe/Sofia) to `leadDays` after it. The due date is the compliance calendar's: the date of `dueRule` in the `deadlines` section of the tax-engine rule pack of each year read (`GET /v1/{country}/{year}/deadlines`, the caller's token forwarded; every date `[verify]` there; a date on a weekend or holiday is not moved), else `dueDaysAfterPeriod` days after the period ends. Each job is titled `<name> <period>`, carries `engagementId`, `period` and `due`, gets the checklist steps and one task per template task (`source` template, `templateKey` `recurring:<id>@<version>`, due `dueOffsetDays` from the job's). Idempotent: an engagement and period with a job, or made by generation before (even if deleted since), counts as `existing`. History names the caller. With `firm.recurring_schedule` a sweep does the same every six hours, and engagements known only from practice-service's events count too, within their start and end. `once` and `event` templates make nothing here. `missingRules` lists rule keys no rule pack read holds. tax-engine not answering is 503 `engine_unavailable`; `asOf` outside the years 2020-2100 is 400.
         */
        post: operations["generateRecurringJobs"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/job-templates/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read job template */
        get: operations["getJobTemplate"];
        put?: never;
        post?: never;
        /**
         * Delete job template
         * @description The jobs it made stay.
         */
        delete: operations["deleteJobTemplate"];
        options?: never;
        head?: never;
        /**
         * Edit job template
         * @description Merge patch of `data` (same checks as create); a history line is written. Jobs made before keep what they got; the next generation uses the new version.
         */
        patch: operations["editJobTemplate"];
        trace?: never;
    };
    "/v1/job-templates/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Pause or resume a job template
         * @description The target must be one of the record's `actions`, otherwise 409 `transition_not_allowed`. Target status keys (action key in brackets): `paused` (`pause`; generation skips it), `active` (`resume`).
         */
        post: operations["transitionJobTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/job-templates/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of job template */
        get: operations["getJobTemplateHistory"];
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
         * @description Build identity: `version`, `commit` and `builtAt` come from `TAXFILLER_VERSION`, `TAXFILLER_COMMIT` and `TAXFILLER_BUILT_AT`; unset values are `dev` and `unknown`. No token.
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
    "/v1/jobs/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a job to another status
         * @description The target `to` must be one of the job's `actions`, otherwise 409 `transition_not_allowed`. Target status keys (action key in brackets): `in_progress` (`start` from waiting, or `sendback` from review or client_approval with an optional `input.comment`, kept as the history note), `waiting` (`wait`, back from in_progress), `review` (`toreview` with an optional `input.reviewerId`, the sender becoming the preparer of a job without one, or `reopen` a ready_to_file job), `client_approval` (`request-approval`, the reviewer's decision: `job.review` and never the preparer, 403 `reviewer_must_differ`; opens a client approval, `/v1/approvals`, unless one is waiting), `ready_to_file` (`approve` from review or client_approval), `filed` (`file`; `input` is {nraNumber, filedAt}, filedAt an ISO date-time with offset; locks the job, `job_filed`; AF33, flag `firm.filer_check`: for a job of an entity the caller must be a member the authorities register lets file for it at the NRA today, asked of practice-service, else 403 `filer_not_authorised`, and 503 `filers_unavailable` when practice-service cannot answer), `invoiced` (set by the system when billing-service issues an invoice that bills the filed job, `billing.firm_invoice.issued.v1`; never by a member). A filed or invoiced job is 409 `record_locked`. The firm's only active member may approve a job they prepared and ask the client about it; the history note is then `no_second_reviewer`. Each move publishes `work.job.status_changed.v1`.
         */
        post: operations["transitionJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List the firm's templates
         * @description Behind `firm.templates` (off: 404). Every member reads. Sorted by name; `q` matches part of the name; `kind` is task_list, checklist, message or request_list; `status` active or archived.
         */
        get: operations["listTemplates"];
        put?: never;
        /**
         * Create a template
         * @description Creates version 1. Every text may hold the fields of `GET /v1/templates/fields` as `{field}`; any other field is refused (400 `validation_failed`, `unknown_field` on the field that holds it). A name is unique among the active templates of a kind (400 `duplicate` on `name`).
         */
        post: operations["createTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/fields": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The fields a template may use
         * @description The fixed list of placeholders: `client.name`, `entity.name`, `firm.name` and `sender.name` come from the caller's context (names live in practice-service and identity-service); `job.title`, `job.period`, `job.service`, `deadline` and `today` come from the job and the clock.
         */
        get: operations["listTemplateFields"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/seed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add the standard Bulgarian practice templates
         * @description Adds the standard templates the firm does not have yet (by kind and name): two task lists, a checklist, a request list and two messages. Generic prompts without client data; the firm edits them. Answers the ones made (possibly none).
         */
        post: operations["seedTemplates"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Fill a draft that is not saved
         * @description Renders a draft with the given context values (only the context fields are read) and the date; nothing is stored. `unknown` lists fields the draft names that no template may use, `missing` fields without a value (left as written). `bodyHtml` is the body escaped for an HTML e-mail.
         */
        post: operations["previewTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/uses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The template versions a job or request was made from
         * @description Each time a template is applied, the version used is kept with the job (or the request it made), so a later edit of the template changes nothing there.
         */
        get: operations["listTemplateUses"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read a template with its versions
         * @description The current version's content and every version (newest first).
         */
        get: operations["getTemplate"];
        /**
         * Edit a template (adds a version)
         * @description The name and content become the next version; the old one stays. `If-Match` is the current version; the same content under the same name changes nothing. An archived template is not edited (409 `archived`).
         */
        put: operations["editTemplate"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/{id}/versions/{version}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read one version of a template
         * @description One version with its name and content.
         */
        get: operations["getTemplateVersion"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/{id}/archive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Archive a template
         * @description Kept with all versions (jobs keep what they used) but no longer applied or offered by default.
         */
        post: operations["archiveTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Restore an archived template
         * @description 409 `duplicate` when an active template of the kind has the name now.
         */
        post: operations["restoreTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/{id}/render": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Fill a saved template without a job
         * @description The version asked for (default the current one) with the context values. Used to preview a message before it is made in conversation-service.
         */
        post: operations["renderTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/{jobId}/templates/{templateId}/render": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Fill a template with a job's fields
         * @description As render, with `job.title`, `job.period`, `job.service`, `deadline` taken from the job. A message is previewed here, then created as a draft e-mail in conversation-service with the filled text.
         */
        post: operations["renderTemplateForJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/jobs/{jobId}/templates/{templateId}/apply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Use a template on a job
         * @description Task list: one task per item (`source` template, `templateKey` `<id>@<version>`), due dates counted from the job's due date, else today. Checklist: the steps are added to the job's checklist (existing texts skipped). Request list: a document request of the job's client with the items. A message is not applied (400 `not_applicable`). An archived template is 409 `archived`, a filed job 409 `record_locked`. The version used is kept (`GET /v1/templates/uses`).
         */
        post: operations["applyTemplateToJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/calendar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The calendar of a range of days, layers merged (AF16)
         * @description Behind the flag `firm.calendar` (404 while it is off for the firm). `from` and `to` are days (ISO, inclusive, in Europe/Sofia),
         *     at most 62 days apart (400 `validation_failed`: `to` `before_from` or `too_long`, a missing or malformed day `required`
         *     or `invalid`). `scope=firm` (default) is the firm's calendar, `scope=me` what concerns the caller: meetings they organise or
         *     are invited to, deadlines of jobs they prepare or review, their own absences. `layers` is a comma list of `meetings`,
         *     `deadlines`, `absences` (default all; another word is 400). Meetings are placed on their day in their own time zone.
         *     A restricted client's meetings and deadlines are left out for a member who is not assigned to it. Items are sorted by
         *     day, then start time.
         */
        get: operations["getCalendar"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/calendar/meetings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Book a meeting (AF16)
         * @description Behind `firm.calendar`. The caller is the organiser. `title` 1 to 200 characters (sealed: never in an event or a log), `start`
         *     and `end` instants (`end` after `start`, at most 14 days apart), `timeZone` an IANA zone (default Europe/Sofia), `location`
         *     up to 200, `videoUrl` an `https` URL without credentials, `reminders` minutes before the start (at most five, 0 to 10080).
         *     `attendees` are the firm's active members (`kind: member`) and portal contacts of `clientId` (`kind: contact`, which needs
         *     `clientId`); the organiser is not listed. Each attendee is mailed an `.ics` invitation (`METHOD:REQUEST`, UID the meeting id,
         *     `SEQUENCE` 0) by notification-service with one-click accept and decline links. 400 `validation_failed` names the field and a
         *     code (`invalid`, `before_start`, `too_long`, `too_many`, `out_of_range`, `not_member`, `not_contact`, `client_required`,
         *     `invalid_kind`).
         */
        post: operations["createCalendarMeeting"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/calendar/meetings/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One meeting (AF16)
         * @description Behind `firm.calendar`. 404 for another firm's meeting or one of a restricted client the caller is not assigned to.
         *     `myResponse` is the caller's answer (`accepted` for the organiser; absent when they are neither).
         */
        get: operations["getCalendarMeeting"];
        /**
         * Change a meeting (AF16)
         * @description Behind `firm.calendar`. Replaces the whole meeting (same body as booking it); only the organiser or a partner (`firm.manage`,
         *     else 403 `not_organiser`). A cancelled meeting is 409 `cancelled`. A change of title, time, zone, place or link raises
         *     `sequence` and mails everyone a new `.ics`; a change of time asks everyone to answer again; people added are invited and
         *     people taken off get `METHOD:CANCEL`. Reminders and attendees alone leave `sequence` as it was.
         */
        put: operations["replaceCalendarMeeting"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/calendar/meetings/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cancel a meeting (AF16)
         * @description Behind `firm.calendar`. Organiser or partner. The meeting stays with `status: cancelled` and a raised `sequence`; every attendee
         *     is mailed `METHOD:CANCEL`. Cancelling again changes and sends nothing.
         */
        post: operations["cancelCalendarMeeting"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/calendar/meetings/{id}/response": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The caller's own answer to an invitation (AF16)
         * @description Behind `firm.calendar`. `accepted`, `declined` or `tentative` (else 400); the caller must be invited (404 otherwise); a
         *     cancelled meeting is 409 `cancelled`.
         */
        post: operations["answerCalendarMeeting"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/calendar/rsvp": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record the answer of a one-click link (AF16)
         * @description Public: no token, the signed link is the proof (HMAC-SHA256 with a rotatable key, bound to one meeting, one invited account
         *     and one answer, expiring a day after the meeting ends, single use). The firm's flag `firm.calendar` is checked for the firm in
         *     the token (404 while off). 400 `link_invalid` (malformed, unknown key or wrong signature), 410 `link_expired`, 410
         *     `link_superseded` (the meeting changed since, the newer invitation has newer links, or the person was taken off), 409
         *     `link_used` (a replay changes nothing), 409 `meeting_cancelled`. Answers by e-mail (iTIP `REPLY`) are not read: that needs
         *     the inbound mail of AF14.
         */
        post: operations["answerCalendarLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/booking/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The booking rules and every member's hours (AF17)
         * @description Behind `firm.booking` and `firm.calendar` (404 while either is off). `settings` are the firm's rules (`custom: false` while no partner has set them: 30-minute slots, no buffer, 4 weeks ahead, 24 hours of notice, cancel or move up to 24 hours before); `members` lists each member who has weekly hours (Europe/Sofia, ISO weekday, minutes from midnight).
         */
        get: operations["getBookingSetup"];
        /**
         * Set the booking rules (AF17)
         * @description Behind `firm.booking` and `firm.calendar`. Partner only (`firm.manage`). Slot 10 to 240 minutes, buffer 0 to 120, horizon 1 to 12 weeks, notice 0 to 168 hours, cancel window 0 to 168 hours (else 400 `out_of_range`). Applies to slots offered from now on; bookings already made keep their time.
         */
        put: operations["saveBookingSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/booking/hours/{memberId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set a member's weekly working hours (AF17)
         * @description Behind `firm.booking` and `firm.calendar`. Replaces the whole week (an empty list: no bookable time). A member sets their own hours with `meeting.write`; a partner (`firm.manage`) anyone's (403 `not_own` otherwise). Only an active member of the firm has hours (404). At most four intervals a day, none overlapping (400 `overlap`, `too_many`, `before_start`, `out_of_range`).
         */
        put: operations["saveBookingHours"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/booking/slots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The free slots of the client's team (AF17)
         * @description Behind `firm.booking` and `firm.calendar`. For a portal contact (`ws_roles: [contact]`) with an access on `clientId` (404 otherwise, as for an unknown client). Each slot is one member's free time: their weekly hours in Europe/Sofia in slots of the firm's length, from the notice to the horizon, without their meetings and bookings (and the buffer around them) and without days away. Only the client's team is offered (lead, backup, assigned members) and only active members; `role` is `lead`, `backup` or `team`. Sorted by start, then lead first. `from` and `to` narrow the days (ISO, inclusive).
         */
        get: operations["listBookingSlots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/booking/meetings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The contact's own bookings ahead (AF17)
         * @description Behind `firm.booking` and `firm.calendar`. Only the caller's own bookings that are still booked and not over, earliest first; `clientId` narrows them (404 without an access on it). `canChange` is false once `changeUntil` has passed.
         */
        get: operations["listBookings"];
        put?: never;
        /**
         * Book a slot (AF17)
         * @description Behind `firm.booking` and `firm.calendar`. Makes an AF16 calendar meeting (the member organises, the contact is the attendee and has accepted) and mails the `.ics` invitation to the contact. `memberId` and `start` are one slot of the slots list; `topic` (at most 80 characters, sealed like a title) is the meeting's title, else a fixed word. The slot is checked again under a lock on the member's time: 409 `slot_unavailable` when it is gone or never was on offer, 409 `too_many` when the contact already has three bookings ahead. 404 without an access on the client.
         */
        post: operations["createBooking"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/booking/meetings/{id}/reschedule": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a booking to another slot (AF17)
         * @description Behind `firm.booking` and `firm.calendar`. The same meeting moves (same UID, `SEQUENCE` up, a new `.ics`), also to another member of the team. Up to the firm's cancel window before the start (409 `too_late`); the new slot is checked as when booking (409 `slot_unavailable`); a cancelled booking is 409 `cancelled`; the same slot again changes nothing. Another person's booking is 404.
         */
        post: operations["rescheduleBooking"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/booking/meetings/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cancel a booking (AF17)
         * @description Behind `firm.booking` and `firm.calendar`. The meeting is cancelled (`METHOD:CANCEL` to the contact) and the slot is free again. Up to the firm's cancel window before the start (409 `too_late`); cancelling again changes nothing. Another person's booking is 404.
         */
        post: operations["cancelBooking"];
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
            /** @example practice-service */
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
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked";
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate" | "not_on_demand" | "template_paused" | "no_request_list" | "already_requested" | "not_entered";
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
            /** @description What the person wrote with the move, or the code `no_second_reviewer` when the firm's only active member approved their own work */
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
        Job: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["JobData"];
            status?: {
                /** @enum {string} */
                key?: "waiting" | "in_progress" | "review" | "client_approval" | "ready_to_file" | "filed" | "invoiced";
            };
        };
        Task: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["TaskData"];
            status?: {
                /** @enum {string} */
                key?: "open" | "in_progress" | "done" | "cancelled";
            };
        };
        Deadline: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["DeadlineData"];
            status?: {
                /** @enum {string} */
                key?: "upcoming" | "met" | "missed";
            };
        };
        Request: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["RequestData"];
            status?: {
                /** @enum {string} */
                key?: "sent" | "viewed" | "partial" | "complete" | "cancelled";
            };
        };
        Meeting: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["MeetingData"];
            status?: {
                /** @enum {string} */
                key?: "scheduled" | "accepted" | "done" | "cancelled";
            };
        };
        Slot: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["SlotData"];
            status?: {
                /** @enum {string} */
                key?: "free" | "booked";
            };
        };
        NraLetter: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["NraLetterData"];
            status?: {
                /** @enum {string} */
                key?: "received" | "drafting" | "approval" | "filed" | "closed";
            };
        };
        Registration: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["RegistrationData"];
            status?: {
                /** @enum {string} */
                key?: "preparing" | "waiting_client" | "signed" | "filed" | "instructions" | "entered" | "refused" | "withdrawn";
            };
        };
        Approval: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["ApprovalData"];
            status?: {
                /** @enum {string} */
                key?: "sent" | "approved" | "query";
            };
        };
        TimeEntry: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["TimeEntryData"];
            status?: {
                /** @enum {string} */
                key?: "open" | "submitted" | "approved";
            };
        };
        Timesheet: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["TimesheetData"];
            status?: {
                /** @enum {string} */
                key?: "open" | "submitted" | "approved";
            };
        };
        Automation: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["AutomationData"];
            status?: {
                /** @enum {string} */
                key?: "on" | "off";
            };
        };
        /** @description A piece of recurring or one-off work for a company or person. `clientId` is required: work-service keeps no list of practice-service's entities, so the job's client group decides who may see it. The reviewer is never the preparer (403 `reviewer_must_differ`); a fee is in the currency of the period's year; one job per `engagementId` and `period` (409 `duplicate`). */
        JobData: {
            /** @example VAT return, November */
            title: string;
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /**
             * @description Service from the catalogue (`vat`, `payroll`, `bookkeeping`, `annual-return`)
             * @example vat
             */
            serviceKey: string;
            /** @example 2026-11 */
            period?: string;
            /** Format: uuid */
            engagementId?: string;
            /** Format: uuid */
            preparerId?: string;
            /** Format: uuid */
            reviewerId?: string;
            /** Format: date */
            due?: string;
            /** @example 2 */
            budgetHours?: number;
            /** @description The time entries logged on the job, in hours (two decimals); a filed job keeps its value */
            readonly spentHours?: number;
            readonly documents?: {
                received?: number;
                expected?: number;
            };
            /** @description Set by `file` */
            readonly nraNumber?: string;
            /** Format: date-time */
            readonly filedAt?: string;
            fee?: components["schemas"]["Money"];
            budgetAmount?: components["schemas"]["Money"];
            /** @description Set by the system on a job created while an overdue invoice of its client group holds new work (billing's `pauseOnOverdue`, `billing.firm_invoice.overdue.v1` with `pauseWork`); cleared when the client's last such invoice is paid or credited. Left out when not held. */
            readonly billingHold?: boolean;
            /**
             * Format: uuid
             * @description Account id of the member who was away when the system gave this job to their cover (AF05). Set by the service only, and kept when the job is reassigned later. Left out when nobody was covered.
             */
            readonly coveredFor?: string;
            /**
             * Format: uuid
             * @description AF59: the return's case (filing-service) of a personal return job; set by the service from `case.created`
             */
            readonly caseId?: string;
            /**
             * Format: uuid
             * @description TX04: the job template it was made from
             */
            readonly templateId?: string;
            /** @description AF59: why the job may not start yet (409 `job_on_hold` on `start`): `aml` while the client group is a prospect and the firm requires an AML file; cleared when practice-service makes it a client. Left out when none. */
            readonly holds?: "aml"[];
        };
        CommentInput: {
            comment?: string;
        };
        TaskData: {
            title: string;
            /** Format: uuid */
            clientId?: string;
            /** Format: uuid */
            entityId?: string;
            /** Format: uuid */
            jobId?: string;
            /** Format: uuid */
            assigneeId?: string;
            /** Format: date */
            due?: string;
            /** @enum {string} */
            priority?: "normal" | "urgent";
            /** @description Task list the steps came from */
            templateKey?: string;
            note?: string;
            /** @enum {string} */
            source?: "manual" | "triage" | "template" | "automation";
            /**
             * @description The record a task made by a command comes from (`conversation:triage-item:{id}` for a triage e-mail made a task through `work.create_task`). Set by the service; the command carries no text, so such a task's title is `Task from a record` and the client shows the source record's own title (the triage item's `taskTitle`).
             * @example conversation:triage-item:7f0c1d2e-3a4b-4c5d-8e6f-0a1b2c3d4e5f
             */
            readonly sourceRef?: string;
            /**
             * Format: uuid
             * @description Account id of the member who was away when the system gave this task to their cover (AF05). Set by the service only, and kept when the task is reassigned later. Left out when nobody was covered.
             */
            readonly coveredFor?: string;
        };
        DeadlineData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId?: string;
            /**
             * @description Obligation key from the tax-engine rule pack
             * @example vat-return
             */
            ruleKey: string;
            year?: number;
            period?: string;
            title?: string;
            /** Format: date */
            due: string;
            /** Format: uuid */
            jobId?: string;
            /** @description Made by `/deadlines/generate` */
            readonly generated?: boolean;
            /**
             * Format: date
             * @description TX30: the date the act sets, when it is a day off and `due` is the working day after it; absent otherwise
             */
            readonly statutoryDue?: string;
            /**
             * Format: uuid
             * @description TX14: the registration whose date it is
             */
            readonly registrationId?: string;
            /** @description Upper bound of the fine for a late filing, from the rule pack (AF42, `firm.penalty_risk`); absent when the pack gives no amount */
            readonly penaltyMax?: string;
            /** @description Currency of `penaltyMax` (the pack's) */
            readonly penaltyCurrency?: string;
            /** @description The article that sets the fine; verify it against the act while `penaltyVerify` is true */
            readonly penaltyRef?: string;
            /** @description The fine is not yet checked against a primary source */
            readonly penaltyVerify?: boolean;
            /** @description Fine upper bound / (1 + days left, never below 0); 0 once met. Computed when read, never stored. List `sort=risk` orders by it (400 when `firm.penalty_risk` is off). */
            readonly riskScore?: string;
        };
        JobTemplate: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["JobTemplateData"];
            status?: {
                /** @enum {string} */
                key?: "active" | "paused";
            };
        };
        /** @description Recurring work (AF08) of a catalogue service, every month, quarter or year. Due dates come from the compliance calendar (`dueRule`: a `ruleKey` of the tax-engine rule pack's `deadlines` section, for example `vat_return_monthly`, `declaration_1_monthly`, `annual_personal_return`, `financial_statements_publication`; every date `[verify]` in the pack) or, for work no rule sets, `dueDaysAfterPeriod` after the period ends: exactly one of the two. Only the periods of the rule that fit `recurrence` are used. Firm-wide (no client group). */
        JobTemplateData: {
            /** @example VAT monthly */
            name: string;
            /**
             * @description The catalogue service whose engagements get the jobs
             * @example vat_monthly
             */
            serviceKey: string;
            /**
             * @description `once` and `event` (TX04, flag `firm.service_catalogue`, off: 400 `not_available`) make nothing by themselves: a member starts them for a client on a date (`/start`)
             * @enum {string}
             */
            recurrence: "monthly" | "quarterly" | "yearly" | "once" | "event";
            /** @example vat_return_monthly */
            dueRule?: string;
            /** @description Days after the period ends, or after the start or event of on-demand work */
            dueDaysAfterPeriod?: number;
            /** @description How many days before its due date a job is made (default 45); refused (400 `unexpected`) with `once` and `event` */
            leadDays?: number;
            checklist?: string[];
            tasks?: components["schemas"]["JobTemplateTask"][];
            /** @description TX04: the documents asked from the client in one step (`POST /v1/jobs/{id}/document-request`) */
            requestItems?: components["schemas"]["JobTemplateRequestItem"][];
            /** @description TX04: how many days before the job's due date the documents are wanted */
            requestDaysBefore?: number;
            /**
             * @description TX04: who usually does the work; information for the team
             * @enum {string}
             */
            preparedBy?: "assistant" | "accountant" | "partner" | "reception";
            /**
             * @description TX04: the review it needs; information for the team (the job's own rules decide who may approve)
             * @enum {string}
             */
            review?: "none" | "second_person" | "accountant" | "partner";
            /** @description TX04: whether the client confirms before it is filed; information for the team */
            clientApproves?: boolean;
            /** @description TX04: the rule the template follows as soon as a rule pack holds it; until then `dueDaysAfterPeriod` counts. Dropped when the firm edits the due date */
            readonly pendingDueRule?: string;
        };
        JobTemplateRequestItem: {
            title: string;
            /**
             * @description Document type of the document catalogue
             * @example bank_statement
             */
            docType?: string;
            /** @enum {string} */
            kind?: "sales_invoices" | "purchase_invoices" | "bank_statements" | "payroll" | "contracts" | "nra_letters" | "filings" | "other";
            /** @description Left out is required */
            required?: boolean;
            note?: string;
        };
        JobTemplateSeedRequest: {
            /**
             * @example [
             *       "vat_monthly"
             *     ]
             */
            keys: string[];
            /**
             * @default bg
             * @enum {string}
             */
            language: "bg" | "en";
        };
        JobTemplateSeedResult: {
            created: {
                /** Format: uuid */
                id: string;
                serviceKey: string;
                name: string;
            }[];
            /** @description Services the firm has a template for already */
            skipped: string[];
            /** @description Templates dated by days because no rule pack holds their rule yet */
            ruleFallbacks: {
                serviceKey: string;
                dueRule: string;
                dueDaysAfterPeriod: number;
            }[];
        };
        StartJobRequest: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string;
            /** Format: date */
            date: string;
            /** Format: uuid */
            engagementId?: string;
            /** @default false */
            sendRequest: boolean;
        };
        StartedJob: {
            /** Format: uuid */
            jobId: string;
            /** Format: date */
            due?: string;
            /** @enum {string} */
            dueSource: "rule" | "days" | "none";
            /** Format: uuid */
            requestId?: string;
        };
        JobDocumentRequest: {
            /**
             * Format: date
             * @description The day the documents are wanted by
             */
            due?: string;
        };
        JobTemplateTask: {
            title: string;
            /** @description Days from the job's due date (negative is before); none is the job's due date */
            dueOffsetDays?: number;
            /** @enum {string} */
            priority?: "normal" | "urgent";
        };
        RecurringGenerateResult: {
            /** Format: date */
            asOf: string;
            created: number;
            existing: number;
            /** @description Active templates read */
            templates: number;
            /** @description Rule keys a template names that no rule pack read holds (keys only) */
            missingRules: string[];
        };
        GenerateResult: {
            year: number;
            created: number;
            existing: number;
            /** @description TX02: deadlines a company or person may have, not created; empty for a rule pack without conditions */
            conditional?: components["schemas"]["ConditionalDeadline"][];
        };
        /** @description A deadline not created because the rule pack asks a fact this service does not have, or because it is optional or comes once. Titles of rules and facts are in tax-engine's `GET /v1/{country}/{year}/deadlines`. */
        ConditionalDeadline: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            ruleKey: string;
            /** @description The open conditions, all of which must hold; empty when it is only optional or once */
            conditions: components["schemas"]["ConditionalDeadlineCondition"][];
            optional: boolean;
            once: boolean;
            periods: components["schemas"]["ConditionalDeadlinePeriod"][];
            /** @description The firm said it does not apply to this company or person in the year (TX31) */
            notApplicable: boolean;
        };
        DeadlineDecisionInput: {
            /** Format: uuid */
            entityId: string;
            ruleKey: string;
            year: number;
            notApplicable: boolean;
        };
        ConditionalDeadlineCondition: {
            /** @description A key of the rule pack's `facts` */
            fact: string;
            op: string;
            value: string;
        };
        ConditionalDeadlinePeriod: {
            period?: string | null;
            /**
             * Format: date
             * @description The rule pack's statutory date
             */
            due: string;
        };
        /** @description Client and job: a `jobId` must be a job of the same client group (400 `not_job_client`). An edit keeps an item by sending its `id`; an item without a known `id` is new. The items of a complete or cancelled request no longer change (400 `closed` on `items`). */
        RequestData: {
            title?: string;
            /** Format: uuid */
            clientId: string;
            /** @description Companies the request covers */
            entityIds?: string[];
            /** Format: uuid */
            jobId?: string;
            /** Format: date */
            due?: string;
            channels?: ("portal" | "email" | "viber" | "sms")[];
            /**
             * Format: uuid
             * @description TX04: the job template whose document list this is
             */
            readonly templateId?: string;
            /** @description Reminders sent by hand (`/remind`) */
            readonly reminders?: number;
            /**
             * Format: date
             * @description AF09: the day (Europe/Sofia) the request went out; reset when it is reopened
             */
            readonly sentOn?: string;
            /** @description AF09: scheduled reminders sent since `sentOn` (the cadence counts only these) */
            readonly autoReminders?: number;
            /**
             * Format: date
             * @description AF09: the day the client was last reminded, by hand or scheduled; the client group is reminded once a day
             */
            readonly lastReminderOn?: string;
            /**
             * @description AF58: `return` for the one request of a firm client's return, made and kept in step by the service from filing's required list (`work.request.missing` weekly instead of the AF09 cadence); absent is general
             * @enum {string}
             */
            readonly kind?: "return" | "general";
            /**
             * Format: uuid
             * @description AF58: the return's case (filing-service)
             */
            readonly caseId?: string;
            items: components["schemas"]["RequestItem"][];
        };
        RequestItem: {
            /** Format: uuid */
            readonly id?: string;
            /** @example Bank statements, November */
            title: string;
            /**
             * @description AF09: the firm-file kind a file for this line is stored as (document-service's kinds); a portal upload for the line carries it, so AF12 sorting has nothing to sort.
             * @enum {string}
             */
            kind?: "sales_invoices" | "purchase_invoices" | "bank_statements" | "payroll" | "contracts" | "nra_letters" | "filings" | "other";
            /**
             * @description The month, quarter or year the line is about (AF09)
             * @example 2026-11
             */
            period?: string;
            /** @description A hint for the client (AF09) */
            note?: string;
            /** @description AF09: a line is required unless this is `false`; the request is complete when every required line has a file. A request needs at least one required line (400 `no_required_line` on `items`). */
            required?: boolean;
            readonly received?: boolean;
            /** Format: uuid */
            readonly documentId?: string;
            /**
             * @description AF58 (flag `portal.return_documents`): the line's state; `received` stays true for `sent` and `accepted`. A line stored before AF58 reads as `sent` when its file is in, else `needed`.
             * @enum {string}
             */
            readonly state?: "needed" | "not_available_yet" | "dont_have" | "sent" | "accepted" | "rejected" | "withdrawn";
            /** @description AF58: the rule pack's document type of a line the return's sync made; absent on a line the firm added */
            readonly docType?: string;
            /** @description AF58: which document of the type's `count` this is (employer 1, employer 2) */
            readonly copy?: number;
            /**
             * @description AF58: `rules` for a line the sync keeps in step with filing's list; the sync never touches any other line
             * @enum {string}
             */
            readonly source?: "rules" | "firm";
            why?: components["schemas"]["LocalText"];
            where?: components["schemas"]["LocalText"];
            /**
             * Format: date
             * @description AF58: from when the document exists (the pack's day, or the client's `later` day)
             */
            readonly availableFrom?: string;
            /** @description AF58: the client's note with `dont_have` */
            readonly stateNote?: string;
            rejectReason?: components["schemas"]["RejectReason"];
            /** @description AF58: the portal's display group of the document type (id, certificate, contract, statement, relief, other) */
            readonly portalKind?: string;
        };
        PortalRequestList: {
            items: components["schemas"]["PortalRequest"][];
        };
        PortalRequest: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            title?: string;
            /** @enum {string} */
            status: "sent" | "viewed" | "partial" | "complete";
            /** Format: date */
            due?: string;
            progress: {
                received: number;
                required: number;
            };
            lines: components["schemas"]["PortalRequestLine"][];
            /** @description AF58: the request's version, the `If-Match` of the line routes (with `portal.return_documents` on) */
            version?: number;
            /**
             * @description AF58: `return` for a return's request
             * @enum {string}
             */
            kind?: "return" | "general";
            /**
             * Format: uuid
             * @description AF58: the return's case
             */
            caseId?: string;
        };
        PortalRequestLine: {
            /** Format: uuid */
            id: string;
            title: string;
            kind?: string;
            period?: string;
            note?: string;
            required: boolean;
            received: boolean;
            /**
             * @description AF58 (flag `portal.return_documents`): the line's state; `received` stays true for `sent` and `accepted`. A line stored before AF58 reads as `sent` when its file is in, else `needed`.
             * @enum {string}
             */
            state?: "needed" | "not_available_yet" | "dont_have" | "sent" | "accepted" | "rejected" | "withdrawn";
            /** @description AF58: the rule pack's document type of a line the return's sync made; absent on a line the firm added */
            docType?: string;
            /** @description AF58: which document of the type's `count` this is (employer 1, employer 2) */
            copy?: number;
            /**
             * @description AF58: `rules` for a line the sync keeps in step with filing's list; the sync never touches any other line
             * @enum {string}
             */
            source?: "rules" | "firm";
            why?: components["schemas"]["LocalText"];
            where?: components["schemas"]["LocalText"];
            /**
             * Format: date
             * @description AF58: from when the document exists (the pack's day, or the client's `later` day)
             */
            availableFrom?: string;
            /** @description AF58: the client's note with `dont_have` */
            stateNote?: string;
            rejectReason?: components["schemas"]["RejectReason"];
            /** @description AF58: the portal's display group of the document type (id, certificate, contract, statement, relief, other) */
            portalKind?: string;
        };
        /** @description A rule pack text by language (`bg`, `en`), copied from the pack at the sync (AF58) */
        LocalText: {
            [key: string]: string;
        };
        /** @description AF58: why the firm sent a file back; shown to the client, never in a notice or an event */
        RejectReason: {
            /** @enum {string} */
            code: "unreadable" | "wrong_document" | "wrong_year" | "incomplete" | "other";
            note?: string;
        };
        RejectInput: {
            /** @enum {string} */
            code: "unreadable" | "wrong_document" | "wrong_year" | "incomplete" | "other";
            note?: string;
        };
        DontHaveInput: {
            /** @description Her note for the firm (why she does not have it) */
            note?: string;
        };
        LaterInput: {
            /**
             * Format: date
             * @description The day the document will be available (after today, at most 12 months ahead)
             */
            until: string;
        };
        PortalReturnList: {
            items: components["schemas"]["PortalReturn"][];
        };
        PortalReturn: {
            /** Format: uuid */
            jobId: string;
            /** Format: uuid */
            caseId?: string;
            year?: number;
            /** @enum {string} */
            status: "preparing" | "awaiting_approval" | "approved" | "filed";
            /** Format: date */
            due?: string;
            nraNumber?: string;
            /** Format: date-time */
            filedAt?: string;
            /**
             * Format: uuid
             * @description The approval waiting for her (`sent`), when there is one
             */
            approvalId?: string;
            holds: "aml"[];
        };
        ItemReceivedInput: {
            /**
             * Format: uuid
             * @description The stored document that satisfies the item
             */
            documentId?: string;
        };
        MeetingData: {
            title: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            hostId?: string;
            /** Format: date-time */
            start: string;
            /** Format: date-time */
            end?: string;
            /** @enum {string} */
            place?: "office" | "video" | "phone" | "client_site";
            /** Format: uuid */
            slotId?: string;
            notes?: string;
        };
        SlotData: {
            /** Format: uuid */
            memberId: string;
            /** Format: date-time */
            start: string;
            /** Format: date-time */
            end: string;
            /** @enum {string} */
            place?: "office" | "video" | "phone";
            /**
             * Format: uuid
             * @description Set when booked
             */
            readonly meetingId?: string;
        };
        /** @description `clientId` is required: work-service keeps no list of practice-service's entities, so the letter's client group decides who may see it. Client and entity never change. */
        NraLetterData: {
            title: string;
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: date */
            due: string;
            /** Format: uuid */
            ownerId?: string;
            /** @enum {string} */
            receivedVia?: "email" | "post" | "portal";
            /** Format: uuid */
            documentId?: string;
            nraReference?: string;
            /** Format: uuid */
            readonly partnerApprovedBy?: string;
        };
        /** @description Work before the Registry Agency or the NRA. `kind` is a key of `GET /v1/registration-types`. */
        RegistrationData: {
            /** @example manager_change */
            kind: string;
            /** @description Default: the kind's Bulgarian name */
            title?: string;
            /** Format: uuid */
            clientId: string;
            /**
             * Format: uuid
             * @description Required unless the kind makes a new company or trader; set once
             */
            entityId?: string;
            /** Format: uuid */
            assigneeId?: string;
            /**
             * Format: uuid
             * @description The job it is part of
             */
            jobId?: string;
            /**
             * Format: date
             * @description The day the kind's `event` names; the term counts from it
             */
            eventDate?: string;
            /**
             * @description How it is filed; decides the fee (default electronic)
             * @enum {string}
             */
            channel?: "electronic" | "paper";
            /** @description Default: the kind's documents */
            documents?: components["schemas"]["RegistrationDocument"][];
            note?: string;
            readonly form?: string;
            /** @enum {string} */
            readonly authority?: "registry_agency" | "nra" | "nssi";
            /**
             * Format: date
             * @description The last day of the term after `eventDate`; a weekend or holiday is not moved
             */
            readonly due?: string;
            /** @description The state fee by `channel`; absent when no source gave it */
            readonly fee?: components["schemas"]["Money"];
            /** @description The fee must be checked against the current tariff */
            readonly feeVerify?: boolean;
            /** Format: date */
            readonly signedOn?: string;
            readonly incomingNumber?: string;
            /** Format: date */
            readonly filedOn?: string;
            /**
             * Format: date
             * @description When the act or certificate is due from the authority
             */
            readonly expectedOn?: string;
            /**
             * Format: date
             * @description The officer's date while instructions wait
             */
            readonly instructionsDue?: string;
            /** Format: date */
            readonly enteredOn?: string;
            readonly entryNumber?: string;
            /** Format: date */
            readonly refusedOn?: string;
            /** @description Which follow-up has which job */
            readonly followUps?: {
                key: string;
                /** Format: uuid */
                jobId: string;
            }[];
        };
        RegistrationDocument: {
            title: string;
            /** @description Document type of the document catalogue */
            docType?: string;
            notarised?: boolean;
            optional?: boolean;
            /** Format: date */
            receivedOn?: string;
            /**
             * Format: uuid
             * @description The file in the firm archive
             */
            documentId?: string;
        };
        FollowUpsRequest: {
            keys?: string[];
        };
        RegistrationTypes: {
            country: string;
            version: number;
            verify: boolean;
            types: components["schemas"]["RegistrationType"][];
        };
        RegistrationText: {
            bg: string;
            en: string;
        };
        RegistrationTerm: {
            /** @description Key of the rule in the pack's deadlines, when it has one */
            rule?: string;
            days?: number;
            months?: number;
            law?: string;
            verify: boolean;
        };
        RegistrationType: {
            key: string;
            /** @enum {string} */
            group: "registration" | "certificate";
            name: components["schemas"]["RegistrationText"];
            /** @enum {string} */
            authority: "registry_agency" | "nra" | "nssi";
            form?: string;
            serviceKey: string;
            newEntity: boolean;
            event: components["schemas"]["RegistrationText"];
            term?: components["schemas"]["RegistrationTerm"];
            fee?: {
                paper: components["schemas"]["Money"];
                electronic: components["schemas"]["Money"];
                verify: boolean;
            };
            answerDays?: number;
            note?: components["schemas"]["RegistrationText"];
            /** @description Conditions to check before the work */
            checks: components["schemas"]["RegistrationText"][];
            documents: {
                name: components["schemas"]["RegistrationText"];
                docType?: string;
                notarised: boolean;
                optional: boolean;
            }[];
            followUps: {
                key: string;
                name: components["schemas"]["RegistrationText"];
                serviceKey: string;
                term?: components["schemas"]["RegistrationTerm"];
            }[];
        };
        ApprovalData: {
            /** Format: uuid */
            jobId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string;
            title?: string;
            /** @description Documents the client is shown (the draft return) */
            documentIds?: string[];
            /** @description The client's question, when `query` */
            readonly question?: string;
            /** Format: date-time */
            readonly answeredAt?: string;
            readonly reminders?: number;
            /**
             * Format: uuid
             * @description AF60: the return's case, on an approval opened when filing sent the return to the client
             */
            readonly caseId?: string;
        };
        ApprovalAnswer: {
            /** @enum {string} */
            answer: "approve" | "question";
            question?: string;
        };
        TimeEntryData: {
            /** Format: uuid */
            memberId: string;
            /** Format: uuid */
            jobId?: string;
            /** Format: uuid */
            taskId?: string;
            /** Format: uuid */
            clientId?: string;
            /** Format: date */
            date: string;
            /** @example 90 */
            minutes: number;
            /** @default true */
            billable: boolean;
            note?: string;
            /** @example 2026-W49 */
            readonly week?: string;
            /**
             * @description How the entry was made (AF24); set by the server
             * @enum {string}
             */
            readonly source?: "manual" | "timer";
        };
        TimesheetData: {
            /** Format: uuid */
            memberId?: string;
            /** @example 2026-W49 */
            week?: string;
            readonly totalMinutes?: number;
            readonly billableMinutes?: number;
            /** @description Entries of the week */
            readonly entryIds?: string[];
            /** Format: date-time */
            readonly submittedAt?: string;
            /** Format: uuid */
            readonly approvedBy?: string;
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
            version: number;
            items: components["schemas"]["ChecklistItem"][];
            lock?: components["schemas"]["Lock"];
        };
        ChecklistInput: {
            items: components["schemas"]["ChecklistItem"][];
        };
        HandBackSummary: {
            /**
             * Format: date
             * @description First day of the absence
             */
            from: string;
            /**
             * Format: date
             * @description Last day of the absence
             */
            to: string;
            /**
             * Format: uuid
             * @description The covering member's account id
             */
            coverId: string | null;
            taskIds: string[];
            tasksDone: number;
            tasksOpen: number;
        };
        HandBackResponse: {
            summary: components["schemas"]["HandBackSummary"] | null;
        };
        PlannerItem: {
            /** @enum {string} */
            kind: "job" | "task";
            /** Format: uuid */
            id: string;
            title: string;
            /** Format: uuid */
            clientId?: string;
            /** Format: date */
            due?: string;
            status: string;
            /**
             * @description A job's budget not yet spent, in hours with two places; left out for a task and a job without a budget
             * @example 6.50
             */
            hoursLeft?: string;
        };
        PlannerMember: {
            /** @description Account id */
            memberId: string;
            /** @example 40.00 */
            capacityHours: string;
            /** @example 12.50 */
            plannedHours: string;
            /** @example 0.00 */
            absenceHours: string;
            items: components["schemas"]["PlannerItem"][];
        };
        PlannerWeek: {
            /** @example 2026-W51 */
            week: string;
            members: components["schemas"]["PlannerMember"][];
            unassigned: components["schemas"]["PlannerItem"][];
        };
        PlannerMoveInput: {
            /** @enum {string} */
            kind: "job" | "task";
            /** Format: uuid */
            id: string;
            /**
             * Format: uuid
             * @description Account id of an active member
             */
            memberId: string;
        };
        PlannerMoveResult: {
            kind: string;
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            memberId: string;
            version: number;
        };
        CapacitySettings: {
            /** @example 40.00 */
            defaultWeeklyHours: string;
            firmDefaultSet: boolean;
            members: {
                /** Format: uuid */
                memberId: string;
                weeklyHours: string;
            }[];
        };
        WeeklyHoursInput: {
            /** @description Hours of a week; null (members only) takes the member's own hours away */
            weeklyHours?: number | null;
        };
        TimerState: {
            timer: components["schemas"]["Timer"] | null;
            /** Format: date-time */
            serverTime: string;
            /**
             * Format: uuid
             * @description Start only - the entry of the timer stopped to make room
             */
            stoppedEntryId?: string;
            stoppedMinutes?: number;
        };
        Timer: {
            /** Format: uuid */
            jobId?: string;
            /** Format: uuid */
            taskId?: string;
            /** Format: uuid */
            clientId?: string;
            billable: boolean;
            paused: boolean;
            /** Format: date-time */
            startedAt: string;
            /** Format: int64 */
            elapsedSeconds: number;
        };
        StartTimerInput: {
            /** Format: uuid */
            jobId?: string;
            /** Format: uuid */
            taskId?: string;
            /** @description Null or left out takes the service's default */
            billable?: boolean;
        };
        StopTimerInput: {
            note?: string;
        };
        StoppedTimer: {
            /** @description The time entry made, null when the timer ran no second */
            entry: components["schemas"]["TimeEntryEnvelope"] | null;
            minutes: number;
        };
        /** @description The record envelope of a time entry (the shape every record answers with) */
        TimeEntryEnvelope: {
            [key: string]: unknown;
        };
        RoundingInput: {
            /** @enum {integer} */
            minutes: 1 | 5 | 6 | 10 | 15 | 30 | 60;
            /** @enum {string} */
            mode: "up" | "nearest";
        };
        MemberRatesInput: {
            billableRate?: number | null;
            costRate?: number | null;
        };
        ServiceRatesInput: {
            billableRate?: number | null;
            billable?: boolean | null;
        };
        TimeSettings: {
            roundingMinutes: number;
            /** @enum {string} */
            roundingMode: "up" | "nearest";
            /** @example EUR */
            currency?: string;
            canManage: boolean;
            members: {
                /** Format: uuid */
                memberId: string;
                billableRate?: string;
                /** @description Only for a caller with firm.manage */
                costRate?: string;
            }[];
            services: {
                serviceKey: string;
                billableRate?: string;
                billable?: boolean;
            }[];
        };
        TimeValues: {
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            items: {
                /**
                 * Format: uuid
                 * @description Left out for firm time
                 */
                clientId?: string;
                /** @example EUR */
                currency: string;
                /** Format: int64 */
                billableMinutes: number;
                /** Format: int64 */
                billedMinutes: number;
                /**
                 * Format: int64
                 * @description Billable minutes with no rate
                 */
                unratedMinutes: number;
                billableValue: string;
                billedValue: string;
                wipValue: string;
                /** @description Only for a caller with firm.manage */
                cost?: string;
                /**
                 * Format: int64
                 * @description Only for a caller with firm.manage
                 */
                costedMinutes?: number;
            }[];
        };
        CapacityReport: {
            rows: {
                /** Format: uuid */
                memberId: string;
                /** @example 2026-W49 */
                week: string;
                capacityHours: number;
                plannedHours: number;
                absenceHours?: number;
            }[];
        };
        /** @description A rule: when the trigger event happens and the conditions hold, issue the action command through the outbox (never a direct call). The language is kept small (work-service SKILL.md, "Automations"): `trigger.event` is one of `job.status_changed`, `job.assigned`, `request.sent`, `request.completed`, `approval.requested`, `approval.answered`, `timesheet.submitted`, `timesheet.approved`, `deadline.due_soon`, `deadline.missed`, `proposal.signed`; a condition's `field` is a fact of the event (its ids and codes such as `to`, `answer`, `clientId`; for an event naming a job also the job's current `jobStatus`, `entityId` and `clientId`, for one naming a deadline its current `deadlineStatus`), and a fact the event lacks fails it; `gte`/`lte` compare numbers, else text (ISO dates). Commands: `notify.requested` with params `recipients` (`job_members`: the job's preparer and reviewer, or `client_contacts` with a portal `right` of sign, pay, upload, approve; none found: the run is skipped) and an optional `eventKey` (`^[a-z][a-z0-9_.]{0,79}$`; without one the notice for these recipients, `work.automation` or `work.automation_contact`); `work.create_from_template` with params `serviceKey`, optional `templateId` (default the rule's id) and `period`, for the event's client group (and entity). Every run is kept (`issued`, `skipped`, `cancelled`); commands carry ids and codes, and the rule id as `automationId` in `refs`. */
        AutomationData: {
            name: string;
            trigger: {
                /**
                 * @description An event key such as `job.status_changed`, `request.completed`, `proposal.signed`
                 * @example job.status_changed
                 */
                event: string;
                /** @description Wait this long, then check the conditions (for example a job waiting 3 days) */
                afterDays?: number;
            };
            conditions?: {
                /** @example to */
                field: string;
                /** @enum {string} */
                op: "eq" | "ne" | "in" | "gte" | "lte";
                /**
                 * @description A number, text or boolean; a list for `in`
                 * @example filed
                 */
                value: unknown;
            }[];
            action: {
                /**
                 * @description A command key such as `notify.requested` or `work.create_from_template`
                 * @example notify.requested
                 */
                command: string;
                params?: {
                    [key: string]: unknown;
                };
            };
            /** @description After the command was issued, check again (and issue again) every this many days until a condition fails */
            repeatEveryDays?: number;
        };
        TemplateItem: {
            /** @description May hold `{field}` placeholders */
            text?: string;
            /** @description Task lists only; days from the job's due date (before it when negative), else from today */
            dueInDays?: number;
            /**
             * @description Task lists only
             * @enum {string}
             */
            priority?: "normal" | "urgent";
        };
        /** @description By kind. A message has `subject` and `body`; a list has `items`; a request list also `title` and `dueInDays` (from today). */
        TemplateContent: {
            subject?: string;
            body?: string;
            title?: string;
            dueInDays?: number;
            items?: components["schemas"]["TemplateItem"][];
        };
        TemplateInput: {
            /** @enum {string} */
            kind: "task_list" | "checklist" | "message" | "request_list";
            name: string;
            content: components["schemas"]["TemplateContent"];
        };
        TemplateEdit: {
            name: string;
            content: components["schemas"]["TemplateContent"];
        };
        TemplatePreviewInput: {
            /** @enum {string} */
            kind: "task_list" | "checklist" | "message" | "request_list";
            content: components["schemas"]["TemplateContent"];
            /** @description Values of `client.name`, `entity.name`, `firm.name` and `sender.name`; anything else is ignored */
            context?: {
                [key: string]: string;
            };
        };
        TemplateUseInput: {
            /** @description Default the current version */
            version?: number;
            context?: {
                [key: string]: string;
            };
        };
        TemplateVersion: {
            /** Format: uuid */
            templateId: string;
            version: number;
            name: string;
            content: components["schemas"]["TemplateContent"];
            /** Format: date-time */
            createdAt: string;
            /** @description Account id */
            createdBy: string;
        };
        Template: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "task_list" | "checklist" | "message" | "request_list";
            name: string;
            /** @enum {string} */
            status: "active" | "archived";
            version: number;
            content: components["schemas"]["TemplateContent"];
            /** @description The fields the content uses */
            fields: string[];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            createdBy: string;
            /** @description Only on a single read, newest first */
            versions?: components["schemas"]["TemplateVersion"][];
        };
        TemplateList: {
            items: components["schemas"]["Template"][];
        };
        TemplateField: {
            /** @example client.name */
            key: string;
            /** @enum {string} */
            source: "job" | "context";
        };
        TemplateFields: {
            fields: components["schemas"]["TemplateField"][];
        };
        TemplateUse: {
            /** Format: uuid */
            templateId: string;
            version: number;
            kind: string;
            /** @enum {string} */
            targetType: "job" | "request";
            /** Format: uuid */
            targetId: string;
            usedBy: string;
            /** Format: date-time */
            usedAt: string;
        };
        TemplateUses: {
            items: components["schemas"]["TemplateUse"][];
        };
        RenderedTemplate: {
            kind: string;
            subject?: string;
            body?: string;
            /** @description The body with template and values HTML-escaped and line breaks as `<br>`; safe to put in an HTML e-mail */
            bodyHtml?: string;
            title?: string;
            items: string[];
            /** @description Fields without a value; they stay as written in the text */
            missing: string[];
            /** @description Fields no template may use (a draft only; a save refuses them) */
            unknown: string[];
        };
        AppliedTemplate: {
            /** Format: uuid */
            templateId: string;
            version: number;
            kind: string;
            taskIds: string[];
            /** Format: uuid */
            requestId?: string;
            stepsAdded: number;
            missing: string[];
        };
        MeetingBody: {
            title: string;
            /** Format: date-time */
            start: string;
            /** Format: date-time */
            end: string;
            /**
             * @description An IANA zone; Europe/Sofia when left out
             * @example Europe/Sofia
             */
            timeZone?: string;
            location?: string;
            /** @description An `https` URL without credentials */
            videoUrl?: string;
            /** Format: uuid */
            clientId?: string;
            attendees?: components["schemas"]["MeetingAttendeeRef"][];
            /** @description Minutes before the start */
            reminders?: number[];
        };
        MeetingAttendeeRef: {
            accountId: string;
            /** @enum {string} */
            kind: "member" | "contact";
        };
        MeetingResponseBody: {
            /** @enum {string} */
            response: "accepted" | "declined" | "tentative";
        };
        RsvpBody: {
            token: string;
        };
        RsvpResult: {
            /** Format: uuid */
            meetingId: string;
            /** @enum {string} */
            response: "accepted" | "declined" | "tentative";
        };
        MeetingAttendee: {
            accountId: string;
            /** @enum {string} */
            kind: "member" | "contact";
            /** @enum {string} */
            response: "needs_action" | "accepted" | "declined" | "tentative";
            /** Format: date-time */
            respondedAt?: string;
        };
        CalendarMeeting: {
            /**
             * Format: uuid
             * @description Also the UID of the invitation (`<id>@calendar.taxfiller`)
             */
            id: string;
            organiserId: string;
            /** Format: uuid */
            clientId?: string;
            title: string;
            /** Format: date-time */
            start: string;
            /** Format: date-time */
            end: string;
            timeZone: string;
            location?: string;
            videoUrl?: string;
            reminders: number[];
            /** @enum {string} */
            status: "scheduled" | "cancelled";
            /** @description The invitation's SEQUENCE; rises when its time, zone, title, place or link change */
            sequence: number;
            version: number;
            attendees: components["schemas"]["MeetingAttendee"][];
            /** @enum {string} */
            myResponse?: "needs_action" | "accepted" | "declined" | "tentative";
        };
        CalendarItem: {
            /** @enum {string} */
            layer: "meetings" | "deadlines" | "absences";
            /** @description The meeting, deadline or absence id */
            id: string;
            /**
             * Format: date
             * @description The day it falls on (a meeting's day in its own zone; a deadline's due date; an absence's first day)
             */
            date: string;
            /** Format: date */
            endDate?: string;
            /**
             * Format: date-time
             * @description Meetings
             */
            start?: string;
            /**
             * Format: date-time
             * @description Meetings
             */
            end?: string;
            /** @description Meetings */
            timeZone?: string;
            /** @description Meetings and deadlines */
            title?: string;
            /** @description A meeting's (`scheduled`, `cancelled`) or a deadline's (`upcoming`, `met`, `missed`) */
            status?: string;
            /** Format: uuid */
            clientId?: string;
            /** @description Absences, the account that is away */
            memberId?: string;
            /** @description Meetings */
            organiserId?: string;
            /** @description Meetings, the viewer's own answer */
            response?: string;
            /** @description Meetings */
            hasVideo?: boolean;
            /** @description Deadlines */
            ruleKey?: string;
        };
        CalendarView: {
            /** @enum {string} */
            scope: "firm" | "me";
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            layers: ("meetings" | "deadlines" | "absences")[];
            items: components["schemas"]["CalendarItem"][];
        };
        BookingSettings: {
            slotMinutes: number;
            /** @description Kept free on both sides of every meeting */
            bufferMinutes: number;
            horizonWeeks: number;
            /** @description No slot starts sooner than this from now */
            noticeHours: number;
            /** @description The contact cancels or moves a booking until this many hours before it */
            cancelHours: number;
        };
        WorkInterval: {
            /** @description ISO weekday, 1 Monday to 7 Sunday */
            weekday: number;
            /** @description Minutes from midnight in Europe/Sofia */
            startMinute: number;
            endMinute: number;
        };
        BookingHoursBody: {
            intervals?: components["schemas"]["WorkInterval"][];
        };
        MemberHours: {
            memberId: string;
            intervals: components["schemas"]["WorkInterval"][];
        };
        BookingSetup: {
            settings: components["schemas"]["BookingSettings"];
            /** @description False while the firm has set no rules (the defaults apply) */
            custom: boolean;
            members: components["schemas"]["MemberHours"][];
        };
        BookingSlot: {
            /** Format: date-time */
            start: string;
            /** Format: date-time */
            end: string;
            memberId: string;
            /** @enum {string} */
            role: "lead" | "backup" | "team";
        };
        BookingSlots: {
            settings: components["schemas"]["BookingSettings"];
            /** @description Europe/Sofia, the zone the hours are in */
            timeZone: string;
            slots: components["schemas"]["BookingSlot"][];
        };
        BookingRequest: {
            /** Format: uuid */
            clientId: string;
            memberId: string;
            /** Format: date-time */
            start: string;
            topic?: string;
        };
        RescheduleRequest: {
            memberId: string;
            /** Format: date-time */
            start: string;
        };
        Booking: {
            /** Format: uuid */
            id: string;
            /**
             * Format: uuid
             * @description The calendar meeting, also the UID of the invitation
             */
            meetingId: string;
            /** Format: uuid */
            clientId: string;
            memberId: string;
            /** Format: date-time */
            start: string;
            /** Format: date-time */
            end: string;
            timeZone: string;
            /** @enum {string} */
            status: "booked" | "cancelled";
            /**
             * Format: date-time
             * @description The last moment the contact may cancel or move it
             */
            changeUntil: string;
            canChange: boolean;
        };
        BookingList: {
            items: components["schemas"]["Booking"][];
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
         *     `delete_not_allowed` (with `reason`) or `duplicate`; `not_on_demand` and `template_paused` when work is started
         *     from a job template, `no_request_list` and `already_requested` when a job's document list is sent, `not_entered`
         *     when follow-up jobs are asked for before the entry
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
    listJobs: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Member id */
                assignee?: string;
                /** @description Client (group) id */
                client?: string;
                /** @description Company or person id */
                entity?: string;
                /** @description Period such as `2026-11` */
                period?: string;
                due?: string;
                /** @description Account id of a member who was away: what the system gave to their cover instead (`data.coveredFor`), so the returning member sees what was handled */
                coveredFor?: string;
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
            /** @description One page */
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
    createJob: {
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
                "application/json": components["schemas"]["JobData"];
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
                    "application/json": components["schemas"]["Job"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getJob: {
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
                    "application/json": components["schemas"]["Job"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteJob: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editJob: {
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
                "application/merge-patch+json": components["schemas"]["JobData"];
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
                    "application/json": components["schemas"]["Job"];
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
    sendJobDocumentRequest: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["JobDocumentRequest"];
            };
        };
        responses: {
            /** @description The request made */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Request"];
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
    getJobHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    bulkJob: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BulkRequest"];
            };
        };
        responses: {
            /** @description Per-id result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listTasks: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Member id */
                assignee?: string;
                /** @description Client (group) id */
                client?: string;
                /** @description Company or person id */
                entity?: string;
                /** @description Job id */
                job?: string;
                due?: string;
                /** @description Account id of a member who was away: what the system gave to their cover instead (`data.coveredFor`), so the returning member sees what was handled */
                coveredFor?: string;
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
            /** @description One page */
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
    createTask: {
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
                "application/json": components["schemas"]["TaskData"];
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
                    "application/json": components["schemas"]["Task"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTask: {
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
                    "application/json": components["schemas"]["Task"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteTask: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editTask: {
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
                "application/merge-patch+json": components["schemas"]["TaskData"];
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
                    "application/json": components["schemas"]["Task"];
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
    transitionTask: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Task"];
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
    getTaskHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    bulkTask: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BulkRequest"];
            };
        };
        responses: {
            /** @description Per-id result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listDeadlines: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Client (group) id */
                client?: string;
                /** @description Company or person id */
                entity?: string;
                from?: string;
                to?: string;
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
            /** @description One page */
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
    createDeadline: {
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
                "application/json": components["schemas"]["DeadlineData"];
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
                    "application/json": components["schemas"]["Deadline"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getDeadline: {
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
                    "application/json": components["schemas"]["Deadline"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteDeadline: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editDeadline: {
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
                "application/merge-patch+json": components["schemas"]["DeadlineData"];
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
                    "application/json": components["schemas"]["Deadline"];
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
    transitionDeadline: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Deadline"];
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
    getDeadlineHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    generateDeadlines: {
        parameters: {
            query: {
                year: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GenerateResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    decideDeadline: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeadlineDecisionInput"];
            };
        };
        responses: {
            /** @description Kept, or taken back */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listRequests: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Member id */
                assignee?: string;
                /** @description Client (group) id */
                client?: string;
                /** @description Company or person id */
                entity?: string;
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
            /** @description One page */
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
    createRequest: {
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
                "application/json": components["schemas"]["RequestData"];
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
                    "application/json": components["schemas"]["Request"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getRequest: {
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
                    "application/json": components["schemas"]["Request"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteRequest: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editRequest: {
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
                "application/merge-patch+json": components["schemas"]["RequestData"];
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
                    "application/json": components["schemas"]["Request"];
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
    transitionRequest: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Request"];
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
    getRequestHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    markRequestItemReceived: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["ItemReceivedInput"];
            };
        };
        responses: {
            /** @description The request */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Request"];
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
    acceptRequestItem: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Request"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    rejectRequestItem: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RejectInput"];
            };
        };
        responses: {
            /** @description The request */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Request"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    reopenRequestItem: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Request"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    remindRequest: {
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
            /** @description Reminder requested */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listPortalRequests: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The requests */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalRequestList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    portalRequestItemDontHave: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["DontHaveInput"];
            };
        };
        responses: {
            /** @description The request */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRequestItemLater: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LaterInput"];
            };
        };
        responses: {
            /** @description The request */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRequestItemReopen: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listPortalReturns: {
        parameters: {
            query: {
                client: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The returns */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    listMeetings: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Member id */
                assignee?: string;
                /** @description Client (group) id */
                client?: string;
                from?: string;
                to?: string;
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
            /** @description One page */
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
    createMeeting: {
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
                "application/json": components["schemas"]["MeetingData"];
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
                    "application/json": components["schemas"]["Meeting"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getMeeting: {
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
                    "application/json": components["schemas"]["Meeting"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteMeeting: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editMeeting: {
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
                "application/merge-patch+json": components["schemas"]["MeetingData"];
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
                    "application/json": components["schemas"]["Meeting"];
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
    transitionMeeting: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Meeting"];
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
    getMeetingHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listSlots: {
        parameters: {
            query?: {
                /** @description Member id */
                assignee?: string;
                from?: string;
                to?: string;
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
            /** @description One page */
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
    createSlot: {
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
                "application/json": components["schemas"]["SlotData"];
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
                    "application/json": components["schemas"]["Slot"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getSlot: {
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
                    "application/json": components["schemas"]["Slot"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteSlot: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listNraLetters: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Member id */
                assignee?: string;
                /** @description Client (group) id */
                client?: string;
                /** @description Company or person id */
                entity?: string;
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
            /** @description One page */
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
    createNraLetter: {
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
                "application/json": components["schemas"]["NraLetterData"];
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
                    "application/json": components["schemas"]["NraLetter"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getNraLetter: {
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
                    "application/json": components["schemas"]["NraLetter"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editNraLetter: {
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
                "application/merge-patch+json": components["schemas"]["NraLetterData"];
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
                    "application/json": components["schemas"]["NraLetter"];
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
    transitionNraLetter: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NraLetter"];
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
    getNraLetterHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listRegistrations: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description A key of `GET /v1/registration-types` */
                kind?: string;
                /** @description Member id */
                assignee?: string;
                /** @description Client (group) id */
                client?: string;
                /** @description Company or person id */
                entity?: string;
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
            /** @description One page */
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
    createRegistration: {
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
                "application/json": components["schemas"]["RegistrationData"];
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
                    "application/json": components["schemas"]["Registration"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getRegistration: {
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
                    "application/json": components["schemas"]["Registration"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteRegistration: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editRegistration: {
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
                "application/merge-patch+json": components["schemas"]["RegistrationData"];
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
                    "application/json": components["schemas"]["Registration"];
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
    transitionRegistration: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Registration"];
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
    getRegistrationHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    makeRegistrationFollowUps: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["FollowUpsRequest"];
            };
        };
        responses: {
            /** @description The registration with `followUps` */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Registration"];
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
    listRegistrationTypes: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The kinds */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegistrationTypes"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    listApprovals: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Client (group) id */
                client?: string;
                /** @description Company or person id */
                entity?: string;
                /** @description Job id */
                job?: string;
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
            /** @description One page */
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
    createApproval: {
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
                "application/json": components["schemas"]["ApprovalData"];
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
                    "application/json": components["schemas"]["Approval"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getApproval: {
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
                    "application/json": components["schemas"]["Approval"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteApproval: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editApproval: {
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
                "application/merge-patch+json": components["schemas"]["ApprovalData"];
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
                    "application/json": components["schemas"]["Approval"];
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
    transitionApproval: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Approval"];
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
    getApprovalHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    answerApproval: {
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
                "application/json": components["schemas"]["ApprovalAnswer"];
            };
        };
        responses: {
            /** @description The approval */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Approval"];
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
    listTimeEntrys: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Member id */
                member?: string;
                /** @description Job id */
                job?: string;
                /** @description ISO week such as `2026-W49` */
                week?: string;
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
            /** @description One page */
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
    createTimeEntry: {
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
                "application/json": components["schemas"]["TimeEntryData"];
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
                    "application/json": components["schemas"]["TimeEntry"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTimeEntry: {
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
                    "application/json": components["schemas"]["TimeEntry"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteTimeEntry: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editTimeEntry: {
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
                "application/merge-patch+json": components["schemas"]["TimeEntryData"];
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
                    "application/json": components["schemas"]["TimeEntry"];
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
    listTimesheets: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
                /** @description Member id */
                member?: string;
                week?: string;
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
            /** @description One page */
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
            /** @description The record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Timesheet"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    submitTimesheet: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                memberId: string;
                /** @description ISO week such as `2026-W49` */
                week: string;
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
                    "application/json": components["schemas"]["Timesheet"];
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
    approveTimesheet: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                memberId: string;
                /** @description ISO week such as `2026-W49` */
                week: string;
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
                    "application/json": components["schemas"]["Timesheet"];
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
    sendTimesheetBack: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                memberId: string;
                /** @description ISO week such as `2026-W49` */
                week: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CommentInput"];
            };
        };
        responses: {
            /** @description The timesheet in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Timesheet"];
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
    getTimesheetHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getChecklist: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                jobId: string;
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
    saveChecklist: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                jobId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChecklistInput"];
            };
        };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getCapacity: {
        parameters: {
            query: {
                from: string;
                to: string;
                /** @description Member id */
                member?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Capacity rows */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CapacityReport"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getCapacitySettings: {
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
                    "application/json": components["schemas"]["CapacitySettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setDefaultCapacity: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WeeklyHoursInput"];
            };
        };
        responses: {
            /** @description Saved */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setMemberCapacity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The member's account id */
                memberId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WeeklyHoursInput"];
            };
        };
        responses: {
            /** @description Saved */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getPlannerWeek: {
        parameters: {
            query: {
                week: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The week */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlannerWeek"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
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
    movePlannerWork: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlannerMoveInput"];
            };
        };
        responses: {
            /** @description Moved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlannerMoveResult"];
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
    getTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The timer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TimerState"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    discardTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Done */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    startTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartTimerInput"];
            };
        };
        responses: {
            /** @description The timer now */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TimerState"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    pauseTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The timer, paused */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TimerState"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    resumeTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The timer, running */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TimerState"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    stopTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StopTimerInput"];
            };
        };
        responses: {
            /** @description The entry made */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoppedTimer"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTimeSettings: {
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
                    "application/json": components["schemas"]["TimeSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setTimeRounding: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RoundingInput"];
            };
        };
        responses: {
            /** @description Done */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setMemberRates: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The member's account id */
                memberId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MemberRatesInput"];
            };
        };
        responses: {
            /** @description Done */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setServiceRates: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The service key of jobs */
                serviceKey: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ServiceRatesInput"];
            };
        };
        responses: {
            /** @description Done */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTimeValues: {
        parameters: {
            query: {
                from: string;
                to: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The values */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TimeValues"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getHandBack: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The summary or null */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HandBackResponse"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listAutomations: {
        parameters: {
            query?: {
                /** @description A status key */
                status?: string;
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
            /** @description One page */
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
    createAutomation: {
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
                "application/json": components["schemas"]["AutomationData"];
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
                    "application/json": components["schemas"]["Automation"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getAutomation: {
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
                    "application/json": components["schemas"]["Automation"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteAutomation: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editAutomation: {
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
                "application/merge-patch+json": components["schemas"]["AutomationData"];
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
                    "application/json": components["schemas"]["Automation"];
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
    transitionAutomation: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Automation"];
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
    getAutomationHistory: {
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
            /** @description One page of lines */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listJobTemplates: {
        parameters: {
            query?: {
                /** @description A status key (`active`, `paused`) */
                status?: string;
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
            /** @description One page */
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createJobTemplate: {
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
                "application/json": components["schemas"]["JobTemplateData"];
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
                    "application/json": components["schemas"]["JobTemplate"];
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
    seedJobTemplates: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["JobTemplateSeedRequest"];
            };
        };
        responses: {
            /** @description What was made, skipped and dated by days */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobTemplateSeedResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    startJobFromTemplate: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartJobRequest"];
            };
        };
        responses: {
            /** @description The job made */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StartedJob"];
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
    generateRecurringJobs: {
        parameters: {
            query?: {
                /** @description The first day of the window (ISO date); default today */
                asOf?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecurringGenerateResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getJobTemplate: {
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
                    "application/json": components["schemas"]["JobTemplate"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteJobTemplate: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editJobTemplate: {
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
                "application/merge-patch+json": components["schemas"]["JobTemplateData"];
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
                    "application/json": components["schemas"]["JobTemplate"];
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
    transitionJobTemplate: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobTemplate"];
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
    getJobTemplateHistory: {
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
            /** @description One page of lines */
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
    transitionJob: {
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
            /** @description The record in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Job"];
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
    listTemplates: {
        parameters: {
            query?: {
                /** @description A template kind */
                kind?: string;
                /** @description active or archived */
                status?: string;
                /** @description Part of the name */
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The templates, each with its current version */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemplateList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TemplateInput"];
            };
        };
        responses: {
            /** @description The template */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listTemplateFields: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The fields */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemplateFields"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    seedTemplates: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The templates made */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemplateList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    previewTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TemplatePreviewInput"];
            };
        };
        responses: {
            /** @description The filled draft */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RenderedTemplate"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listTemplateUses: {
        parameters: {
            query: {
                /** @description A job or request id */
                target: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The uses, oldest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemplateUses"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The template */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editTemplate: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TemplateEdit"];
            };
        };
        responses: {
            /** @description The template at its new version */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTemplateVersion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                version: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The version */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemplateVersion"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    archiveTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The archived template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    restoreTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The active template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    renderTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TemplateUseInput"];
            };
        };
        responses: {
            /** @description The filled template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RenderedTemplate"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    renderTemplateForJob: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                jobId: string;
                templateId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TemplateUseInput"];
            };
        };
        responses: {
            /** @description The filled template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RenderedTemplate"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    applyTemplateToJob: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                jobId: string;
                templateId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TemplateUseInput"];
            };
        };
        responses: {
            /** @description What was made */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AppliedTemplate"];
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
    getCalendar: {
        parameters: {
            query: {
                scope?: "firm" | "me";
                from: string;
                to: string;
                layers?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The calendar */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CalendarView"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    createCalendarMeeting: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MeetingBody"];
            };
        };
        responses: {
            /** @description Booked */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CalendarMeeting"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    getCalendarMeeting: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The meeting */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CalendarMeeting"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    replaceCalendarMeeting: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MeetingBody"];
            };
        };
        responses: {
            /** @description Changed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CalendarMeeting"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    cancelCalendarMeeting: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cancelled */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CalendarMeeting"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    answerCalendarMeeting: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MeetingResponseBody"];
            };
        };
        responses: {
            /** @description Answered */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CalendarMeeting"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    answerCalendarLink: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RsvpBody"];
            };
        };
        responses: {
            /** @description Recorded */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RsvpResult"];
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            410: components["responses"]["Problem"];
        };
    };
    getBookingSetup: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Done */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookingSetup"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    saveBookingSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BookingSettings"];
            };
        };
        responses: {
            /** @description Done */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    saveBookingHours: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                memberId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BookingHoursBody"];
            };
        };
        responses: {
            /** @description Done */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    listBookingSlots: {
        parameters: {
            query: {
                clientId: string;
                from?: string;
                to?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Done */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookingSlots"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    listBookings: {
        parameters: {
            query?: {
                clientId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Done */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookingList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    createBooking: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BookingRequest"];
            };
        };
        responses: {
            /** @description Done */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Booking"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    rescheduleBooking: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RescheduleRequest"];
            };
        };
        responses: {
            /** @description Done */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Booking"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    cancelBooking: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Done */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Booking"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
        };
    };
}
