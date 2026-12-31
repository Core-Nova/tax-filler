/**
 * GENERATED from contracts/openapi/document.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Documents of the caller (a delegate sees only the granted tax years) */
        get: operations["listDocuments"];
        put?: never;
        /** Register a document and get a pre-signed upload URL */
        post: operations["createDocument"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/documents/{documentId}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Check the uploaded object and queue the scan (idempotent) */
        post: operations["completeUpload"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/documents/{documentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Status, document type and extracted fields (when done) */
        get: operations["getDocument"];
        put?: never;
        post?: never;
        /** Delete the original, page images and extraction */
        delete: operations["deleteDocument"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/documents/{documentId}/pages/{page}.png": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Page image for the confirm screen (the straightened page the fields refer to) */
        get: operations["getPageImage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/documents/{documentId}/text": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The text and values the scan read, whatever the document type (K27, flag `documents.recognized_text`)
         * @description Also for a document of no known type (status `unknown`), so that a person can copy values from it. Boxes are
         *     relative to the page image. Nothing here says what a value means. The text never travels in an event.
         */
        get: operations["getDocumentText"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/imports/broker-csv": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Import a trade list (CSV, our own neutral layout) as one broker_statement document per row (K19, flag `documents.broker_csv`)
         * @description The body is the file (`text/csv`, at most 2 MiB; another type is 415 `unsupported_content_type`, a larger one 413
         *     `file_too_large`) in layout `neutral_csv_v1`. **The layout is our own**, not a broker's: no broker export format is
         *     confirmed from a primary source, so the person reshapes the broker's export into it (broker-specific layouts are
         *     `[verify]`, not built). UTF-8 with or without a byte order mark, comma separated, a header row (any order, case
         *     and spaces ignored, no other column). Required columns: `trade_date` (YYYY-MM-DD, 2000 to 2100), `instrument`,
         *     `asset_kind` (`shares`, `government_bonds`, `bonds`, `derivatives`, `other`, `crypto`, `forex`), `currency` (3
         *     capital letters), `proceeds`, `cost` (unsigned decimals with a point, at most 8 decimals, no thousands
         *     separator). Optional: `isin` (ISO 6166 checksum), `venue`, `regulated_market` (`yes`, `no` or empty),
         *     `income_code` (`508`, `5082`, `509`). At most 5000 rows, 20 columns, 200 characters per cell; a cell a
         *     spreadsheet would run as a formula (`= + - @ | %`, tab, CR) or one with a control character is refused. Nothing is
         *     converted to euro and no gain is computed. Any problem refuses the whole file: 422 `broker_csv_invalid` with
         *     `issues` (row, column, code; never the cell's text).
         *
         *     Each row becomes a document of type `broker_statement`, status `done` at once (`pageCount` 0, no page image, no
         *     stored file) with the row's fields, and one `document.extracted` (`source: import`) is published per document,
         *     so filing-service keeps one proposal per trade. Document ids are derived from the taxpayer, the case, the file's
         *     sha256 and the row: the same file imported again into the same case makes no new document (`created` counts the
         *     new ones) and publishes the same events again with the same de-duplication ids. Decided as `document.upload` on
         *     the case (owner, or a delegate with `documents:write` and the year). With the flag off for the taxpayer (`sub`)
         *     the route answers 404 `not_found`.
         */
        post: operations["importBrokerCsv"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/imports/broker-csv/template": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The header-only template of the trade list (K19)
         * @description One line with every column name (required ones first) and no data row; no token is needed.
         */
        get: operations["brokerCsvTemplate"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Firm files, newest first
         * @description Files of the caller's firm that the caller may see. `counts` (files per status) and `folders` (year and kind with
         *     counts, for the given client and entity) come with the first page only. A portal contact must name `client`.
         *     `deleted=true` lists the bin (members only).
         */
        get: operations["listFiles"];
        put?: never;
        /**
         * Register a firm file and get a pre-signed upload URL
         * @description The record is `uploading` until `complete`. A retry with the same `Idempotency-Key` gives the same file (with a
         *     fresh URL while it waits); the same key with another body is 422 `idempotency_key_reused`. A portal contact's
         *     file is `source: portal` and `shared: true`. 422 `unsupported_content_type` (PDF, JPEG, PNG only; also a `name`
         *     whose extension is another accepted type or one that runs or renders, P08); 413 `file_too_large` (past 20 MB).
         */
        post: operations["createFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/sort-queue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The files waiting for a person to sort them (AF12), newest first
         * @description Files in status `to_sort`: they arrived without a kind and the template rules could not place them (below the
         *     confidence threshold, two kinds too close, an invoice whose direction is not known, no readable text). Each
         *     carries the rules' best guess in `data.sorting` (`docType`, `confidence`, `reason`, `fields`). `counts` has the
         *     number waiting (first page only). Behind the flags `firm.files` and `firm.document_sorting`: off, 404. Members
         *     only; portal contacts get 403 or 404.
         */
        get: operations["listSortQueue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/sort-keywords": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The keywords the firm taught for its kinds (AF12)
         * @description Firm-level keyword rules a person added from the sort queue (no model, each is one more weighted phrase of the template rules). Behind `firm.document_sorting`.
         */
        get: operations["listSortKeywords"];
        put?: never;
        /**
         * Teach the firm a keyword for a kind
         * @description A short phrase (3 to 60 characters, at most 6 words, at least one letter, no run of 6 or more digits) that the
         *     template rules then count for the kind on every later arrival. The same phrase for the same kind answers with the
         *     keyword already there. At most 200 per firm (422 `keyword_limit`); 422 `keyword_not_allowed` for a phrase that
         *     holds a number, 422 `unknown_kind`.
         */
        post: operations["addSortKeyword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/sort-keywords/{keywordId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove a keyword the firm taught */
        delete: operations["removeSortKeyword"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/sort": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A person gives a kind to a file in the sort queue, or corrects the kind the rules gave (AF12)
         * @description The file must be in status `to_sort`, or `received` with its kind given by the rules (`data.sorting.decidedBy`
         *     is `rules`); anything else is 409 `transition_not_allowed`. It becomes `received` with `kind`, and
         *     `data.sorting.decidedBy` is `person`; the rules' guess stays for the record. The decision is kept as a labelled
         *     example (ids and codes: the file, the kind chosen, the guess) and publishes `document.sorted`. With `learn` the firm
         *     also learns a keyword for the kind (see `addSortKeyword` for what is allowed). Needs `If-Match`.
         */
        post: operations["sortFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one firm file */
        get: operations["getFile"];
        put?: never;
        post?: never;
        /**
         * Move a firm file to the bin
         * @description The file leaves the folders (`deletedAt` set; `deleted=true` lists the bin). 409 `record_locked` for a booked file.
         */
        delete: operations["deleteFile"];
        options?: never;
        head?: never;
        /**
         * Move or rename a firm file
         * @description Merge patch: `clientId`, `entityId`, `year`, `kind`, `period` (move), `name` (rename), `note`, `shared`; other
         *     properties are ignored, and `clientId`, `year` and `name` cannot be removed (422 `field_required`). Moving to
         *     another client or entity is decided on the target too. Giving a `to_sort` file a kind moves it to `received`.
         *     409 `record_locked` (`file_booked`) for a booked file; 409 `transition_not_allowed` for one in the bin or not
         *     uploaded yet; 409 `file_confidential` for `shared: true` on a confidential file (V23). `docType` (TX21) says what
         *     the document is; 422 `unknown_doc_type` when the registry has no such type. Changing the type of a paper with
         *     special data to one without takes `client.special.read` too.
         */
        patch: operations["editFile"];
        trace?: never;
    };
    "/v1/files/visits": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a client's (or an entity's) documents as seen by the caller (AF11)
         * @description Sets the caller's last-visit marker for the client and entity to now. Answers the marker it replaced
         *     (`previousVisitAt`, absent for a first visit). Members only; a portal contact gets 404.
         */
        post: operations["markFilesVisited"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/client-exports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The exports of one client group, newest first (AF28) */
        get: operations["listClientExports"];
        put?: never;
        /**
         * Open an export of everything the firm holds about one client group (AF28)
         * @description Flag `firm.data_protection` (targeting key the firm; off: 404). Decided as `client.offboard` (partners) on the
         *     client group, recorded with its `clientId`. The export starts `collecting`: the BFF sends the client's records
         *     from each firm service as parts, then asks for the build. `purpose` is `export` (a client's access request) or
         *     `handover` (the hand-over package of an offboarding). Nothing about the client is stored here but ids.
         */
        post: operations["createClientExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/client-exports/{exportId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One export and its state (AF28) */
        get: operations["getClientExport"];
        put?: never;
        post?: never;
        /**
         * Give up an export still collecting (AF28)
         * @description The BFF could not collect every part. The parts are deleted and the export is `failed` (`collect_failed`). Another state is 409 `export_<status>`.
         */
        delete: operations["cancelClientExport"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/client-exports/{exportId}/parts/{part}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * One firm service's records of the client (AF28)
         * @description `part` is `practice`, `work`, `billing`, `conversation`, `vat`, `payroll`, `books` or `corporate` (else 404). The body is a JSON object as the BFF
         *     collected it: one key per record type with the record pages (`{"entities": {"items": [...]}}`) and
         *     `unavailable` (types whose module is off). At most 25 MB (413 `part_too_large`); not an object is 400. Only while
         *     `collecting` (409 `export_<status>`). Sending a part again replaces it.
         */
        put: operations["putClientExportPart"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/client-exports/{exportId}/build": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Hand a collected export to the worker (AF28)
         * @description Every part must be there (409 `parts_missing` with `missing`). The export becomes `building`; the worker zips
         *     `README.txt`, `manifest.json`, `records/<part>.json`, `records/<part>/<type>.csv` and the current version of each
         *     of the client's firm files that is not in the bin under `files/<entity or group>/<year>/`, then the export is
         *     `ready` until `expiresAt` (7 days), when the zip is deleted (`expired`). A build that cannot finish is `failed`
         *     (`build_failed`).
         */
        post: operations["buildClientExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/client-exports/{exportId}/link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A short-lived download link of a ready export (AF28)
         * @description A pre-signed GET of the zip, valid 15 minutes, saved as an attachment. Each link is a recorded decision
         *     (`client.offboard` on the client), so every download is in the firm's access log of that client. Not ready is
         *     409 `export_<status>`.
         */
        post: operations["linkClientExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firm-exports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The firm's last 20 exports, newest first (AF27) */
        get: operations["listFirmExports"];
        put?: never;
        /**
         * Start an export of every client's firm files (AF27)
         * @description Flags `firm.files` and `firm.firm_export` (targeting key the firm; either off: 404). Decided as
         *     `client.offboard` (partners; another role 403 `partner_only`) on the export as a firm record, a recorded
         *     decision. The firm is the token's; nothing is read from a body. The same permission is then decided on each client that holds files: a restricted client the
         *     partner may not see is left out and only counted (`clientsLeftOut`). The export is `queued`; the worker builds
         *     it one client at a time (`running`, `clientsDone` of `clientsTotal`), then it is `ready` until `expiresAt`
         *     (7 days), when the archive is deleted (`expired`). The archive holds `clients/<clientId>/files/<entity or
         *     group>/<year>/<id8>-<name>` (the current version of each file not in the bin, as the client export) and
         *     `manifest.json` (ids, counts, SHA-256 of each file, the export time, how many clients were left out). Over the
         *     configured size or file cap it is `failed` (`too_large`); past the configured run time `failed` (`timed_out`); a
         *     build that cannot finish is `failed` (`build_failed`). One export per firm at a time: 409 `export_running`
         *     with the running one's `exportId`.
         */
        post: operations["startFirmExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firm-exports/{exportId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One firm export and its progress (AF27)
         * @description A recorded decision (`client.offboard`); another firm's export is 404.
         */
        get: operations["getFirmExport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firm-exports/{exportId}/link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A short-lived download link of a ready firm export (AF27)
         * @description A pre-signed GET of the archive, valid 15 minutes, saved as an attachment. Any partner of the firm may ask (the
         *     starter or another); each link is a recorded decision (`client.offboard` on the export). Not ready is 409
         *     `export_<status>`.
         */
        post: operations["linkFirmExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/entity-retention": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The retention settings of a client group's entities (AF28)
         * @description Flag `firm.data_protection` (targeting key the firm; off: 404). Decided as `client.offboard` (partners) on the
         *     client group, recorded with its `clientId`. Entities without a setting are not listed: their files follow the
         *     per-kind rules (AF11).
         */
        get: operations["listEntityRetention"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/entity-retention/{entityId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the firm's own retention period and legal hold of one entity (AF28)
         * @description `keepYears` replaces the per-kind rules of AF11 for the entity's files: a file is kept until 31 December of
         *     (the later of its year and the year of `closedOn`) + `keepYears`. Without `keepYears` the kind rules stay.
         *     `legalHold` keeps every file of the entity (the bin purge archives instead of deleting, a deletion run is
         *     refused). The periods are the firm's; none is coded. `If-Match` (optional) is compared with `version`: stale is
         *     409 `record_changed`. An entity another client group holds is 404. Decided as `client.offboard` on the client.
         */
        put: operations["putEntityRetention"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/entity-retention/{entityId}/erasures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The deletion runs of one entity, newest first (AF28) */
        get: operations["listEntityErasures"];
        put?: never;
        /**
         * Dry run or delete the files of one entity whose retention has ended (AF28)
         * @description `dryRun` (default true) lists what would go and changes nothing (200 `EntityErasurePlan`). `dryRun: false`
         *     deletes every due file's bytes (all versions) from the object store and marks its row erased (name and note
         *     blanked, versions, bank statement and history dropped; the file is 404 from then on), then stores one run with
         *     ids and counts (201 `EntityErasure`). A file on hold is never due: it is counted in `kept`. Refused with 409 `legal_hold`, `open_files` (a file still uploading or to
         *     sort; `blockers` lists all) or `nothing_due`. Open work in work-service is checked by the BFF before it calls.
         *     Decided as `client.offboard` (partners) on the client group, recorded with its `clientId`.
         */
        post: operations["runEntityErasure"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Take a firm file out of the bin (AF11)
         * @description The file keeps its status, visibility and place. 409 `transition_not_allowed` for a file that is not in the bin.
         */
        post: operations["restoreFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/confidential": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a firm file confidential (V23, no tipping-off)
         * @description A confidential file never reaches a portal contact (read, content, history, list and its counts: 404 and left
         *     out, even the contact's own upload) and is left out of the client export (AF28); the firm's own export (AF27)
         *     keeps it. Marking also unshares it (`shared: false`); taking the mark away does not share it again, and sharing a
         *     confidential file is 409 `file_confidential`. `reason`: `firm` (a member's mark, default) or `aml_evidence` (the
         *     file is attached to an anti-money-laundering file; the BFF sets it before it adds the reference, and it is never
         *     lowered back to `firm`). Idempotent: `If-Match` is optional and checked when given. Any status, the bin and a
         *     booked file included. `aml_evidence` also puts the file on hold (V43): neither the bin purge nor a deletion run
         *     deletes it until compliance-service releases it (`compliance.aml.evidence_released.v1`), which deletes it or, when
         *     it was only taken off a draft, turns the mark into `firm`. The hold is provisional
         *     until compliance-service confirms that an AML file references the file: asked an hour or more after the mark, and
         *     until it answers the file stays held; without a reference only the hold ends. Members only; a portal contact gets 404.
         */
        post: operations["markFileConfidential"];
        /**
         * Take a member's confidential mark away (V23)
         * @description The file stays unshared. 409 `confidential_evidence` for a file attached to an AML file (`confidentialReason`
         *     `aml_evidence`): it stays confidential. A file that is not confidential is answered as it is. Members only; a
         *     portal contact gets 404.
         */
        delete: operations["unmarkFileConfidential"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The versions of a firm file, the current one first (AF11) */
        get: operations["listFileVersions"];
        put?: never;
        /**
         * Register the next version of a firm file and get a pre-signed upload URL (AF11)
         * @description The file keeps showing its current version until `complete`. Same type and size limits as a first upload (PDF, JPEG,
         *     PNG, 20 MB). A second call before `complete` replaces the first attempt. 409 `record_locked` for a booked file,
         *     409 `transition_not_allowed` for one in the bin or not uploaded yet.
         */
        post: operations["createFileVersion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/versions/{number}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check the uploaded bytes of a new version; the file then holds them (AF11)
         * @description Same checks as `complete` of a first upload (malware scan, magic bytes, content, page count). A refused version changes nothing.
         */
        post: operations["completeFileVersion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/versions/{number}/content": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The stored bytes of one version (attachment, `Cache-Control private, no-store`) (AF11) */
        get: operations["fileVersionContent"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check the uploaded bytes of a firm file (idempotent)
         * @description `to_sort` without a kind, else `received`; a file for a request item publishes `document.received`. Calling it
         *     again returns the file as it is. 422 (the file becomes `rejected` and its object is deleted): `size_mismatch`,
         *     `unsupported_file_type`, `unreadable_file`, `too_many_pages`, and (P08) `malware_detected`, `polyglot_file`,
         *     `active_content` (as for documents); 413 `file_too_large` (the stored object is past the limit, rejected
         *     unread); again on a rejected file repeats the reason. 503 `malware_scan_unavailable`: the malware scan gave no
         *     verdict, nothing was read, the file stays `uploading`; call complete again shortly.
         */
        post: operations["completeFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sort, check, book, reopen, or mark a firm file unreadable or not needed
         * @description `to` is one of the file's `actions`: `received` (from `to_sort`, needs a kind: 422 `kind_required`; from
         *     `reviewed`, `unreadable` or `not_needed`), `reviewed`, `booked` (locks the file), `unreadable` (`input.comment`
         *     becomes the history note), `not_needed`. A move the state machine does not allow is 409
         *     `transition_not_allowed`.
         */
        post: operations["transitionFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Changes of one firm file, newest first */
        get: operations["fileHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/content": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The stored bytes of a firm file (attachment, `Cache-Control private, no-store`)
         * @description TX21: a paper with special data (`data.special`: health, offences) opens for a member only with `?show=special`
         *     (without it 428 `special_data_confirmation_required`) and the permission `client.special.read`; that decision is
         *     recorded for this file.
         */
        get: operations["fileContent"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/statement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The normalised bank statement of a firm file (AF41, flag `firm.bank_import`)
         * @description A firm file of kind `bank_statements` uploaded as camt.053 or camt.052 (XML) or MT940 (text) is read at `complete` into one
         *     statement model per statement in the file; each reconciles (opening balance plus the signed transactions equals
         *     the closing balance) or the whole file is refused. Money is a decimal string, never a float; nothing is converted.
         *     `Cache-Control: private, no-store`. 404 while the flag is off for the firm, for a portal contact, for a file that
         *     holds no statement (a PDF, another kind) and for one in the bin.
         */
        get: operations["fileStatement"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/files/{fileId}/statement/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The bank statement of a firm file as CSV for a bookkeeping program (AF41, flag `firm.bookkeeping_bridges`)
         * @description Layout `taxfiller.bank-statement.v1` (header `X-Export-Layout`), our own: no vendor format is documented with a
         *     source. Columns: `rowType` (`opening`, `transaction`, `closing`), `statement` (1-based number in the file),
         *     `statementId`, `iban`, `currency`, `date` (period start, booking date, period end), `valueDate`, `amount`
         *     (unsigned decimal string, point), `direction` (`C` credit, `D` debit; for a balance, the side it is on),
         *     `counterpartyName`, `counterpartyIban`, `reference`. Opening plus the signed transactions equals closing, per
         *     statement. RFC 4180, UTF-8, CRLF; a formula-looking text cell starts with `'`. Needs `firm.bank_import` too; 404
         *     wherever `GET /v1/files/{fileId}/statement` is 404 and for a portal contact. `Cache-Control: private, no-store`.
         */
        get: operations["exportFileStatement"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bookkeeping/files-index": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A client's firm documents index as CSV for a bookkeeping program (AF41, flag `firm.bookkeeping_bridges`)
         * @description Layout `taxfiller.file-index.v1` (header `X-Export-Layout`), our own. One row per stored firm file of the client
         *     (not in the bin, not rejected, not still uploading), oldest year first: `fileId`, `entityId`, `year`, `period`,
         *     `kind`, `status`, `docStatus`, `source`, `name`, `contentType`, `size`, `pageCount`, `uploadedAt`, `contentPath`
         *     (the file's `/content` route). Metadata only: never a note or the content. 422 `index_too_large` past 10,000 rows
         *     (narrow by `year` or `entity`). Decided on the client like the file list (restricted clients included); 404 for a
         *     portal contact. `Cache-Control: private, no-store`.
         */
        get: operations["exportFilesIndex"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bookkeeping/saft-readiness": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Which NRA SAF-T phase applies to an entity and its first monthly period (AF41, flag `firm.bookkeeping_bridges`)
         * @description Matches the facts in the request against the SAF-T roll-out table of the service's country for the edition year
         *     of `asOf` (default today; the latest table not after it). Phases are checked in order, the first match wins:
         *     `phase_found` with the phase; `facts_missing` when a phase could apply but the facts do not settle it (`missing`
         *     names them, `couldBe` the phase); `undetermined` otherwise, with what the sources say (`candidates`) and the
         *     latest first period any source gives (`noLaterThan`). Every date not confirmed by two sources has `verify: true`;
         *     engineering reference, not legal advice. The amounts are decimal strings in the table's currency (`currency`,
         *     422 `currency_mismatch` otherwise; nothing is converted). 422 `saft_table_missing` when no table covers `asOf`.
         *     Nothing is stored. Decided on the client (`client.read`, recorded); 404 for a portal contact.
         */
        post: operations["checkSaftReadiness"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bookkeeping/account-mapping": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The account mapping of a client group or one of its entities (AF41, flag `firm.journal_import`)
         * @description The rows `sourceAccount` (the client's account as the journal file names it) to `targetAccount` (the firm's), with
         *     an optional label. Version 0 and no rows when none is set. `ETag` is the version. Decided as `client.read` on the
         *     client (recorded); a restricted client and a portal contact are 404. `Cache-Control: private, no-store`.
         */
        get: operations["getAccountMapping"];
        /**
         * Replace the account mapping of a client group or one of its entities (AF41, flag `firm.journal_import`)
         * @description Replaces every row as a whole (rows not listed are dropped). Account codes are opaque: letters, digits, dot, dash
         *     and slash, starting with a letter or digit, at most 32 (400 `invalid_account`); each source account once (400
         *     `duplicate_source_account`); a label at most 100 characters without control characters (400 `invalid_label`); at
         *     most 2000 rows. No chart of accounts is shipped and no target nomenclature assumed (the NRA SAF-T account
         *     nomenclature is `[verify]`). A first mapping needs no `If-Match` (or `"0"`, the empty mapping's `ETag`); changing
         *     one does (428 `if_match_required`),
         *     and a stale version is 409 `record_changed` with `currentVersion`. A preview made with an earlier version can no
         *     longer be confirmed (`mapping_changed`). Decided as `job.write` on the client (recorded).
         */
        put: operations["putAccountMapping"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bookkeeping/journal-imports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The journal imports of a client group or one of its entities, newest first (AF41, flag `firm.journal_import`)
         * @description Previews past their expiry are left out. Decided as `client.read` on the client (recorded).
         */
        get: operations["listJournalImports"];
        put?: never;
        /**
         * Read a journal CSV and store it as a preview (AF41, flag `firm.journal_import`)
         * @description The body is the file (`text/csv`, at most 5 MiB; another type is 415 `unsupported_content_type`, a larger one 413
         *     `file_too_large`) in layout `taxfiller.journal.v1`: UTF-8 with or without a byte order mark, a header row (any
         *     order, case and spaces ignored, no other column), comma or semicolon (read from the header line). Columns:
         *     `entry_date` (YYYY-MM-DD, 2000 to 2100), `document_number` (at most 64), `debit_account`, `credit_account`
         *     (account codes as in the mapping, different from each other), `amount` (unsigned decimal, point, at most 2
         *     decimals, above zero), `currency` (3 capital letters, one per file), optional `counterparty_eik` (9 or 13 digits
         *     with a valid EIK/BULSTAT checksum) and `description` (at most 200). At most 20,000 rows; a cell a spreadsheet would
         *     run as a formula (`= + - @ | %`) or one with a control character is refused; nothing is converted. Any problem
         *     refuses the whole file: 422 `journal_invalid` with `issues` (row, column, code; never the cell's text). A file
         *     byte-identical (sha256) to an import already confirmed for the same client and entity is 409 `already_imported`.
         *     The current mapping is applied: the answer lists `unmappedAccounts` and the `mappingVersion` used. Nothing is
         *     booked until `confirm`; the preview expires at `expiresAt` (7 days). Decided as `job.write` on the client.
         */
        post: operations["previewJournalImport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bookkeeping/journal-imports/{importId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One journal import (AF41, flag `firm.journal_import`)
         * @description Decided as `client.read` on the import's client (recorded). An expired preview, another firm's import and a restricted client's are 404.
         */
        get: operations["getJournalImport"];
        put?: never;
        post?: never;
        /**
         * Delete a journal import preview (AF41, flag `firm.journal_import`)
         * @description Only a `preview` may be deleted; a confirmed import never changes (409 `import_confirmed`). Decided as `job.write` on the client.
         */
        delete: operations["deleteJournalImport"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bookkeeping/journal-imports/{importId}/lines": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The lines of a journal import in file order (AF41, flag `firm.journal_import`)
         * @description The source accounts as listed and, once confirmed, the mapped ones (`debitTarget`, `creditTarget`; null in a
         *     preview). Amounts are decimal strings. `limit` 1 to 500 (default 100). Decided as `client.read` on the client.
         */
        get: operations["listJournalImportLines"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bookkeeping/journal-imports/{importId}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Book a journal import preview with the account mapping (AF41, flag `firm.journal_import`)
         * @description Stores every line with its source and mapped accounts and makes the import `confirmed`; from then on it never
         *     changes. 409 `mapping_changed` (with `mappingVersion`) when the mapping is not the version the preview was made
         *     with (make a new preview), `mapping_incomplete` (with `unmappedAccounts`) while an account has no mapping,
         *     `already_confirmed`, or `already_imported` when the same file was confirmed for the client and entity meanwhile.
         *     An expired preview is 404. Decided as `job.write` on the client (recorded).
         */
        post: operations["confirmJournalImport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/internal/firm-files": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * File an e-mail attachment in a firm's document store (conversation-service only)
         * @description AF14a, flag `firm.files` (404 while it is off for the firm). conversation-service files each attachment of a firm's
         *     incoming mail. Only a client-credentials token with the scope `files:ingest` (aud document-service) is answered; a
         *     person's token and any other service's token get 403. The firm is `firmId`, since the token names none. The body is the
         *     file's bytes with its own `Content-Type` (PDF, JPEG or PNG; 422 `unsupported_content_type` otherwise, 413 past 20 MB);
         *     the name is in `X-File-Name`, percent-encoded UTF-8 (never in a URL). The file is checked like any firm file (size,
         *     malware scan, magic bytes, page count; 503 `malware_scan_unavailable` while the scan has no verdict: send it again).
         *     It arrives `to_sort`, `source: email`, internal (not shared), with the client and entity when the sender was
         *     matched to one, with none otherwise (members only see it, it is not in the search yet). `Idempotency-Key` is made by
         *     the caller per message and part: a repeat answers 200 with the same file and stores nothing; the same key with another
         *     file is 422 `idempotency_key_reused`. A person files it later with `PATCH /v1/files/{fileId}`.
         */
        post: operations["ingestFirmFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/internal/firm-files/{fileId}/file": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Give an ingested e-mail attachment its client (conversation-service only)
         * @description AF14a, flag `firm.files`. The thread of an e-mail was filed to a client group: the files conversation-service ingested
         *     for it follow (client and entity set, one history line, the search feed told). Same token as the ingest route (scope
         *     `files:ingest`, aud document-service). Only a file this service ingested (`source: email`) that has no client, or
         *     already has this one, moves: another client is 409 `client_set`; any other file is 404. A repeat changes nothing.
         */
        post: operations["placeIngestedFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health/live": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness */
        get: operations["live"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Readiness */
        get: operations["ready"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's documents with short-lived download links, for "export my data" (M14)
         * @description One entry per document of the caller: ids, case and tax year, status, type, page count, size,
         *     content type, times, and a pre-signed GET link to the stored original (valid
         *     `downloadExpiresInSeconds`, 15 minutes by default, bound to that one object, saved as an
         *     attachment). Documents that have no stored object (`awaiting_upload`, `rejected`) have `null` links.
         *     The bytes are never inline. V49: with each document come the recognised text, a link to each stored page image
         *     and every extraction kept, confirmed or not (what the person confirmed is in filing-service's export).
         *     These three are filled in for about 8 seconds and up to 20 MB, in the order of upload; past that a document
         *     names the parts it lacks in `leftOut` and `complete` is false. Every document and the link to its original
         *     are always listed. `Cache-Control: no-store`: the links are secrets until they expire.
         *     Only a count is logged.
         */
        get: operations["exportMyDocuments"];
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
         * The lifecycle of the record type this service owns, the firm file (AF52)
         * @description The firm file (`type: file`) with its statuses (`uploading`, where a file starts, first; `terminal` when no move
         *     leaves it; an e-mail attachment, AF14a, is created at `to_sort`) and its moves as the service enforces them: the
         *     member moves of `/v1/files/{id}/transitions` and the moves the service makes itself, the latter with
         *     `automatic` naming what makes them (`upload.checked`: `complete` checked the bytes; `sorting.rules`: the
         *     template rules placed a file that came without a kind, AF12). Read from the code, the same for every firm and
         *     not behind a flag. Any member of the active firm may read it (`firm.read`, decided on the token `sub` and
         *     recorded); a portal contact or a token without a firm gets 403 `permission_missing`. The BFF's Workflows page
         *     reads it instead of keeping its own list.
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
    "/v1/document-types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The registry of document types of the country (TX05)
         * @description What every document type is, for people and firms: title and short help in Bulgarian and English, group,
         *     what it is used for, how sensitive it is, how long it is kept, the firm-file kinds (folders) it lands in, the
         *     services and form appendices it feeds, and what the product does with it today (`state`). Reference data of
         *     the country (`registry/<CC>/v<N>.yaml`), the same for every caller, not tied to a tax year; the documents of
         *     a person's yearly return stay in the rule pack. Anyone signed in may read it: a taxpayer, a firm member, a
         *     portal contact. Engineering reference, not legal advice: `verify: true` marks a type whose form number,
         *     title or fields, and a retention whose period, still wait for a primary source. Behind the flag
         *     `documents.type_registry` (key: the active firm, else the token `sub`): off, or in a country without a
         *     registry, 404 `not_found`. An unknown `group` or `kind` is 400 `validation_failed`.
         */
        get: operations["listDocumentTypes"];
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
        DocumentTypesPage: {
            /** @example BG */
            country: string;
            /** @description Version of the registry file */
            version: number;
            /** @description The groups in display order */
            groups: components["schemas"]["DocumentTypeGroup"][];
            items: components["schemas"]["DocumentTypeInfo"][];
        };
        DocumentTypeGroup: {
            /** @example purchases_sales */
            key: string;
            title: components["schemas"]["DocumentTypeText"];
        };
        DocumentTypeText: {
            bg: string;
            en: string;
        };
        DocumentTypeInfo: {
            /**
             * @description Stable key; never renamed
             * @example credit_note
             */
            docType: string;
            title: components["schemas"]["DocumentTypeText"];
            help: components["schemas"]["DocumentTypeText"];
            /** @description A `key` of `groups` */
            group: string;
            /**
             * @description `data`: its values feed a computation, a ledger or a record; `evidence`: kept, never computed from
             * @enum {string}
             */
            use: "data" | "evidence";
            /**
             * @description `third_party`: also other people's data; `special`: health or criminal data, show and read the minimum
             * @enum {string}
             */
            sensitivity: "business" | "personal" | "third_party" | "special";
            retention: components["schemas"]["DocumentTypeRetention"];
            /** @description The firm-file kinds it can land in, the usual one first */
            kinds: components["schemas"]["FileKind"][];
            feeds: components["schemas"]["DocumentTypeFeeds"];
            /**
             * @description `scanned`: a template reads its fields; `typed`: a person types it; `sorted`: the firm sorter recognises it; `listed`: known by name only
             * @enum {string}
             */
            state: "scanned" | "typed" | "sorted" | "listed";
            /** @description Form number, title or fields are common practice, not read in an official form */
            verify: boolean;
            /** @description Other keys of the same document (the sorter's `payroll_sheet` is `payroll`) */
            aliases: string[];
        };
        DocumentTypeRetention: {
            /** @description Full calendar years after the end of the document's year; null when no period is modelled */
            years: number | null;
            /** @description The period is not read in the act */
            verify: boolean;
            /**
             * @example [
             *       "DOPK-38-1-3"
             *     ]
             */
            basis: string[];
        };
        DocumentTypeFeeds: {
            /** @description Keys of the service catalogue */
            services: string[];
            /** @description Form and appendix of the yearly return */
            forms: string[];
        };
        RecordKindsPage: {
            kinds: components["schemas"]["RecordKindLifecycle"][];
        };
        /** @description One record type's lifecycle (AF52, the shape of every firm service) */
        RecordKindLifecycle: {
            /**
             * @description The record `type` on the wire
             * @example file
             */
            type: string;
            /** @example uploading */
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
            /** @example book */
            key: string;
            from: string[];
            to: string;
            /**
             * @description The catalogue key the move needs
             * @example job.write
             */
            permission: string;
            /** @description The input fields the move asks for */
            input: string[];
            /**
             * @description Set when only the service makes the move, naming what makes it; a member is never offered it
             * @example upload.checked
             */
            automatic?: string;
        };
        VersionInfo: {
            /** @example document-service */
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
        /**
         * @description Why the permission check refused: the closed list `denyReasons` of contracts/permissions/catalogue.yaml
         *     (`pnpm contracts:check` keeps this enum equal to it). `not_found` is answered 404 with the
         *     record's own code (such as `case_not_found`); every other reason is a 403 with the reason as `code`.
         * @enum {string}
         */
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch" | "filer_not_authorised";
        /** @description A 403 from the permission check */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
        };
        DocumentExport: {
            /** @description False when a document has parts in `leftOut` (a very large account) */
            complete: boolean;
            documents: {
                /** Format: uuid */
                documentId: string;
                caseId: string;
                taxYear: number;
                status: string;
                docType?: string | null;
                pageCount?: number | null;
                size: number;
                contentType: string;
                createdAt: string;
                updatedAt: string;
                /** @description Pre-signed GET link; it expires after downloadExpiresInSeconds */
                downloadUrl?: string | null;
                downloadExpiresInSeconds?: number | null;
                /** @description The text the scan read; null when none is kept (not scanned, a medical paper) or when left out */
                recognisedText: components["schemas"]["DocumentText"] | null;
                /** @description The page images the scan kept (straightened photos); empty for a PDF with a text layer, whose pages are those of the original */
                pages: components["schemas"]["ExportedPage"][];
                /** @description Every extraction kept, oldest first */
                extractedValues: components["schemas"]["ExportedExtraction"][];
                /** @description Parts that exist or may exist but did not fit; empty for a complete document */
                leftOut: ("recognisedText" | "pages" | "extractedValues")[];
            }[];
        };
        ExportedPage: {
            /** @description Zero-based */
            page: number;
            /** @description Pre-signed GET link to the page image (PNG), like `downloadUrl` */
            imageUrl: string;
            downloadExpiresInSeconds: number;
        };
        ExportedExtraction: {
            version: number;
            /** @description The extraction the app shows; the others are earlier ones */
            current: boolean;
            docType: string | null;
            fields: {
                key: string;
                /** @description As the scan read it; null when nothing was read */
                value: unknown;
                confidence: number | null;
                page: number | null;
            }[];
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /** @description Stable. Includes unauthenticated, invalid_token, permission_missing and grant_year_mismatch (deny reasons: a delegate outside its grant asks to upload; see DenyReason), document_not_found, page_not_found, validation_failed, unsupported_content_type, file_too_large, upload_missing, size_mismatch, unsupported_file_type, unreadable_file, too_many_pages, malware_detected, polyglot_file, active_content, malware_scan_unavailable, queue_unavailable, key_unavailable (AC09), not_found, method_not_allowed, http_error, internal_error; for firm files also if_match_required, record_changed, record_locked, transition_not_allowed, kind_required, field_required, idempotency_key_reused, invalid_idempotency_key, invalid_cursor; jurisdiction_not_supported (CY01: reserved for a `country` no scanner serves, CY14; not returned yet). */
            code: string;
            detail?: string;
            requestId?: string;
            errors?: {
                field?: string;
                code?: string;
            }[];
        };
        Ready: {
            /** @enum {string} */
            status: "up" | "down";
            /** @description database, storage, nats, each up or down */
            checks: {
                [key: string]: "up" | "down";
            };
        };
        /**
         * @description ISO 3166-1 alpha-2 country of the tax return (CY01). Optional while Bulgaria is the only country: absent means BG, and every service treats it so.
         * @default BG
         * @example BG
         */
        Country: string;
        /** @enum {string} */
        Status: "awaiting_upload" | "uploaded" | "queued" | "reading" | "done" | "needs_review" | "unknown" | "failed" | "rejected";
        CreateDocument: {
            caseId: string;
            taxYear: number;
            country?: components["schemas"]["Country"];
            typeHint?: string;
            /**
             * @description One of `application/pdf`, `image/jpeg`, `image/png`. The schema accepts any string (1-100
             *     characters) and the service answers 400 `unsupported_content_type` for anything else.
             */
            contentType: string;
            /**
             * @description Bytes. Must be between 1 and 20971520 (20 MB), else `file_too_large` (400 for 0, 413 above; the
             *     service itself answers these, the schema bounds are documentation of its limits). 20971520 is the
             *     default of the service's `UPLOAD_MAX_BYTES` and the ceiling this contract promises.
             */
            size: number;
            filename: string;
        };
        UploadTicket: {
            /** Format: uuid */
            documentId: string;
            /**
             * Format: uri
             * @description Pre-signed PUT URL
             */
            uploadUrl: string;
            /** @constant */
            method: "PUT";
            /** @description Headers the PUT must send exactly (Content-Type) */
            headers: {
                [key: string]: string;
            };
            /** @constant */
            expiresInSeconds: 600;
        };
        DocumentText: {
            /** Format: uuid */
            documentId: string;
            /** @description Version of this shape */
            version: number;
            /** @enum {string} */
            source: "ocr" | "text_layer";
            /** @description Every line read, page by page, top to bottom */
            lines: components["schemas"]["TextLine"][];
            /** @description The values recognised in the lines, in reading order */
            found: components["schemas"]["FoundValue"][];
        };
        TextLine: {
            /** @description Zero-based */
            page: number;
            text: string;
            confidence: number;
            /** @description x0, y0, x1, y1 relative to the page image (0 to 1) */
            bbox: number[];
        };
        FoundValue: {
            /** @description `amount`, `date`, `iban`, or an identifier type of the country (`egn`, `eik`, `personal_id`) */
            kind: string;
            /** @description Normalised: an amount as decimal text, a date as YYYY-MM-DD */
            value: string;
            /** @description The words left of the value or right above it; empty when there are none */
            label: string;
            confidence: number;
            page: number;
            bbox: number[] | null;
        };
        Document: {
            /** Format: uuid */
            documentId: string;
            caseId: string;
            taxYear: number;
            country?: components["schemas"]["Country"];
            status: components["schemas"]["Status"];
            docType?: string | null;
            typeHint?: string | null;
            pageCount?: number | null;
            failureReason?: string | null;
            templateSetVersion?: string | null;
            /** Format: date-time */
            createdAt?: string;
            /** Format: date-time */
            updatedAt?: string;
            /** @description Scan tries; a document stuck in queued/reading for 2 minutes is re-queued, and fails with processing_timeout after the third. */
            attempts?: number;
            /** @description Only with fields */
            layout?: string | null;
            /** @description Present when status is done or needs_review. Proposals, never confirmed. */
            fields?: components["schemas"]["Field"][];
            missingRequired?: string[];
            checks?: components["schemas"]["Check"][];
        };
        /** @description One template check over the extracted fields (document-service `CheckOutcome.to_dict`) */
        Check: {
            name: string;
            /** @enum {string} */
            status: "passed" | "failed" | "skipped";
            /** @description Keys of the fields the check reads */
            fields: string[];
            /** @enum {string} */
            on_fail: "flag" | "reject";
            /** @description The left side as a decimal, when the check ran */
            left?: string | null;
            right?: string | null;
            /** @description Why it was skipped; empty otherwise */
            message: string;
        };
        /** @description The outcome of one check on a field the check reads; skipped checks leave no entry */
        FieldCheck: {
            name: string;
            /** @enum {string} */
            status: "passed" | "failed";
        };
        /**
         * @description Why a record no longer changes. Open list; the client shows an unknown code with a generic text.
         * @enum {string}
         */
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked";
        /** @description A 409 of the record pattern */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed";
            lockReason?: components["schemas"]["LockReason"];
            /** @description With `record_changed` */
            currentVersion?: number;
        };
        /** @description The record's state. `key` is an open enum per record type; `label` comes from the BFF copy catalogue (services send the key only and leave `label` out). */
        RecordStatus: {
            /** @example received */
            key: string;
            /** @example Received */
            label?: string;
            /** @enum {string} */
            tone: "neutral" | "info" | "success" | "warning" | "danger";
        };
        /** @description Something this caller may do to the record now. The server decides; the client never hard-codes guards. */
        Action: {
            /** @example book */
            key: string;
            /** @description Added by the BFF */
            label?: string;
            /** @enum {string} */
            kind: "transition" | "edit" | "delete" | "command";
            /** @description Target status key of a transition */
            to?: string;
            /** @description Fields the action asks for (`comment`) */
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
            /** @example file */
            type: string;
            version: number;
            /** Format: uuid */
            firmId: string;
            data: Record<string, unknown>;
            status: components["schemas"]["RecordStatus"];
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
        /** @description One change. Field values are not repeated here; `changes` names the fields. */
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
        FileStatement: {
            /** Format: uuid */
            fileId: string;
            /** Format: date-time */
            importedAt: string;
            /** @enum {string} */
            format: "camt.053" | "camt.052" | "mt940";
            /** @example 1 */
            parserVersion: string;
            /** @description camt.052 only: entries of the report that were not booked (pending) and left out; they arrive booked in the end-of-day camt.053 */
            skippedPending?: number;
            statements: components["schemas"]["BankStatement"][];
        };
        BankStatement: {
            /** @description The bank's statement id or reference, if the file has one */
            statementId?: string;
            /** @description The account, checksum-valid IBAN */
            iban: string;
            currency: string;
            /** Format: date */
            periodFrom: string;
            /** Format: date */
            periodTo: string;
            /**
             * @description Decimal string, negative for a debit balance
             * @example 1250.40
             */
            openingBalance: string;
            /**
             * @description Decimal string; opening plus the transactions
             * @example 1190.15
             */
            closingBalance: string;
            transactions: components["schemas"]["BankTransaction"][];
        };
        BankTransaction: {
            /** Format: date */
            bookingDate: string;
            /** Format: date */
            valueDate?: string;
            /**
             * @description Decimal string, credit positive, debit negative
             * @example -60.25
             */
            amount: string;
            currency: string;
            counterpartyName?: string;
            /** @description Only when checksum-valid */
            counterpartyIban?: string;
            reference?: string;
            /** @description Stable key of a booked entry on an account: the same entry has the same key in a camt.052 report and in the camt.053 of that day, so a later import can be matched to an earlier one. Not unique inside a file. */
            entryKey?: string;
        };
        SaftReadinessRequest: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string;
            /**
             * @description Accounting Act (art. 19) class at the phase's cut-off date
             * @enum {string}
             */
            sizeClass: "micro" | "small" | "medium" | "large";
            vatRegistered?: boolean;
            /**
             * @description Decimal string in `currency`, at the cut-off
             * @example 1250000.00
             */
            netSalesRevenue?: string;
            /**
             * @description Decimal string in `currency`: taxes and social security contributions, at the cut-off
             * @example 82000.00
             */
            taxesAndContributions?: string;
            /** @description Currency of the amounts; must be the table's (BGN in the 2026 table) */
            currency?: string;
            /**
             * Format: date
             * @description Which edition of the table (default: today)
             */
            asOf?: string;
        };
        SaftPhase: {
            /** @example wave_1 */
            key: string;
            /** @description By language: bg, en */
            title: {
                [key: string]: string;
            };
            /**
             * @description First monthly reporting period
             * @example 2026-01
             */
            firstPeriod: string;
            /** @description Not confirmed by two sources; check on nra.bg before relying on it */
            verify: boolean;
            /**
             * Format: date
             * @description The date the size class and figures are taken at
             */
            cutOff?: string;
            sources: string[];
        };
        SaftCandidate: {
            /** @example 2029-01 */
            firstPeriod: string;
            /** @description What the source says, by language */
            says: {
                [key: string]: string;
            };
            /** Format: uri */
            source: string;
            /** @constant */
            verify: true;
        };
        SaftReadiness: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string | null;
            /** Format: date */
            asOf: string;
            /**
             * @description Country and edition year of the table
             * @example BG-2026
             */
            table: string;
            /**
             * @description Currency of the table's thresholds
             * @example BGN
             */
            currency: string;
            /** @enum {string} */
            status: "phase_found" | "facts_missing" | "undetermined";
            phase?: components["schemas"]["SaftPhase"];
            missing?: ("vatRegistered" | "netSalesRevenue" | "taxesAndContributions")[];
            couldBe?: components["schemas"]["SaftPhase"];
            /**
             * @description Undetermined: the latest first period any source gives
             * @example 2030-01
             */
            noLaterThan?: string;
            verify?: boolean;
            candidates?: components["schemas"]["SaftCandidate"][];
        };
        /**
         * @description An account code, opaque (the firm's or the client's own plan; no nomenclature is assumed)
         * @example 411
         */
        AccountCode: string;
        AccountMappingRow: {
            sourceAccount: components["schemas"]["AccountCode"];
            targetAccount: components["schemas"]["AccountCode"];
            label?: string | null;
        };
        AccountMappingPut: {
            rows: components["schemas"]["AccountMappingRow"][];
        };
        AccountMapping: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string | null;
            /** @description 0 while no mapping is set */
            version: number;
            rows: components["schemas"]["AccountMappingRow"][];
            /** Format: date-time */
            updatedAt: string | null;
        };
        MoneyTotal: {
            currency: string;
            /**
             * @description Decimal string, never a JSON number
             * @example 2481.25
             */
            amount: string;
        };
        JournalImport: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string | null;
            /** @enum {string} */
            status: "preview" | "confirmed";
            /** @example taxfiller.journal.v1 */
            layout: string;
            /** @description Of the file's bytes; a confirmed file is not imported again */
            sha256: string;
            size: number;
            lineCount: number;
            /** @description Distinct accounts the lines name */
            accountCount: number;
            /** @description Sum of the amounts per currency (one currency per file) */
            totals: components["schemas"]["MoneyTotal"][];
            /** Format: date */
            dateFrom: string;
            /** Format: date */
            dateTo: string;
            /** @description Source accounts without a mapping when the preview was made */
            unmappedAccounts: components["schemas"]["AccountCode"][];
            /** @description The mapping version the preview was made with; null when there was none */
            mappingVersion: number | null;
            /** Format: date-time */
            createdAt: string;
            /**
             * Format: date-time
             * @description A preview's expiry; null once confirmed
             */
            expiresAt: string | null;
            /** Format: date-time */
            confirmedAt: string | null;
        };
        JournalImportPage: {
            items: components["schemas"]["JournalImport"][];
            nextCursor: string | null;
        };
        JournalLine: {
            line: number;
            /** @description The line of the record in the file (1 is the header) */
            row: number;
            /** Format: date */
            entryDate: string;
            documentNumber: string;
            debitAccount: components["schemas"]["AccountCode"];
            creditAccount: components["schemas"]["AccountCode"];
            /** @description The mapped account once confirmed */
            debitTarget: string | null;
            /** @description The mapped account once confirmed */
            creditTarget: string | null;
            /** @example 1200.50 */
            amount: string;
            currency: string;
            counterpartyEik: string | null;
            description: string | null;
        };
        JournalLinePage: {
            items: components["schemas"]["JournalLine"][];
            nextCursor: string | null;
        };
        BrokerImport: {
            /** @constant */
            layout: "neutral_csv_v1";
            /** @constant */
            docType: "broker_statement";
            /** @description Rows in the file, one document each */
            count: number;
            /** @description Documents new with this import (0 for a file imported before) */
            created: number;
            documents: {
                /** Format: uuid */
                documentId: string;
                /** @description The file line of the trade (1 is the header) */
                row: number;
            }[];
        };
        BrokerCsvInvalidProblem: components["schemas"]["Problem"] & {
            /** @constant */
            code?: "broker_csv_invalid";
            issues: {
                /** @description The file line (1 is the header, 0 the whole file) */
                row: number;
                /** @description The column name, or empty */
                column: string;
                /** @description file_too_large, encoding_not_utf8, binary_content, empty_file, malformed_csv, no_rows, too_many_rows, too_many_columns, unknown_column, duplicate_column, missing_column, wrong_cell_count, required, too_long, formula_or_control_character, invalid_date, date_out_of_range, invalid_amount, invalid_currency, invalid_choice, invalid_isin */
                code: string;
            }[];
        };
        JournalIssue: {
            /** @description The file line (1 is the header, 0 the whole file) */
            row: number;
            /** @description The column name, or empty */
            column: string;
            /** @description file_too_large, encoding_not_utf8, binary_content, empty_file, unknown_delimiter, ambiguous_delimiter, malformed_csv, no_rows, too_many_rows, too_many_columns, unknown_column, duplicate_column, missing_column, wrong_cell_count, required, too_long, formula_or_control_character, invalid_date, date_out_of_range, invalid_account, same_account, invalid_amount, zero_amount, invalid_currency, mixed_currencies, invalid_eik */
            code: string;
        };
        JournalInvalidProblem: components["schemas"]["Problem"] & {
            /** @constant */
            code?: "journal_invalid";
            issues: components["schemas"]["JournalIssue"][];
        };
        JournalConfirmProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "mapping_changed" | "mapping_incomplete" | "already_confirmed" | "already_imported";
            /** @description With `mapping_changed`: the current version (0 when none) */
            mappingVersion?: number;
            /** @description With `mapping_incomplete` */
            unmappedAccounts?: components["schemas"]["AccountCode"][];
        };
        /**
         * @description The kind of a firm file, its folder under the year
         * @enum {string}
         */
        FileKind: "sales_invoices" | "purchase_invoices" | "bank_statements" | "payroll" | "contracts" | "nra_letters" | "filings" | "other";
        FileCreate: {
            /**
             * Format: uuid
             * @description The client group
             */
            clientId: string;
            /**
             * Format: uuid
             * @description The company or person of the group
             */
            entityId?: string;
            year: number;
            kind?: components["schemas"]["FileKind"];
            /** @description TX21: what the document is, a key of `GET /v1/document-types`; 422 `unknown_doc_type` */
            docType?: string;
            /** @example 2026-11 */
            period?: string;
            /** @example statement-november.pdf */
            name: string;
            /** @description `application/pdf`, `image/jpeg` or `image/png` */
            contentType: string;
            /** @description Bytes, at most 20 MB */
            size: number;
            source?: components["schemas"]["FileSource"];
            /** @description Visible to the client's portal contacts (default false; always true for a contact's upload) */
            shared?: boolean;
            note?: string;
            /**
             * Format: uuid
             * @description The document request (work-service) the file answers
             */
            requestId?: string;
            /**
             * Format: uuid
             * @description Its item: `complete` publishes `document.received`
             */
            requestItemId?: string;
        };
        /** @description Merge patch of the fields that move or rename a file; `null` removes an optional one. */
        FilePatch: {
            /** Format: uuid */
            clientId?: string;
            /** Format: uuid */
            entityId?: string | null;
            year?: number;
            kind?: components["schemas"]["FileKind"] | null;
            period?: string | null;
            name?: string;
            note?: string | null;
            shared?: boolean;
            docStatus?: components["schemas"]["DocStatus"];
            /** @description TX21: what the document is, a key of `GET /v1/document-types`; `null` goes back to the rules' guess */
            docType?: string | null;
        };
        ConfidentialRequest: {
            /**
             * @description `aml_evidence` when the file is attached to an AML file (it then stays confidential)
             * @default firm
             * @enum {string}
             */
            reason: "firm" | "aml_evidence";
        };
        /**
         * @description Where the file came from (AF11): the firm (`upload`, `email`, `scan`), the client (`portal`, always for a portal contact), the NRA or a bank. Default `upload`.
         * @enum {string}
         */
        FileSource: "upload" | "portal" | "email" | "scan" | "nra" | "bank";
        /**
         * @description AF11: `new` on arrival, `processed` once reviewed or booked, `archived` out of the folders (also a binned file a retention rule holds)
         * @enum {string}
         */
        DocStatus: "new" | "processed" | "archived";
        ClientExportCreate: {
            /** Format: uuid */
            clientId: string;
            /**
             * @default export
             * @enum {string}
             */
            purpose: "export" | "handover";
        };
        /** @description A client's export (AF28). Ids, codes, times and sizes only. */
        ClientExport: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            purpose: "export" | "handover";
            /** @enum {string} */
            status: "collecting" | "building" | "ready" | "failed" | "expired";
            parts: ("practice" | "work" | "billing" | "conversation" | "vat" | "payroll" | "books" | "corporate")[];
            /** @description The partner who asked (token `sub`) */
            requestedBy: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            /** Format: date-time */
            readyAt?: string | null;
            /**
             * Format: date-time
             * @description When the zip is deleted
             */
            expiresAt?: string | null;
            fileCount?: number | null;
            /** @description Bytes of the zip */
            size?: number | null;
            /** @enum {string|null} */
            failure?: "collect_failed" | "collect_timeout" | "build_failed" | null;
        };
        ClientExportList: {
            items: components["schemas"]["ClientExport"][];
        };
        ClientExportLink: {
            /**
             * Format: uri
             * @description Pre-signed GET of the zip
             */
            url: string;
            expiresInSeconds: number;
            /** Format: date-time */
            expiresAt: string;
        };
        /** @description An export of every client's firm files (AF27). Ids, codes, counts, times and sizes only. */
        FirmExport: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            status: "queued" | "running" | "ready" | "failed" | "expired";
            /** @description The partner who started it (token `sub`) */
            requestedBy: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            /** Format: date-time */
            startedAt?: string | null;
            /** Format: date-time */
            readyAt?: string | null;
            /**
             * Format: date-time
             * @description When the archive is deleted
             */
            expiresAt?: string | null;
            /** @description Clients the archive covers */
            clientsTotal: number;
            /** @description Clients built so far */
            clientsDone: number;
            /** @description Restricted clients the starter may not see (never named) */
            clientsLeftOut: number;
            fileCount?: number | null;
            /** @description Bytes of the archive */
            size?: number | null;
            /** @description SHA-256 of the archive (hex) */
            sha256?: string | null;
            /** @enum {string|null} */
            failure?: "too_large" | "timed_out" | "build_failed" | null;
        };
        FirmExportList: {
            items: components["schemas"]["FirmExport"][];
        };
        FirmExportRunningProblem: components["schemas"]["Problem"] & {
            /**
             * Format: uuid
             * @description The export already queued or running
             */
            exportId?: string;
        };
        EntityRetentionPut: {
            /** Format: uuid */
            clientId: string;
            /**
             * Format: date
             * @description When the entity closed (the count of `keepYears` starts at the end of that year)
             */
            closedOn?: string | null;
            /** @description Years kept after the end of the base year; null: the per-kind rules apply */
            keepYears?: number | null;
            /** @default false */
            legalHold: boolean;
        };
        /** @description The firm's retention setting of one entity (AF28). Ids, dates and numbers only. */
        EntityRetention: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string;
            /** Format: date */
            closedOn: string | null;
            keepYears: number | null;
            legalHold: boolean;
            version: number;
            /** @description The partner who set it (token `sub`) */
            updatedBy: string;
            /** Format: date-time */
            updatedAt: string;
        };
        EntityRetentionList: {
            items: components["schemas"]["EntityRetention"][];
        };
        EntityErasureRequest: {
            /** Format: uuid */
            clientId: string;
            /**
             * @description True: list only. False: delete
             * @default true
             */
            dryRun: boolean;
        };
        /** @description What a deletion run of the entity would do today (AF28) */
        EntityErasurePlan: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string;
            /** Format: date */
            today: string;
            blockers: ("legal_hold" | "open_files")[];
            /** @description Files still uploading or to sort */
            openFiles: number;
            due: {
                files: number;
                versions: number;
                statements: number;
                bytes: number;
            };
            kept: {
                /** @description Files retention still holds */
                files: number;
                /**
                 * Format: date
                 * @description The last day the longest-held file with an end date is kept
                 */
                until: string | null;
                /** @description Of these, files on hold with no end date yet (V43); a later run finds them once the hold ends */
                held?: number;
            };
            /** @description The due files (at most 200; `truncated` when there are more) */
            items: {
                /** Format: uuid */
                id: string;
                name: string;
                kind: string | null;
                year: number;
                status: string;
                binned: boolean;
                /** Format: date */
                keepUntil: string | null;
                /** @enum {string} */
                rule: "kind" | "entity";
            }[];
            truncated: boolean;
        };
        /** @description One deletion run (AF28), the audit record of what went. Ids, a time and counts only. */
        EntityErasure: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string;
            /** @description The partner who ran it (token `sub`) */
            actorId: string;
            /** Format: date-time */
            at: string;
            files: number;
            /** @description Earlier versions deleted with the files */
            versions: number;
            /** @description Bank statements read from the files, deleted */
            statements: number;
            bytes: number;
            /** @description Files retention still held */
            kept: number;
            /** @description Files whose bytes could not be deleted (left as they were; a later run tries again) */
            failed: number;
        };
        EntityErasureList: {
            items: components["schemas"]["EntityErasure"][];
        };
        FileVisit: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string;
        };
        FileVisited: {
            /** Format: date-time */
            visitedAt: string;
            /** Format: date-time */
            previousVisitAt?: string;
        };
        FileVersionCreate: {
            /** @description Name of this version (the file keeps its own name) */
            name?: string;
            contentType: string;
            size: number;
        };
        FileVersionTicket: {
            /** Format: uuid */
            fileId: string;
            number: number;
            upload: components["schemas"]["FileUpload"];
        };
        FileVersion: {
            number: number;
            current: boolean;
            name: string;
            contentType: string;
            size: number;
            pageCount?: number;
            uploadedBy?: string;
            /** Format: date-time */
            createdAt?: string;
            links: {
                content?: string;
            };
        };
        FileVersionList: {
            items: components["schemas"]["FileVersion"][];
        };
        /** @description AF11 (members only): the retention rule of the kind (rule files `firmretention/rules/<CC>/v<N>.yaml`), or the entity's own period and legal hold set by the firm (AF28), which come first */
        FileRetention: {
            /**
             * Format: date
             * @description The last day the file is kept; null only under a hold with no period
             */
            keepUntil: string | null;
            /** @description True until the day has passed (always under a hold); a held file in the bin is archived by the purge, never deleted */
            held: boolean;
            /**
             * @description `<CC>-<version>:<kind>`, `entity` for the entity's own period or hold (AF28), or `hold` for a file that is on hold itself, whatever its kind's period (V43)
             * @example BG-1:payroll
             */
            rule: string;
            /** @description The kind's rule is not yet confirmed against the primary source (false for `entity` and `hold`) */
            verify: boolean;
            /** @description AF28: the entity is under a legal hold (present only then) */
            legalHold?: boolean;
        };
        FileData: {
            /**
             * Format: uuid
             * @description Absent on a file that arrived by e-mail from a sender nobody matched to a client yet (AF14a); a person files it with a PATCH
             */
            clientId?: string;
            /** Format: uuid */
            entityId?: string;
            year: number;
            kind?: components["schemas"]["FileKind"];
            period?: string;
            name: string;
            source: components["schemas"]["FileSource"];
            contentType: string;
            size: number;
            pageCount?: number;
            shared: boolean;
            /**
             * @description AF11: `shared` when `shared` is true and the file is not confidential
             * @enum {string}
             */
            visibility?: "internal" | "shared";
            docStatus?: components["schemas"]["DocStatus"];
            /** @description AF11: the number of the version the file holds */
            revision?: number;
            /** @description AF11: new since the caller's last visit (members only; only on a list, only when true) */
            isNew?: boolean;
            retention?: components["schemas"]["FileRetention"];
            /** @description The firm's own remark; never in a portal contact's view (V23) */
            note?: string;
            /** @description V23: never to a portal contact, never in the client export (members only) */
            confidential?: boolean;
            /**
             * @description V23: why (present only when confidential; members only)
             * @enum {string}
             */
            confidentialReason?: "firm" | "aml_evidence";
            /** Format: uuid */
            requestId?: string;
            /** Format: uuid */
            requestItemId?: string;
            /** @description Account id (token `sub`) of who uploaded it */
            uploadedBy: string;
            /** @description Why the upload was rejected (`rejected` only) */
            failureReason?: string;
            /**
             * @description `<year>/<kind>`, or `<year>/to_sort` without a kind
             * @example 2026/bank_statements
             */
            folder: string;
            /**
             * Format: date-time
             * @description In the bin since
             */
            deletedAt?: string;
            sorting?: components["schemas"]["FileSorting"];
            /** @description TX21: the type a member gave the document, a key of `GET /v1/document-types` (members only); absent: the rules' guess is in `sorting.docType` */
            docType?: string;
            /** @description TX21: true on a paper with special data (health, offences) by its type: the content and `sorting.fields` open only with `?show=special` (members only; only when true) */
            special?: boolean;
        };
        /**
         * @description What the template rules found in an arriving file (AF12; members only, never shown to portal contacts). Present
         *     once the sorting has run. No text of the document is kept: only the guess, why a person is needed and the few
         *     fields filing needs (checksum-validated identifiers).
         */
        FileSorting: {
            /**
             * @description Who gave the kind; absent while the file waits
             * @enum {string}
             */
            decidedBy?: "rules" | "person";
            /** @description The rules' best guess: invoice, credit_note, debit_note, bank_statement, payroll_sheet, contract, nra_letter or firm_rule */
            docType?: string;
            confidence?: number;
            /**
             * @description Why the rules left the file for a person
             * @enum {string}
             */
            reason?: "below_threshold" | "ambiguous" | "direction_unknown" | "no_text" | "unreadable";
            /** @example BG-1 */
            rulesVersion?: string;
            /** @description Only what filing needs: number, date (ISO), issuer_eik, recipient_eik, amount (decimal string), period (YYYY-MM), period_from, period_to, iban, opening_balance, closing_balance */
            fields?: {
                [key: string]: string;
            };
        };
        SortRequest: {
            kind: components["schemas"]["FileKind"];
            /** @description TX21: also what the document is; 422 `unknown_doc_type` */
            docType?: string;
            learn?: components["schemas"]["SortLearn"];
        };
        SortLearn: {
            text: string;
            /** @description Default 3 (the rules' `firm_keyword_weight`) */
            weight?: number;
        };
        SortKeywordCreate: {
            kind: components["schemas"]["FileKind"];
            text: string;
            weight?: number;
        };
        SortKeyword: {
            /** Format: uuid */
            id: string;
            kind: components["schemas"]["FileKind"];
            /** @description Lower case, single spaces */
            text: string;
            weight: number;
            /** @description Account id (token `act.sub`, else `sub`) */
            createdBy: string;
            /** Format: date-time */
            createdAt: string;
        };
        SortKeywordList: {
            items: components["schemas"]["SortKeyword"][];
        };
        File: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["FileData"];
            status?: {
                /** @enum {unknown} */
                key?: "uploading" | "to_sort" | "received" | "reviewed" | "booked" | "unreadable" | "not_needed" | "rejected";
            };
        };
        FileUpload: {
            /**
             * Format: uri
             * @description Pre-signed PUT URL (10 minutes, bound to type and size)
             */
            uploadUrl: string;
            /** @constant */
            method: "PUT";
            /** @description Headers the PUT must send exactly (Content-Type) */
            headers: {
                [key: string]: string;
            };
            /** Format: date-time */
            expiresAt: string;
        };
        PlaceIngestedFile: {
            /** Format: uuid */
            firmId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string | null;
        };
        /** @description AF14a: the file an e-mail attachment became (ids and codes only). */
        FirmFileIngested: {
            /** Format: uuid */
            fileId: string;
            /** @enum {string} */
            status: "to_sort";
            /** Format: uuid */
            clientId?: string | null;
            mimeType: string;
            sizeBytes: number;
            /** @description false on a repeat of the same Idempotency-Key */
            created: boolean;
        };
        FileCreated: components["schemas"]["File"] & {
            upload?: components["schemas"]["FileUpload"];
        };
        Folder: {
            year: number;
            /** @description A `FileKind`, or `to_sort` */
            kind: string;
            count: number;
        };
        FilePage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["File"][];
            /** @description Folders of the selected client and entity (first page only) */
            folders?: components["schemas"]["Folder"][];
            /** @description AF11: the periods of the files selected (first page only), newest first */
            periods?: {
                /** @example 2026-11 */
                period: string;
                count: number;
            }[];
            /** @description AF11: files new since the caller's last visit (first page, with `client`, members only) */
            newCount?: number;
        };
        Field: {
            key: string;
            type?: string;
            value: string | boolean | null;
            raw?: string | null;
            confidence: number;
            /** @description Zero-based */
            page?: number | null;
            /** @description x0, y0, x1, y1 relative to the page image (0..1) */
            bbox?: number[] | null;
            checks?: components["schemas"]["FieldCheck"][];
            /**
             * @description Present only on a field read from a barcode or QR code (flag `document.barcodes`, K09); absent on text-layer and OCR fields. Key `barcode.<kind>.<field>`.
             * @enum {string}
             */
            source?: "barcode";
        };
    };
    responses: {
        /** @description `audit_unavailable`: the record of this access decision could not be written; the request of a staff member or delegate is refused, try again shortly (contracts/events/audit.md) */
        AuditUnavailable: {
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
        /** @description Error (RFC 9457 problem details with a stable `code`) */
        Problem: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `not_found`: no such file, or the caller may not know it exists (another firm, a restricted client, not shared with a contact); also every `/v1/files` route while the flag `firm.files` is off for the firm */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `record_changed` (stale `If-Match`, with `currentVersion`), `record_locked` (with `lockReason`), `transition_not_allowed`, or for firm files `file_confidential` and `confidential_evidence` (V23) */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ConflictProblem"];
            };
        };
    };
    parameters: {
        DocumentId: string;
        ExportId: string;
        /** @description The entity (company or person) of a client group, as practice-service names it */
        EntityId: string;
        /** @description TX21: asks by name for what is in a paper with special data; ignored for any other file and for a portal contact. */
        ShowSpecial: "special";
        FileId: string;
        ImportId: string;
        /** @description The client group */
        JournalClient: string;
        /** @description One entity of the client group; without it, the client group's own mapping and imports */
        JournalEntity: string;
        /** @description The CSV delimiter (`semicolon` for spreadsheets with a decimal comma locale) */
        CsvDelimiter: "comma" | "semicolon";
        /** @description The record `version` the caller last read, quoted (`"7"`). Missing is 428 `if_match_required`, stale 409 `record_changed`. */
        IfMatch: string;
        /** @description The record `version` the caller last read, quoted (`"7"`); checked when given (stale 409 `record_changed`). */
        IfMatchOptional: string;
        /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
        IdempotencyKey: string;
        /** @description The `nextCursor` of the previous page (opaque; anything else is 400 `invalid_cursor`) */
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
    listDocuments: {
        parameters: {
            query?: {
                caseId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Documents, without fields */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: components["schemas"]["Document"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createDocument: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateDocument"];
            };
        };
        responses: {
            /** @description Upload URL (PUT, valid 10 minutes, one object, bound to content type and size) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UploadTicket"];
                };
            };
            /** @description `validation_failed` (field list in `errors`), `unsupported_content_type` (also for a `filename` whose extension is another accepted type or a type that runs or renders, such as `.html`, `.svg`, `.exe`, `.zip`; P08) or `file_too_large` (a size of 0) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            /** @description `file_too_large`: the declared size is past the upload limit (20 MB; P08) */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    completeUpload: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Queued (or already past that) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        documentId: string;
                        status: components["schemas"]["Status"];
                    };
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            /** @description `upload_missing`: nothing was uploaded yet */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /**
             * @description `file_too_large`: the stored object is past the upload limit; it is refused from its size alone, without
             *     being read, and deleted (the document becomes `rejected`).
             */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /**
             * @description The object is not acceptable and was deleted (the document becomes `rejected`). Codes:
             *     `size_mismatch`, `unsupported_file_type`, `unreadable_file`, `too_many_pages`, and (P08)
             *     `malware_detected` (ClamAV found something; `document.failed` with status `rejected` and this
             *     reason is published, ids only), `polyglot_file` (the bytes are also another kind of file, such as a
             *     PDF or picture that is also a ZIP or JAR, markup a browser would render, or data appended after the
             *     end of a PDF or PNG), `active_content` (a PDF with JavaScript, launch or submit actions, embedded
             *     files, RichMedia or XFA). Calling `complete` again on a rejected document repeats the stored
             *     reason (or `rejected`).
             */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `queue_unavailable`: call complete again; `malware_scan_unavailable` (P08): the malware scan is on and gave no verdict, nothing was read and the document stays `awaiting_upload`: call complete again shortly; `key_unavailable` (AC09): the taxpayer's data key could not be used to seal the original, the document stays `uploaded`: call complete again; or `audit_unavailable` (see AuditUnavailable) */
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
    getDocument: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The document */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Document"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteDocument: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                documentId: components["parameters"]["DocumentId"];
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
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getPageImage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                documentId: components["parameters"]["DocumentId"];
                /** @description Zero-based page number */
                page: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description PNG, `Cache-Control private, no-store` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/png": string;
                };
            };
            401: components["responses"]["Problem"];
            /** @description `document_not_found` or `page_not_found` (page out of range, not a number, or document not readable) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getDocumentText: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The recognised text, `Cache-Control private, no-store` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentText"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `document_not_found`, or `text_not_found` (not scanned yet, scanned before the text was kept, not readable, or the flag is off) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    importBrokerCsv: {
        parameters: {
            query: {
                caseId: string;
                taxYear: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "text/csv": string;
            };
        };
        responses: {
            /** @description The documents made (or found again), one per row, `Cache-Control private, no-store` */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BrokerImport"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            413: components["responses"]["Problem"];
            415: components["responses"]["Problem"];
            /** @description `broker_csv_invalid`: the file is refused as a whole */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["BrokerCsvInvalidProblem"];
                };
            };
            /** @description `queue_unavailable`: the documents are stored but not every event went out; import the same file again (nothing is doubled). Or `audit_unavailable` (see AuditUnavailable) */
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
    brokerCsvTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The template, `Content-Disposition attachment` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
                };
            };
        };
    };
    listFiles: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id */
                entity?: string;
                year?: number;
                kind?: components["schemas"]["FileKind"];
                /** @description A status key, or several separated by commas */
                status?: string;
                /** @description Part of the file name (case ignored) */
                q?: string;
                /** @description The bin instead of the folders */
                deleted?: boolean;
                /** @description AF11: a month `YYYY-MM`, or a year `YYYY` for every month of it */
                period?: string;
                /** @description AF11: `new`, `processed` or `archived`; without it the archive is left out of the folders (members only) */
                docStatus?: components["schemas"]["DocStatus"];
                /** @description AF11: where the file came from */
                source?: components["schemas"]["FileSource"];
                /** @description AF11: only files new since the caller's last visit of the client (needs `client`; members only) */
                new?: boolean;
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque; anything else is 400 `invalid_cursor`) */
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
                    "application/json": components["schemas"]["FilePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createFile: {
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
                "application/json": components["schemas"]["FileCreate"];
            };
        };
        responses: {
            /** @description The file (`uploading`) and where to PUT the bytes */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    Location?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FileCreated"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            413: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listSortQueue: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                year?: number;
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque; anything else is 400 `invalid_cursor`) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of files in status `to_sort` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FilePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listSortKeywords: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The firm's keywords */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SortKeywordList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    addSortKeyword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SortKeywordCreate"];
            };
        };
        responses: {
            /** @description The keyword */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SortKeyword"];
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
    removeSortKeyword: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                keywordId: string;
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
    sortFile: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). Missing is 428 `if_match_required`, stale 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SortRequest"];
            };
        };
        responses: {
            /** @description The file with its kind */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["File"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFile: {
        parameters: {
            query?: {
                /** @description TX21: asks by name for what is in a paper with special data; ignored for any other file and for a portal contact. */
                show?: components["parameters"]["ShowSpecial"];
            };
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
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
                    "application/json": components["schemas"]["File"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteFile: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). Missing is 428 `if_match_required`, stale 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description In the bin */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editFile: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). Missing is 428 `if_match_required`, stale 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["FilePatch"];
            };
        };
        responses: {
            /** @description The file after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["File"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    markFilesVisited: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FileVisit"];
            };
        };
        responses: {
            /** @description The new marker */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FileVisited"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listClientExports: {
        parameters: {
            query: {
                /** @description Client group id */
                client: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The exports */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientExportList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createClientExport: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClientExportCreate"];
            };
        };
        responses: {
            /** @description The export, collecting */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientExport"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getClientExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                exportId: components["parameters"]["ExportId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The export */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientExport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    cancelClientExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                exportId: components["parameters"]["ExportId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cancelled */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    putClientExportPart: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                exportId: components["parameters"]["ExportId"];
                part: "practice" | "work" | "billing" | "conversation" | "vat" | "payroll" | "books" | "corporate";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": Record<string, unknown>;
            };
        };
        responses: {
            /** @description Stored */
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
            409: components["responses"]["Problem"];
            413: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    buildClientExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                exportId: components["parameters"]["ExportId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The export, building */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientExport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    linkClientExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                exportId: components["parameters"]["ExportId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The link */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientExportLink"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listFirmExports: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The exports */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmExportList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    startFirmExport: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The export, queued */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmExport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description `export_running`: another export of the firm is queued or running */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["FirmExportRunningProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFirmExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                exportId: components["parameters"]["ExportId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The export */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmExport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    linkFirmExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                exportId: components["parameters"]["ExportId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The link */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientExportLink"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listEntityRetention: {
        parameters: {
            query: {
                /** @description Client group id */
                client: string;
            };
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
                    "application/json": components["schemas"]["EntityRetentionList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    putEntityRetention: {
        parameters: {
            query?: never;
            header?: {
                /** @description The `version` last read, quoted */
                "If-Match"?: string;
            };
            path: {
                /** @description The entity (company or person) of a client group, as practice-service names it */
                entityId: components["parameters"]["EntityId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EntityRetentionPut"];
            };
        };
        responses: {
            /** @description The setting (`ETag` is its version) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EntityRetention"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listEntityErasures: {
        parameters: {
            query: {
                /** @description Client group id */
                client: string;
            };
            header?: never;
            path: {
                /** @description The entity (company or person) of a client group, as practice-service names it */
                entityId: components["parameters"]["EntityId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The runs (at most 50) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EntityErasureList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    runEntityErasure: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The entity (company or person) of a client group, as practice-service names it */
                entityId: components["parameters"]["EntityId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EntityErasureRequest"];
            };
        };
        responses: {
            /** @description The dry run */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EntityErasurePlan"];
                };
            };
            /** @description The run */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EntityErasure"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    restoreFile: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). Missing is 428 `if_match_required`, stale 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                fileId: components["parameters"]["FileId"];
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
                    "application/json": components["schemas"]["File"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    markFileConfidential: {
        parameters: {
            query?: never;
            header?: {
                /** @description The record `version` the caller last read, quoted (`"7"`); checked when given (stale 409 `record_changed`). */
                "If-Match"?: components["parameters"]["IfMatchOptional"];
            };
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfidentialRequest"];
            };
        };
        responses: {
            /** @description The file, confidential */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["File"];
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
    unmarkFileConfidential: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). Missing is 428 `if_match_required`, stale 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The file, no longer confidential */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["File"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listFileVersions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The versions */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FileVersionList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createFileVersion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FileVersionCreate"];
            };
        };
        responses: {
            /** @description The version number and where to PUT the bytes */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FileVersionTicket"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            413: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    completeFileVersion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
                number: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The file after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["File"];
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
    fileVersionContent: {
        parameters: {
            query?: {
                /** @description TX21: asks by name for what is in a paper with special data; ignored for any other file and for a portal contact. */
                show?: components["parameters"]["ShowSpecial"];
            };
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
                number: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The bytes as uploaded */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/pdf": string;
                    "image/jpeg": string;
                    "image/png": string;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    completeFile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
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
                    "application/json": components["schemas"]["File"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description `upload_missing`: nothing was uploaded yet */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            413: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            /** @description `queue_unavailable` (document.received could not be published; call complete again), `malware_scan_unavailable` (P08) or `audit_unavailable` */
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
    transitionFile: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). Missing is 428 `if_match_required`, stale 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                fileId: components["parameters"]["FileId"];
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
                    "application/json": components["schemas"]["File"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    fileHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque; anything else is 400 `invalid_cursor`) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    fileContent: {
        parameters: {
            query?: {
                /** @description TX21: asks by name for what is in a paper with special data; ignored for any other file and for a portal contact. */
                show?: components["parameters"]["ShowSpecial"];
            };
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The original as uploaded */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/pdf": string;
                    "image/jpeg": string;
                    "image/png": string;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            428: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    fileStatement: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The statement */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FileStatement"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    exportFileStatement: {
        parameters: {
            query?: {
                /** @description The CSV delimiter (`semicolon` for spreadsheets with a decimal comma locale) */
                delimiter?: components["parameters"]["CsvDelimiter"];
            };
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The CSV file (attachment) */
            200: {
                headers: {
                    /** @description The layout name and version */
                    "X-Export-Layout"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    exportFilesIndex: {
        parameters: {
            query: {
                /** @description The client group */
                client: string;
                /** @description Only this entity's files */
                entity?: string;
                /** @description Only this folder year */
                year?: number;
                /** @description The CSV delimiter (`semicolon` for spreadsheets with a decimal comma locale) */
                delimiter?: components["parameters"]["CsvDelimiter"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The CSV file (attachment) */
            200: {
                headers: {
                    /** @description The layout name and version */
                    "X-Export-Layout"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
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
    checkSaftReadiness: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaftReadinessRequest"];
            };
        };
        responses: {
            /** @description The assessment */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaftReadiness"];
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
    getAccountMapping: {
        parameters: {
            query: {
                /** @description The client group */
                client: components["parameters"]["JournalClient"];
                /** @description One entity of the client group; without it, the client group's own mapping and imports */
                entity?: components["parameters"]["JournalEntity"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The mapping */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountMapping"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    putAccountMapping: {
        parameters: {
            query: {
                /** @description The client group */
                client: components["parameters"]["JournalClient"];
                /** @description One entity of the client group; without it, the client group's own mapping and imports */
                entity?: components["parameters"]["JournalEntity"];
            };
            header?: {
                /** @description The record `version` the caller last read, quoted (`"7"`); checked when given (stale 409 `record_changed`). */
                "If-Match"?: components["parameters"]["IfMatchOptional"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountMappingPut"];
            };
        };
        responses: {
            /** @description The saved mapping */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountMapping"];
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
    listJournalImports: {
        parameters: {
            query: {
                /** @description The client group */
                client: components["parameters"]["JournalClient"];
                /** @description One entity of the client group; without it, the client group's own mapping and imports */
                entity?: components["parameters"]["JournalEntity"];
                /** @description The `nextCursor` of the previous page (opaque; anything else is 400 `invalid_cursor`) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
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
                    "application/json": components["schemas"]["JournalImportPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    previewJournalImport: {
        parameters: {
            query: {
                /** @description The client group */
                client: components["parameters"]["JournalClient"];
                /** @description One entity of the client group; without it, the client group's own mapping and imports */
                entity?: components["parameters"]["JournalEntity"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "text/csv": string;
            };
        };
        responses: {
            /** @description The preview */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JournalImport"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            413: components["responses"]["Problem"];
            415: components["responses"]["Problem"];
            /** @description `journal_invalid`: the file is refused as a whole */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["JournalInvalidProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getJournalImport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                importId: components["parameters"]["ImportId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The import */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JournalImport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteJournalImport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                importId: components["parameters"]["ImportId"];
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
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listJournalImportLines: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque; anything else is 400 `invalid_cursor`) */
                cursor?: components["parameters"]["Cursor"];
                limit?: number;
            };
            header?: never;
            path: {
                importId: components["parameters"]["ImportId"];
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
                    "application/json": components["schemas"]["JournalLinePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    confirmJournalImport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                importId: components["parameters"]["ImportId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The confirmed import */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JournalImport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description `mapping_changed`, `mapping_incomplete`, `already_confirmed` or `already_imported` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["JournalConfirmProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    ingestFirmFile: {
        parameters: {
            query: {
                /** @description The firm the mail belongs to */
                firmId: string;
                /** @description The client group, when the sender was matched to one */
                clientId?: string;
                /** @description The entity of that client (needs clientId) */
                entityId?: string;
                /** @description The folder year (default: this year) */
                year?: number;
            };
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
                /** @description The attachment's name, percent-encoded UTF-8 (at most 200 characters) */
                "X-File-Name": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/octet-stream": string;
            };
        };
        responses: {
            /** @description The file an earlier call with this key made */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmFileIngested"];
                };
            };
            /** @description The file was made */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmFileIngested"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            413: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    placeIngestedFile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fileId: components["parameters"]["FileId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlaceIngestedFile"];
            };
        };
        responses: {
            /** @description The file with its client */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmFileIngested"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
        };
    };
    live: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Process is up */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status?: "up";
                    };
                };
            };
        };
    };
    ready: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Database, storage and NATS are reachable */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ready"];
                };
            };
            /** @description Something is down; body lists the checks */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ready"];
                };
            };
        };
    };
    exportMyDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's documents (an empty list when there are none) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentExport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listDocumentTypes: {
        parameters: {
            query?: {
                /** @description Only this group (a `key` of `groups`) */
                group?: string;
                /** @description Only types that can land in this firm-file kind */
                kind?: components["schemas"]["FileKind"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The registry, in the order of the groups */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentTypesPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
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
