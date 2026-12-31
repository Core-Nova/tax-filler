/**
 * GENERATED from contracts/openapi/filing.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/cases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's cases
         * @description A delegate sees only the tax years the client granted. A break-glass token (claim `bg`, PV13b) lists the cases of the user it was opened for (`bg.sub`), each decided under the `breakGlass` condition; a staff token without one gets an empty list. The answer is a bare array, newest tax year first and, within a year, newest case first (a correction before the return it corrects, PV20).
         */
        get: operations["listCases"];
        put?: never;
        /**
         * Start (or get) the taxpayer's case for a country and tax year
         * @description Answers 200 with the existing case when one exists for this taxpayer, country and year, else creates it
         *     (also 200, not 201). Records `case.created` in the outbox once. When the year has corrective returns
         *     (PV20), the answer is the one the person works on: the newest correction that was not abandoned, else the
         *     original.
         *
         *     **Jurisdiction (CY09).** `country` and `taxYear` are both optional: a missing country is the default of
         *     tax-engine's registry (`GET /v1/jurisdictions`, as the caller sees it), a missing year the default's year (or
         *     the newest open year of the named country). The pair must be listed by the registry: a country it does not list
         *     (or a malformed one) is 400 `jurisdiction_not_supported`, a listed country without that year 400
         *     `tax_year_not_supported`. An existing case is returned also in a `closed` year; a new one starts only in an
         *     `open` year, else 409 `jurisdiction_not_open` (also when nothing is open and no year is named). A new case is
         *     pinned to the registry's `packVersion` and takes its `currency` (`Case.jurisdiction`). The registry is read
         *     with the caller's token and cached for a short time; when tax-engine cannot answer, 503 `engine_unavailable`
         *     (nothing is stored; repeat the call) - there is no built-in list. With both `country` and `taxYear` named, an
         *     existing case is returned without asking the registry.
         *
         *     **Managed taxpayers (AC06, flag `accountant.taxpayer_access`).** A custodian token (AC05) may open the managed
         *     taxpayer's case for its workspace: an existing case when `case.read` allows it (`workspace_mismatch` for another
         *     workspace), a new one as `case.create` with the workspace's slots for the season from billing-service (condition
         *     `slotAvailable`: 403 `slot_limit_reached`, also when billing gives no usable answer; 503 `slots_unavailable`
         *     when billing does not answer). The new case belongs to the workspace and its `case.created` carries
         *     `workspaceId` and `taxpayerId`. Flag off, a custodian is refused as before (404).
         */
        post: operations["createCase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/firm-client": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Open her own case for a firm she shares the year with (AF57)
         * @description Flag `portal.questionnaire` (404 while off for the taxpayer). The taxpayer in person, with her own token
         *     (`case.manage` on her account, as `POST /v1/cases`; a delegated token gets 403 `owner_in_person_required`). Needs
         *     `privacy.taxpayer_keys` on for her: the answers of this case are sealed with her data key (`value_enc`,
         *     `value_kid`; `value` stays null), so without it 503 `keys_unavailable`. `clientId` must be her own: her account an
         *     active portal contact of that client group at `firmId` (filing-service's copy of practice-service's
         *     `practice.portal.access_changed.v1`), else 403 `not_client_contact`. The BFF makes the firm grant first;
         *     filing-service asks identity-service (`GET /v1/delegations`, her token) for a live grant she gave to `firmId`
         *     (`granteeKind firm`, AX04) covering the year and country, else 409 `grant_required` (503 `grants_unavailable` when
         *     identity cannot say). One case per taxpayer, country and year: an existing one is 409 `case_exists` with its id
         *     in `caseId`, nothing changed. A new case is pinned to the registry's pack version as for `POST /v1/cases`, and its
         *     `case.created` carries `firmId`, `firmClientId` and `taxpayerId`.
         */
        post: operations["createFirmClientCase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One case */
        get: operations["getCase"];
        put?: never;
        post?: never;
        /**
         * The taxpayer deletes one own draft return for good (V49)
         * @description Flag `privacy.draft_delete` (targeted on the taxpayer; off: 404 `not_found`). The taxpayer **in person** only: a
         *     delegated token gets 403 `owner_in_person_required`, another person's or an unknown case is 404 `case_not_found`.
         *     Allowed in `in_progress`, `ready_for_review`, `prepared`, `awaiting_client_approval` and `abandoned`; in
         *     `approved`, `filing`, `filed`, `correcting` and `closed` 409 `case_not_deletable` with `detail` `status=<status>`. A
         *     case a workspace holds is 409 `case_held_by_workspace`. A prepared return can be deleted because it was neither
         *     approved nor marked filed; the app says first that the prepared copy goes too, and that a return already filed with
         *     the NRA should be marked filed instead.
         *
         *     Removes the case with its answers, details, values, computations, history and document requests (open ones too),
         *     and records `case.deleted` in the same transaction: document-service then deletes its documents, submission-service
         *     the prepared copies. Grants are per person and tax year (identity-service) and stay. Nothing can be restored; the
         *     year can be started again as a new case. Repeating the call is 404 `case_not_found` and announces nothing. The
         *     decision record (`resourceType` `case.deletion`) is written with the deletion; ids only.
         */
        delete: operations["deleteCase"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move the case to another status
         * @description Moves the case along the status machine. Reachable today:
         *     - `in_progress` to `ready_for_review` (only when `GET /v1/cases/{id}/missing` is empty, else 409 `case_not_complete`);
         *     - `ready_for_review` to `prepared`, unless a stored detail has to be corrected (`/missing` lists it with the ref
         *       `problem:<code>`): 409 `case_not_complete` with the code as `reason` (also on the two moves that need an empty
         *       missing list), e.g. `child_age_not_eligible`;
         *     - `ready_for_review` or `prepared` to `awaiting_client_approval` ("send to the client", PV11): also needs
         *       `filing.prepare` (a delegate with scope `filing:prepare`, or the owner) and an empty missing list
         *       (409 `case_not_complete`); records `case.awaiting_approval`;
         *     - `awaiting_client_approval` to `approved`: also needs `filing.approve`, the taxpayer **in person** (a
         *       delegated token gets 403 `owner_in_person_required`); records `case.approved`;
         *     - `awaiting_client_approval` to `in_progress` ("send back"): also `filing.approve` in person; the body may
         *       carry a `note` (at most 500 characters, else 400 `validation_failed`), returned as `Case.statusNote` until
         *       the next status change; a note with any other move is 400 `validation_failed`;
         *     - `in_progress`, `ready_for_review`, `prepared`, `awaiting_client_approval` or `approved` to `abandoned`
         *       (owner in person only, `case.manage`: a delegated token gets 403 `owner_in_person_required`).
         *     - `prepared` or `approved` to `filed` ("I have filed it", PV20): the taxpayer **in person** (`filing.submit`;
         *       a delegated token gets 403 `owner_in_person_required`) records that they filed the return with the NRA
         *       themselves (there is no NRA API); needs the computation stored for the case version (the one reviewed),
         *       else 409 `computation_missing`. Sets `filedBy` and `filedAt`. From then on the case data is frozen: every
         *       write is 403 `case_locked`, reads tidy and store nothing, and a change is a corrective return
         *       (`POST /v1/cases/{id}/corrections`). `filing` stays unreached.
         *     Every other pair, including the status the case already has, is 409 `illegal_transition` with `detail`
         *     `from=<status> to=<status>` (checked before the extra permission). An unknown status is 400 `unknown_status`.
         *     The drop of `ready_for_review`, `prepared`, `awaiting_client_approval` and `approved` back to `in_progress`
         *     is not requested here: it happens by itself in every write of answers, items, proposals confirmation,
         *     typed documents or details (journey 13: a change voids the approval). Only `filing`, `filed` and
         *     `closed` are locked for data writes (403 `case_locked`).
         *
         *     **A transition does not change the case `version`.** The version pins the case data; the status is
         *     not data, so a reviewed version keeps its number through `ready_for_review` and `prepared`. The
         *     call still needs the current version in `If-Match` when given (stale: 409 `case_changed`).
         *     An abandoned case is final and refuses data writes with 409 `case_not_editable`.
         *
         *     Publishes `case.status_changed` through the outbox (plus `case.awaiting_approval` or `case.approved`).
         */
        post: operations["transitionCase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/interview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The current interview step
         * @description Asks tax-engine what comes next. Only for the owner in person or a delegate holding `case:write` (never a
         *     break-glass or other read-only token, PV13b) does the read also tidy: stored answers that no longer apply (`step.obsolete`) are
         *     deleted. When the engine's `packVersion` differs from the one stored on the case, the stored
         *     version moves up; answers stay and the case `version` is not bumped.
         */
        get: operations["getInterview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/answers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The case and its stored answers, a pure read (PV13b)
         * @description No engine call and nothing written: answers are not marked obsolete, the pack version, saved outcome and case
         *     `version` stay as they are. Answers already marked obsolete are not listed. A delegate's read is recorded as for
         *     the interview.
         */
        get: operations["getStoredAnswers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/answers/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Save the answer to one question; returns the next step
         * @description The value is validated by tax-engine first; a refusal is 400 with the engine's code as `code`
         *     (`not_an_option`, `too_large`, `not_a_date`, ...). Publishes `case.answered` once per case
         *     (the first answer). V13 (flag `consent.health_data`): on a taxpayer's own case an answer to a health question
         *     (`taxfiller.filing.health-data`, BG: L2, L3) other than "none" (`no`) needs the taxpayer's `health_data` consent
         *     (identity-service `POST /v1/users/me/consents`); without it the answer is 403 `health_consent_required` and the
         *     client asks for the consent on its own screen. A withdrawal deletes those answers (`user.consent_decided`).
         */
        put: operations["putAnswer"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/documents/required": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Documents the case's answers make necessary
         * @description Calls tax-engine `POST /v1/{country}/{year}/documents/required` with the stored answers and returns its body
         *     unchanged. A person needs `document.read` on the case and the engine is called with their token. AF57: work-service
         *     may call it with its own client-credentials token (scope `documents:required`, service call
         *     `work-filing-required-documents`) for a firm's client's case only (403 `firm_case_required` for any other);
         *     filing-service then calls tax-engine with its own token (scope `documents:rules`; 503 `engine_unavailable` when it
         *     has none).
         */
        get: operations["requiredDocuments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The case's documents by source and state (never field values)
         * @description One entry per document with a proposal or stored values. A document scanned and then typed by
         *     hand is `TYPED` / `confirmed`; a typed document with no upload is listed too.
         */
        get: operations["listCaseDocuments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/proposals/{documentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The scanner's proposed fields for a document, with labels from the rule pack
         * @description Fields the scanner did not find are listed with no value and confidence 0 so they can be
         *     typed. `warnings` is always present (possibly empty).
         */
        get: operations["getProposal"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/proposals/{documentId}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Store the values a person confirmed from a proposal
         * @description Keys and values are checked against the engine's field list for the document type; blank optional
         *     values are skipped, required ones must be present. Stores items with source = document id and
         *     `confirmed_by` = actor, bumps the case `version`, publishes `case.proposal_confirmed` (counts only)
         *     and, the first time in the case, `case.documents_started`.
         */
        post: operations["confirmProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/proposals/confirm-many": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm many pending proposals with the values they hold (K19, flag `documents.broker_csv`)
         * @description For the documents of a broker CSV import (one per trade, values the person wrote themselves): each listed
         *     document's pending proposal is stored as if the person pressed Confirm without changing anything (the same
         *     field check as `confirm`), all in one write with one case `version` bump (`If-Match` as for `confirm`).
         *     Nothing fails for one document: one without a proposal yet (its `document.extracted` has not arrived) is in
         *     `waiting`, one confirmed before in `alreadyConfirmed`, and one that is not ready stays pending and is in
         *     `refused` with a `code` (`proposal_has_warnings`, such as a trade of another year; `proposal_not_confirmable`;
         *     or the field check's code, with the field key in `field`, never the value). `case.proposal_confirmed` (counts
         *     only) is published per confirmed document and `case.documents_started` the first time in the case. With the
         *     flag off for the case's taxpayer the route answers 404 `not_found`.
         */
        post: operations["confirmManyProposals"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/documents/fields/{docType}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The fields of a document type, to type one by hand
         * @description Calls tax-engine `GET /v1/{year}/documents/fields/{docType}` and returns its body unchanged: labels in both
         *     languages, types, which fields are required and, for a `choice` field, its `options` (J08).
         */
        get: operations["documentFields"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/documents/{documentId}/values": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The values stored for one document, to edit them
         * @description Typed or confirmed values of one document, never cached. A delegate's read is recorded as
         *     `case.data_accessed` (category `documents`). 404 `document_not_found` when nothing is stored for it.
         */
        get: operations["getDocumentValues"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/documents/{documentId}": {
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
         * Remove one document's stored values and proposal
         * @description Removes the items and any proposal of the document (employer, sold property, donation, any other). It is case
         *     data: the version moves, a stale `If-Match` is 409 `case_changed`, and a prepared return drops back to
         *     `in_progress`. 404 `document_not_found` when the case holds nothing for the document (J08).
         */
        delete: operations["removeDocument"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/documents/{documentId}/manual": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Type the values of a document instead of scanning it
         * @description "I do not have it" or "it could not be read". Typed values become items with source `typed`; a
         *     pending proposal for the same document is set aside (`discarded`). `documentId` is chosen by the
         *     caller (a new UUID for a document never uploaded).
         */
        post: operations["enterDocumentManually"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/documents/{documentId}/placement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Keep a document on its tile, or move it to another type (TX21)
         * @description The person's own choice of the document type an uploaded document is kept under, whatever the scanner read
         *     (`document.extracted` only proposes): the tile it was added to ("keep it here") or another one ("move it").
         *     It is a label. No value is stored, the case `version` stays, and a later scan of the document does not undo it.
         *     Under another type than the one read the proposal cannot be confirmed any more (409 `proposal_not_confirmable`,
         *     its fields are of the type read): the values are typed with `POST .../manual`. Any type key is taken, also one the
         *     year's rule pack does not know (a paper kept beside the return).
         *     An open document request (N12) for the chosen type is marked received.
         */
        put: operations["placeDocument"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/document-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The documents asked for on this case
         * @description Every request of the case, newest first, with its items in the order asked. For the client and for a delegate
         *     who may read the case. An item is `requested`, `received` (a document of its kind was scanned, confirmed or
         *     typed into the case; `receivedDocumentId` names it) or `dismissed` (the client will not send it, with a reason
         *     code). A request is `open`, `complete` (nothing left to send) or `cancelled`. Never cached.
         */
        get: operations["listDocumentRequests"];
        put?: never;
        /**
         * Ask the client for documents (accountant acting for the client)
         * @description N12, the individual accountant network. A delegate (token with `act.sub`) whose grant holds `filing:prepare`
         *     for the case's year asks the client for documents by kind (`docType` of the year's rule pack, as in
         *     `RequiredDocument`), each with an optional note of at most 200 characters (sealed when stored). The client
         *     cannot ask themself: 403 `delegate_required`. 1 to 20 items, else 400 `validation_failed` (`detail` names the
         *     field); a kind the year's rule pack does not know is 400 `unknown_document_type`. Not case data: the `version`
         *     stays and an approval is not voided. Recorded in the case history (`document_requested`, actor `act.sub`).
         *     No event is published (no notification template yet).
         */
        post: operations["createDocumentRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/document-requests/{requestId}/items/{itemId}/dismiss": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The client says they will not send one requested document
         * @description The taxpayer in person only (a delegated token gets 403 `owner_in_person_required`). `reason` is one of
         *     `dont_have`, `not_applicable`, `other` (else 400 `validation_failed`). An item that is no longer `requested` is
         *     409 `request_item_not_open`; a request that is not `open` 409 `request_not_open`. The request becomes
         *     `complete` when no item is left `requested`. Recorded in the case history (`document_request_item_dismissed`).
         */
        post: operations["dismissDocumentRequestItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/document-requests/{requestId}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The requester withdraws an open request
         * @description Only whoever asked (`requestedBy` = the caller's `act.sub`, else `sub`): anyone else holding `filing.prepare`
         *     gets 403 `not_requester`. A request that is not `open` is 409 `request_not_open`. Recorded in the case history
         *     (`document_request_cancelled`).
         */
        post: operations["cancelDocumentRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The taxpayer's details (names, personal number, IBAN, address, contact, computation inputs)
         * @description `stored` is what is saved. The personal number is masked to its last four digits (`******1234`) unless
         *     the **owner in person** adds `?reveal=egn`; a delegate who asks to reveal gets 403 `owner_in_person_required` (PV06).
         *     The IBAN and address are returned whole to the owner and to a delegate with `case:read`. While nothing is
         *     stored, `suggested` holds values read from confirmed documents (employee or recipient name, personal
         *     number, payout IBAN), not stored; it is null otherwise. For anyone but the owner in person the suggested personal number and IBAN are masked to their last four characters. The response is `Cache-Control: no-store`.
         *     The personal number, IBAN and address are field-encrypted at rest (AES-256-GCM, key id per row). Since CY10 the
         *     personal data (the fields the pack's `details.yaml` marks `sealed`: personal number, IBAN, address, tax residence,
         *     children, spouse, repaired home) are stored as one sealed document with its schema version; the shape of this
         *     response did not change. The fields, their types and checks are described by tax-engine
         *     `GET /v1/{country}/{year}/details`.
         */
        get: operations["getDetails"];
        /**
         * Replace the taxpayer's details
         * @description Replaces the whole set; a missing or blank value clears the field. Echoing the masked personal number
         *     back unchanged keeps the stored one. Details are case data: a save bumps the case `version`, so a stored
         *     computation of the old version is not shown again. Validation: names are letters, spaces, `'`, `.` and `-`
         *     (at most 100); personal number by checksum (ЕГН or ЛНЧ); IBAN by checksum and **Bulgarian only** (the refund
         *     goes to a Bulgarian account); address at most 300; phone and e-mail by shape; `details` keys are
         *     `children.count` and `children.disabled_count` (integers 0..20, disabled at most count) and the amounts
         *     `relief.voluntary_pension`, `relief.voluntary_insurance`, `relief.donations.low|mid|high`,
         *     `relief.mortgage.interest`, `relief.mortgage.principal`, `relief.pension_service`, `relief.home_repair`,
         *     `advance.freelance` (decimal, 0 or more, at most two places; stored with two places). `taxResidence` is `BG`
         *     or `EU_EEA`. `children` are the children of forms 2005 and 2006 (DX10): first and last name required, personal
         *     number (ЕГН or ЛНЧ by checksum) required, birth date required unless the number is an ЕГН, `residence`, `role`
         *     and `notInStateCare: true` required, at most 20; when children are given, `children.count` and
         *     `children.disabled_count` are set from them (a different count sent with them is `children_count_mismatch`).
         *     Echoing a child's masked number (or its other parent's) back unchanged keeps the stored one, matched by the
         *     child's place in the list. The children are field-encrypted at rest as one JSON value. `spouse` (DX12b) is the
         *     spouse of Appendix 10 Part V (young-family relief): first and last name and the personal number (ЕГН or ЛНЧ)
         *     required when given, `loanSignedBy` `self`, `spouse` or `both` (т. 3); echoing its masked number back keeps the
         *     stored one. `repairedHome` is the address of the repaired home of Part VIII т. 3: `settlement` and `street`
         *     required when given, `postcode` four digits. An empty object is "not given". Both are field-encrypted at rest as
         *     one JSON value each and never sent to tax-engine (it reads the answer L7B for the spouse). Every problem is
         *     reported at once, by field path. V13 (flag `consent.health_data`): on a taxpayer's own case a child marked
         *     `disabled` or with a `disabilityDecision`, or a `children.disabled_count` above 0, needs the taxpayer's
         *     `health_data` consent: without it 403 `health_consent_required`. Without the consent the health details are not
         *     sent to tax-engine, and a withdrawal clears them (stored and in the history).
         */
        put: operations["putDetails"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/details/children": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What forms 2005 and 2006 need, for submission-service to print them pre-filled
         * @description The declarant (names and personal number of the details) and the children with their other parent and
         *     disability decision, at the case's current `caseVersion`. Personal numbers are whole only for the **owner in
         *     person** (`whole: true`); a delegate with `case:read` gets them masked to the last four characters, and the read
         *     is recorded like any delegate read of the details. `personalIdKind` (`EGN` or `LNCH`, form code 1 or 3) is told
         *     from the whole number. Not relayed by the BFF. `Cache-Control: no-store`; never logged.
         */
        get: operations["getChildrenDeclaration"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/computation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The computation of the case's current version
         * @description Builds tax-engine's `CaseInput` from the stored answers, the confirmed items (names, personal numbers and
         *     IBANs left out) and the details, calls `POST /v1/{year}/compute` and stores the result with the rule pack
         *     version in `computation`, keyed by (case, case version). While the case version is unchanged the stored
         *     result is returned without calling the engine; a result of an older version is never returned: any change
         *     to answers, items or details bumps the version and the next read computes again. The pack version in the
         *     stored result is the one the engine used at that time.
         */
        get: operations["getComputation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/progress": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The questionnaire's progress by block (AF57)
         * @description Flag `portal.questionnaire`; a firm's client's case only (404 `not_found` otherwise, and while the flag is off).
         *     The owner or a delegate with `case.read`. Blocks and counts are tax-engine's for the stored answers (a pure read:
         *     nothing is marked obsolete or stored); no answer value is returned. `locked` is true from
         *     `awaiting_client_approval` on, with `lockReason` `sent_for_approval`, `approved` or `filed`.
         */
        get: operations["getCaseProgress"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/submit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the questionnaire to the firm (AF57)
         * @description Flag `portal.questionnaire`; a firm's client's case only (404 otherwise). The owner in person (`case.manage`; a
         *     delegate gets 403 `owner_in_person_required`). Sets `submittedAt` (a second submit keeps the first time); 409
         *     `case_not_complete` while a required question is open, 409 `answers_locked` once the return went to her for
         *     approval. Her answers still change after a submit until the lock. No event: the firm reads `submittedAt` from the
         *     progress and follows the answers through `case.answered` and `case.status_changed`.
         */
        post: operations["submitQuestionnaire"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The plain summary of the latest computation (AF60)
         * @description Flag `portal.return_summary` (404 `not_found` while off for the taxpayer). The owner or a delegate with
         *     `case.read`. Read from the latest stored computation, whatever version it was computed for (`current` says
         *     whether it is of the case's version); 404 `computation_not_found` before the first one (`GET .../computation`
         *     makes it). Incomes are grouped by the engine's category (`kind` in lower case) with the label of the engine's
         *     step for the income, the gross per kind; reliefs with an allowed amount and the label of their step; `result`
         *     from the sign of `tax.result`. Labels and kinds come from the rule pack through the engine's result. Decimal
         *     strings in the year's `currency`. `paidOn` is her own note when she gave one.
         */
        get: operations["getReturnSummary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/paid-note": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Her note of the day she paid the tax (AF60)
         * @description Flag `portal.return_summary` (404 while off). The owner in person (`case.manage`; a delegate gets 403
         *     `owner_in_person_required`), also on a filed return. Her own note: nothing checks it with the NRA; it replaces an
         *     earlier one and is shown back in the summary. 400 `paid_on_invalid` for a day after today or before the tax year.
         */
        post: operations["notePaid"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/missing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What is still needed to finish (the "to finish" screen)
         * @description tax-engine's `missing` list for the current case (QUESTION, DOCUMENT and DETAIL entries, see
         *     contracts/computation/README.md) followed by filing's own DETAIL entries: `name` (first and last name),
         *     `egn`, `address`, and `iban` only when the computation result is a refund; then stored details that the country's
         *     check refuses today though it accepted them when saved (only `child_age_not_eligible`): `key` is the field's path
         *     (`children[0].personalId`), `refs` holds `problem:<code>`. Never for a return being filed, filed or over.
         *     The client opens a question by `/interview/<key>`, a document tile, or the details field named by `key`. Uses the stored computation of the
         *     current version (computing it when needed).
         */
        get: operations["getMissing"];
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
    "/v1/cases/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The timeline of the case (no names, no values)
         * @description PV19. Every recorded change of the case, oldest first (`case_history`, PV18): its gap-free number, kind, time,
         *     the case version after the change, a stable subject (question key, `docType:documentId`, `status`, request id,
         *     the restored version) and in what capacity the actor acted (`owner` in person, `delegate` under a grant,
         *     `staff` under break-glass, `system` without a request); never a name, never a value, except the two statuses
         *     of a `status_changed` entry. `complete` is false when the answers stored now cannot be rebuilt from the
         *     history (answered before the history was kept): comparisons then show only what the history holds and a
         *     restore is refused. For anyone who may read the case. Never cached.
         */
        get: operations["getCaseHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/versions/{from}/compare/{to}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Two versions of the case side by side (answers and form rows)
         * @description PV19. The answers in force at each version are rebuilt from the history (an obsolete answer is not in force)
         *     and compared by question key; the form rows are compared when both versions have a stored computation (a
         *     result is stored only for a version someone computed), else `formRows` is absent and
         *     `versionsWithoutComputation` names the versions without one. Amounts compare as decimals. Versions run from 0
         *     (the empty case) to the current one, else 404 `version_not_found`; `from` may be later than `to`. Values are
         *     shown to whoever may read the case, as the interview and the computation do; a delegate's comparison is
         *     announced as `case.data_accessed` (`answers`, and `computation` when form rows are compared). Never cached.
         */
        get: operations["compareCaseVersions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Apply the answers of an earlier version again, as a new version
         * @description PV19. The answers in force at `version` (earlier than the current one, else 404 `version_not_found`) are
         *     written again in one change: answers that differ are set (`answer_set`), answers not in force then are marked
         *     obsolete (`answer_obsoleted`, kept, PV17), preceded by one `version_restored` entry (subject = the version).
         *     The history stays append-only. The version moves by one like any change, so a ready, prepared, awaiting or
         *     approved return drops to `in_progress` and loses its prepared and approved marks. Documents and the
         *     taxpayer's details are not restored. 409 `nothing_to_restore` when that version's answers equal today's;
         *     409 `history_incomplete` when the history cannot rebuild the answers; without `If-Match` the version read is
         *     expected, so a change in between is 409 `case_changed`. A delegate within the grant (`case:write`) may restore;
         *     a locked case is 403 `case_locked`. The answers are not re-validated: the next interview step marks what no
         *     longer applies.
         */
        post: operations["restoreCaseVersion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/corrections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start a corrective return of a filed return (PV20)
         * @description Creates a new case of the same taxpayer and year, `kind: corrective`, linked to this filed case
         *     (`originalCaseId`) at its frozen version (`originalVersion`), and prefills it from that version: the answers
         *     in force, the details (sealed again for the new case) and the stored document values, as version 1, each with
         *     its history entry after a first `correction_started`. Not copied: computations, pending scans, document
         *     requests, approval marks. The correction then goes through the normal flow; the filed case stays `filed` and
         *     frozen. `POST /v1/cases` for the year now answers the correction. Records `case.created`.
         *
         *     Only a filed case (409 `case_not_filed`), one open correction (not filed, closed or abandoned) per filed case
         *     (409 `correction_already_open`), and only the latest return of the year (a filed correction is corrected
         *     next; else 409 `not_latest_return`). Whether the law still allows a correction is **not** checked here
         *     (`GET /v1/cases/{id}/correction` gives the phase of the rule pack's window, `[verify deadline]`): starting is
         *     never refused for a date. Decided on `case.status` (the filed case is not written, so its data lock does not
         *     apply): the owner, or a delegate with `filing:prepare` for the year.
         */
        post: operations["startCorrection"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/cases/{id}/correction": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The correction side of a case and the correction window of its year (PV20)
         * @description What a corrective case corrects, the open correction of a filed case, whether a correction can be started now
         *     (`canStart`; `blockedBy` says why not) and where today (Europe/Sofia) falls in the correction window of the
         *     year's rule pack: `replaces_original` until the filing deadline (a new full return replaces the filed one),
         *     `one_correction` until the correction limit, `nra_procedure` after it (ДОПК чл. 103-104), `unknown` when
         *     tax-engine could not answer. `noticeRequired` is true for every phase but `replaces_original`: the client
         *     says to check the deadline with the NRA. The dates are rule pack data, `[verify deadline]`. Never cached.
         */
        get: operations["getCorrectionState"];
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
         * Every case of the caller with what is stored for it, for "export my data" (M14)
         * @description Cases with answers, the details opened (decrypted) for the owner, the confirmed document values by
         *     document, and the last stored computation; V49: the case history with the values before and after (who made a
         *     change is a role, never an id), what a correction corrects, and the document requests as the person sees them in
         *     the app. Grants are identity-service's. Personal values are in clear: it is the owner's own copy.
         *     The caller's token `sub` is the only filter. `Cache-Control: no-store`. Only counts are logged.
         */
        get: operations["exportMyCases"];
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
    "/v1/approval-link/case": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The return a managed client's approval link is bound to (AC07)
         * @description Flag `accountant.client_approval_link` (targeted on the taxpayer; off: 404 `not_found`). No bearer token: the
         *     approval token identity-service issued after the link and the mailed code comes in `X-Approval-Token` (audience
         *     `taxfiller-approval-link`, which the shared bearer filter refuses everywhere else); missing or invalid 401. The case
         *     is the token's `apl.case`, never a URL value: another taxpayer's or workspace's 404 `case_not_found`; a case no longer
         *     in `awaiting_client_approval` at the bound version (any change bumps the version) 410 `approval_link_revoked`; a
         *     link that already decided 410 `approval_link_used`. Answers the year, country, currency, version, when it was sent,
         *     the headline values of the stored result of that version (`result`, null when none is stored) and the main form's
         *     rows; no name, identifier or answer. Records the read (`case.read`, actor `link:<id>`).
         */
        get: operations["getApprovalLinkCase"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/approval-link/decision": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The managed client approves or declines through the link (AC07)
         * @description As `GET /v1/approval-link/case` for the token and the binding. `approve` moves the case to `approved` as the
         *     taxpayer's approval (`approvedBy` the taxpayer, `case.approved` with the taxpayer as actor); `decline` sends it back
         *     to `in_progress` with the `reason` (required, at most 500 characters) as the status note, like the send-back. One
         *     decision per link (table `link_decision`, primary key, under the case row lock): a replay or a racing second
         *     decision is 410 `approval_link_used`. The decision record names the taxpayer as subject and `link:<id>` as actor
         *     (bundle `approval_link`); when it cannot be written the decision is refused (503 `audit_unavailable`). From
         *     `approved` the return goes on as any approved one.
         */
        post: operations["decideApprovalLink"];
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
        LinkDecisionRequest: {
            /** @enum {string} */
            decision: "approve" | "decline";
            /** @description Required with decline; never logged or put in an event */
            reason?: string | null;
        };
        LinkDecision: {
            /** Format: uuid */
            caseId: string;
            /** @enum {string} */
            decision: "approve" | "decline";
            /** @description `approved`, or `in_progress` after a decline */
            status: string;
            version: number;
        };
        LinkCase: {
            /** Format: uuid */
            caseId: string;
            taxYear: number;
            country: string;
            currency: string;
            version: number;
            status: string;
            /** Format: date-time */
            preparedAt: string | null;
            /** Format: uuid */
            preparationId: string | null;
            result: null | components["schemas"]["LinkResult"];
            /** @description The main form's rows of the stored result (`code`, `formRow`, `label`, `value`) */
            formRows: components["schemas"]["FormRow"][];
        };
        /** @description Headline values of the stored result, decimal strings; `result` below zero is a refund */
        LinkResult: {
            totalBase?: string | null;
            taxableBase?: string | null;
            taxDue?: string | null;
            withheld?: string | null;
            credits?: string | null;
            advancePaid?: string | null;
            result?: string | null;
        };
        FirmClientCaseRequest: {
            taxYear: number;
            /** @description ISO 3166-1 alpha-2 */
            country: string;
            /**
             * Format: uuid
             * @description The firm (practice-service) she shares the year with
             */
            firmId: string;
            /**
             * Format: uuid
             * @description The firm's client record of her
             */
            clientId: string;
        };
        CaseProgress: {
            blocks: {
                key: string;
                title: components["schemas"]["LocalText"] | null;
                /** @enum {string} */
                state: "done" | "current" | "todo";
            }[];
            answered: number;
            total: number;
            /** @description No required question is open */
            complete: boolean;
            /** Format: date-time */
            submittedAt: string | null;
            locked: boolean;
            /** @enum {string|null} */
            lockReason: "sent_for_approval" | "approved" | "filed" | null;
        };
        SummaryLine: {
            /** @description Incomes: the engine's category in lower case (employment, freelance, ...) */
            kind?: string;
            /** @description Reliefs: the rule's key (children, ...) */
            key?: string;
            label: components["schemas"]["LocalText"] | null;
            /** @description Decimal string */
            amount: string;
        };
        ReturnSummary: {
            /** Format: uuid */
            caseId: string;
            taxYear: number;
            /** @description The pack's currency of the year */
            currency: string;
            packVersion: string;
            /** Format: date-time */
            computedAt: string;
            /** @description The case version the computation is of */
            caseVersion: number;
            /** @description True when it is of the case's current version */
            current: boolean;
            incomes: components["schemas"]["SummaryLine"][];
            /** @description Tax withheld (`tax.withheld`), decimal string */
            withheld: string;
            reliefs: components["schemas"]["SummaryLine"][];
            result: {
                /** @enum {string} */
                kind: "to_pay" | "refund" | "nothing";
                /** @description Without its sign */
                amount: string;
            };
            /** @description Provisional parameters the result used */
            verify: string[];
            /**
             * Format: date
             * @description Her own note of the day she paid; absent without one
             */
            paidOn?: string;
        };
        PaidNoteRequest: {
            /** Format: date */
            paidOn: string;
        };
        /**
         * @description A server text in each of its languages (CY19): BCP-47 language tag to text, as tax-engine's `LocalText`
         *     (contracts/openapi/tax-engine.yaml). The languages are the rule pack's, the default first; a Bulgarian pack
         *     sends `bg` and `en`. The client shows the person's language, else English, else any.
         * @example {
         *       "bg": "Данък",
         *       "en": "Tax"
         *     }
         */
        LocalText: {
            [key: string]: string;
        };
        VersionInfo: {
            /** @example filing-service */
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
        FilingExport: {
            cases: {
                /** Format: uuid */
                id: string;
                taxYear: number;
                currency: string;
                status: string;
                version: number;
                rulePackVersion?: string | null;
                country?: components["schemas"]["Country"];
                /** @description The pack version the case is pinned to (CY09) */
                packVersion?: string | null;
                /** Format: date-time */
                createdAt: string;
                /** Format: date-time */
                updatedAt: string;
                outcome?: {
                    key?: string;
                    reason?: string;
                    questionKey?: string | null;
                } | null;
                answers: components["schemas"]["AnswerMap"];
                details?: {
                    firstName?: string | null;
                    middleName?: string | null;
                    lastName?: string | null;
                    egn?: string | null;
                    iban?: string | null;
                    address?: string | null;
                    phone?: string | null;
                    email?: string | null;
                    values?: {
                        [key: string]: string;
                    };
                    taxResidence?: string | null;
                    children?: components["schemas"]["Child"][];
                    spouse?: components["schemas"]["Spouse"] | null;
                    repairedHome?: components["schemas"]["HomeAddress"] | null;
                } | null;
                documents: {
                    /** Format: uuid */
                    documentId?: string;
                    docType?: string;
                    /** @enum {string} */
                    source?: "SCANNED" | "TYPED";
                    /** Format: date-time */
                    confirmedAt?: string;
                    fields?: components["schemas"]["StoredValueMap"];
                }[];
                computation?: {
                    caseVersion?: number;
                    rulePackVersion?: string;
                    /** Format: date-time */
                    computedAt?: string;
                    result?: {
                        [key: string]: unknown;
                    };
                } | null;
                /** @description `original` or `corrective` (an open enum) */
                kind: string;
                /**
                 * Format: uuid
                 * @description The filed case a correction corrects
                 */
                originalCaseId?: string | null;
                originalVersion?: number | null;
                /** @description The note the person wrote when they sent the return back */
                statusNote?: string | null;
                /**
                 * Format: date-time
                 * @description When the questionnaire went to the firm
                 */
                submittedAt?: string | null;
                /** Format: date-time */
                filedAt?: string | null;
                /** Format: date */
                paidOn?: string | null;
                /** @description Every change of the case, oldest first */
                history: components["schemas"]["ExportHistoryEntry"][];
                documentRequests: components["schemas"]["DocumentRequest"][];
            }[];
        };
        ExportHistoryEntry: {
            seq: number;
            /** @description As in the case timeline (`GET /v1/cases/{id}/history`) */
            kind: string;
            /** Format: date-time */
            at: string;
            caseVersion?: number | null;
            /** @description What changed: a question key, `docType:documentId`, a request id */
            subject?: string | null;
            /** @description `owner`, `delegate`, `staff` or `system` (an open enum) */
            actorRole: string;
            /** @description The value before the change; null when there was none */
            before?: unknown;
            /** @description The value after the change; null when it was removed */
            after?: unknown;
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /**
             * @description Stable. Seen here: unauthenticated, invalid_token, case_not_found, tax_year_not_supported,
             *     jurisdiction_not_supported (a country the pack registry does not list for the caller, CY09), jurisdiction_not_open (CY09: a new case in a year the registry lists as closed, or nothing open),
             *     unknown_question, validation_failed, malformed_request, case_changed, proposal_not_found,
             *     proposal_already_confirmed, proposal_not_confirmable, doc_type_required, unknown_document_type,
             *     unknown_field, unknown_status, illegal_transition, case_not_complete, case_not_editable, case_locked, owner_in_person_required, permission_missing,
             *     grant_year_mismatch, grant_expired, delegate_required, not_requester, request_not_found,
             *     request_item_not_found, request_not_open, request_item_not_open,
             *     the field codes listed under `FieldProblem`, the engine's answer codes
             *     (not_an_option, too_large, ...), engine_unavailable, internal_error. On the
             *     interview endpoints a tax-engine that cannot be reached is not mapped to a dedicated code: it
             *     surfaces as 500 `internal_error`; the computation and missing endpoints answer 503
             *     `engine_unavailable`.
             */
            code: string;
            detail?: string;
            requestId?: string;
            errors?: {
                field?: string;
                code?: string;
            }[];
        };
        /** @description Both optional (CY09); a missing one comes from the pack registry's default jurisdiction */
        CreateCaseRequest: {
            taxYear?: number;
            country?: components["schemas"]["Country"];
        };
        /**
         * @description ISO 3166-1 alpha-2 country of the tax return (CY01). Served on every case since CY09; absent from an older service means BG. In a request a lower-case code is accepted.
         * @default BG
         * @example BG
         */
        Country: string;
        /** @description The jurisdiction a return is pinned to (CY01, served by filing-service since CY09): country, tax year and rule pack version, with the pack's currency (from the registry when the case was opened). `languages` is reserved for the pack's languages and not served yet (CY17). Absent from an older service means country BG with the record's own taxYear and currency. */
        Jurisdiction: {
            country: components["schemas"]["Country"];
            taxYear: number;
            /** @description The rule pack version the case is pinned to (such as 2026.0.17): the registry's version when the case was opened, sent to tax-engine on compute. Null only for a case from before CY09 that no interview step has pinned yet */
            packVersion?: string | null;
            /** @description ISO 4217 code from the pack header */
            currency?: string;
            /** @description ISO 639-1 codes the pack's texts are written in; the first is the pack's own language */
            languages?: string[];
        };
        Case: {
            /** Format: uuid */
            id: string;
            /**
             * Format: uuid
             * @description Whose case it is (the owner's token `sub`), so a service holding the caller's token (submission-service) can decide on it with the shared decision function (PV06)
             */
            taxpayerId?: string;
            taxYear: number;
            country?: components["schemas"]["Country"];
            jurisdiction?: components["schemas"]["Jurisdiction"];
            /** @description ISO 4217: the rule pack's currency when the case was opened (pack.yaml, CY06; BG 2026: EUR) */
            currency: string;
            /**
             * @description Reachable today in_progress, ready_for_review, prepared, awaiting_client_approval, approved, filed (PV20, marked by the taxpayer) and abandoned; filing, correcting and closed are not reached (SKILL.md "Status machine").
             * @enum {string}
             */
            status: "in_progress" | "ready_for_review" | "prepared" | "awaiting_client_approval" | "approved" | "filing" | "filed" | "correcting" | "closed" | "abandoned";
            /** @description Why the client sent the return back (`awaiting_client_approval` to `in_progress`, PV11); cleared by the next status change. Never in an event or a log */
            statusNote?: string | null;
            /** @description Bumped by every change of the case data (answers, items, details); a status transition does not bump it. Send it in If-Match */
            version: number;
            /**
             * Format: uuid
             * @description Who sent the return to the client (N07; `act.sub` of the move to `awaiting_client_approval`, else `sub`); cleared, with the approval, when the case drops back to `in_progress` (any data change, or the client's send-back). An id only, never a name
             */
            preparedBy?: string | null;
            /**
             * Format: date-time
             * @description When it was sent to the client (N07)
             */
            preparedAt?: string | null;
            /**
             * Format: uuid
             * @description The client (`sub`) who approved it (N07); cleared by any change to the case data
             */
            approvedBy?: string | null;
            /**
             * Format: date-time
             * @description When the client approved it (N07)
             */
            approvedAt?: string | null;
            /**
             * @description `corrective` for a correction of a filed return (PV20); absent from an older service means `original`
             * @enum {string}
             */
            kind?: "original" | "corrective";
            /**
             * Format: uuid
             * @description The filed case a correction corrects (PV20); null for an original
             */
            originalCaseId?: string | null;
            /** @description The frozen version of that case the correction was prefilled from (PV20) */
            originalVersion?: number | null;
            /**
             * Format: uuid
             * @description The taxpayer (`sub`) who marked the return filed (PV20); an id only
             */
            filedBy?: string | null;
            /**
             * Format: date-time
             * @description When the return was marked filed (PV20)
             */
            filedAt?: string | null;
            /**
             * Format: uuid
             * @description AF57: the firm a firm's client fills the questionnaire for (her own case, shared by a firm grant); null for self-filing
             */
            firmId?: string | null;
            /**
             * Format: uuid
             * @description AF57: the firm's client record of her; set together with `firmId`
             */
            firmClientId?: string | null;
            /**
             * @description The stop screen the case's interview ended in (J20), else null. Saved when an interview step ends in a
             *     rule pack outcome, cleared when an answer change leaves a question open again; revisiting an earlier
             *     question with `?at=` leaves it as it is. Keys only; the title and text come from `step.outcome`.
             */
            outcome?: components["schemas"]["SavedOutcome"] | null;
        };
        CorrectionState: {
            /** Format: uuid */
            caseId: string;
            /** @enum {string} */
            kind: "original" | "corrective";
            /**
             * Format: uuid
             * @description What this correction corrects
             */
            originalCaseId?: string | null;
            originalVersion?: number | null;
            /**
             * Format: uuid
             * @description The open correction of this case
             */
            openCorrectionId?: string | null;
            /** @description True when a correction of this case can be started now */
            canStart: boolean;
            /** @enum {string|null} */
            blockedBy?: "case_not_filed" | "correction_already_open" | "not_latest_return" | null;
            /** @enum {string} */
            phase: "replaces_original" | "one_correction" | "nra_procedure" | "unknown";
            /** @description Show "check the deadline with the NRA" (every phase but `replaces_original`) */
            noticeRequired: boolean;
            window?: components["schemas"]["CorrectionWindow"] | null;
        };
        /** @description The rule pack's correction window of the case's tax year (tax-engine `corrections`, `[verify deadline]`) */
        CorrectionWindow: {
            /** Format: date */
            filingDeadline: string;
            /** Format: date */
            correctionLimit: string;
            legalRef: string;
            verify: boolean;
        };
        DocumentRequestCreate: {
            items: {
                /** @description A document kind of the year's rule pack (`RequiredDocument.docType`) */
                docType: string;
                /** @description Optional short note for the client; blank is no note */
                note?: string;
            }[];
        };
        DismissRequestItem: {
            /** @enum {string} */
            reason: "dont_have" | "not_applicable" | "other";
        };
        DocumentRequestItem: {
            /** Format: uuid */
            id: string;
            docType: string;
            note?: string | null;
            /** @enum {string} */
            status: "requested" | "received" | "dismissed";
            /** @enum {string|null} */
            dismissReason?: "dont_have" | "not_applicable" | "other" | null;
            /** Format: uuid */
            receivedDocumentId?: string | null;
            /** Format: date-time */
            updatedAt: string;
        };
        DocumentRequest: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            caseId: string;
            /**
             * Format: uuid
             * @description The delegate who asked (`act.sub`)
             */
            requestedBy: string;
            /** @enum {string} */
            status: "open" | "complete" | "cancelled";
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            items: components["schemas"]["DocumentRequestItem"][];
        };
        CaseTimeline: {
            /** @description The case version now */
            caseVersion: number;
            /** @description False when the answers stored now cannot be rebuilt from the history */
            complete: boolean;
            entries: components["schemas"]["TimelineEntry"][];
        };
        TimelineEntry: {
            /** @description Gap-free number per case, from 1 */
            seq: number;
            /** @enum {string} */
            kind: "answer_set" | "answer_cleared" | "answer_obsoleted" | "details_changed" | "document_confirmed" | "document_removed" | "status_changed" | "computation_stored" | "document_requested" | "document_request_cancelled" | "document_request_item_dismissed" | "version_restored" | "correction_started";
            /** Format: date-time */
            at: string;
            /** @description The case version after the change */
            caseVersion?: number;
            /** @description A stable key: question key, `docType:documentId`, `status`, a request id, the restored version, the corrected case id; never a personal value */
            subject?: string;
            /** @enum {string} */
            actorRole: "owner" | "delegate" | "staff" | "system";
            /** @description Only on `status_changed` */
            statusFrom?: string;
            /** @description Only on `status_changed` */
            statusTo?: string;
        };
        AnswerDiff: {
            /** @description The question key */
            key: string;
            /** @enum {string} */
            change: "added" | "removed" | "changed";
            /** @description The answer at the earlier version (absent when there was none) */
            before?: unknown;
            /** @description The answer at the later version (absent when there is none) */
            after?: unknown;
        };
        FormRowDiff: {
            /** @description The row code of the year's form model */
            code: string;
            /** @description The row's label as the engine gave it */
            label?: {
                bg: string;
                en: string;
            };
            /** @enum {string} */
            change: "added" | "removed" | "changed";
            /** @description Decimal string */
            before?: string;
            /** @description Decimal string */
            after?: string;
        };
        VersionComparison: {
            from: number;
            to: number;
            complete: boolean;
            answers: components["schemas"]["AnswerDiff"][];
            /** @description Absent when either version has no stored computation */
            formRows?: components["schemas"]["FormRowDiff"][];
            versionsWithoutComputation: number[];
        };
        RestoreRequest: {
            /** @description The earlier case version whose answers apply again */
            version: number;
        };
        RestoreResponse: {
            case: components["schemas"]["Case"];
            fromVersion: number;
            /** @description How many answers were set or marked obsolete */
            changed: number;
        };
        DocumentRequestList: {
            requests: components["schemas"]["DocumentRequest"][];
        };
        SavedOutcome: {
            /** @description The outcome's key in the rule pack */
            key: string;
            /** @enum {string} */
            reason: "noReturn" | "notCovered" | "handoff";
            /** @description The question that decided it (`step.outcomeQuestion`) */
            questionKey?: string | null;
            /** @description The rule pack version that produced it */
            packVersion?: string | null;
        };
        TransitionRequest: {
            /** @description A status name; see Case.status. Anything outside the transitions listed on the operation is 409 illegal_transition */
            to: string;
            /** @description Only with the client's send-back (`awaiting_client_approval` to `in_progress`); blank is no note */
            note?: string;
        };
        AnswerRequest: {
            /**
             * @description The answer; its JSON type follows the question type (string, array of strings, integer, decimal
             *     string for money). Must not be null.
             */
            value: components["schemas"]["AnswerValue"];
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
        Option: {
            value: string;
            label: components["schemas"]["LocalText"];
            /** @description Picking it clears the others on a multi-choice question ("None of these") */
            exclusive?: boolean;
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
        /** @description Every applicable question of one block, in pack order. filing-service adds `values` to the engine's page. */
        BlockPage: {
            block: string;
            questions: components["schemas"]["Question"][];
            /** @description Added by filing-service, not by tax-engine. Stored answers of the page's questions by key; keys without an answer are absent. */
            values: components["schemas"]["AnswerMap"];
        };
        InterviewResponse: {
            case: components["schemas"]["Case"];
            /** @description tax-engine `InterviewStep`, unchanged (the same schema in tax-engine.yaml); `outcome.reason` and `outcomeQuestion` come through */
            step: components["schemas"]["InterviewStep"];
            /** @description Stored answer to the question being asked, when the user revisits it; else null */
            currentValue?: components["schemas"]["AnswerValue"] | null;
            /** @description All stored answers by question key */
            answers: components["schemas"]["AnswerMap"];
        };
        /** @description tax-engine `RequiredDocument`, unchanged */
        RequiredDocument: {
            docType: string;
            required: boolean;
            count?: number | null;
            title?: {
                [key: string]: string;
            };
            help?: {
                [key: string]: string;
            };
            because: string[];
            /** @description More than `count` may be added: the app offers "add another" (J08) */
            repeatable?: boolean;
            /** @description The text field that names one document in a list */
            labelField?: string;
        };
        CaseDocument: {
            /** Format: uuid */
            documentId: string;
            docType?: string;
            /** @enum {string} */
            source: "SCANNED" | "TYPED";
            /** @enum {string} */
            status: "proposed" | "confirmed" | "failed";
            warnings: components["schemas"]["Warnings"];
            /**
             * Format: date-time
             * @description When the entry last changed
             */
            at: string;
            /**
             * @description A short name for the document, the stored value of its type's `labelField` ("Acme Ltd"). The only
             *     field value the list carries; absent when the type has none or it is not filled in (J08).
             */
            label?: string;
            /**
             * @description TX21: the type the person put the document under (`PUT .../placement`). Absent until they decided and
             *     once values are stored: `docType` is then the type of the values.
             */
            placedType?: string;
            /**
             * @description TX21: true when the year's rule pack has no such type, so the return takes nothing from the document (an
             *     invoice, a letter of an authority). Only on a document without stored values; absent when it has one.
             */
            outsideReturn?: boolean;
        };
        PlacementRequest: {
            /** @example sb_45_1 */
            docType: string;
        };
        DocumentPlacement: {
            /** Format: uuid */
            documentId: string;
            /** @description The type the document is kept under now */
            docType: string;
            /** @description The type the scanner read; absent when it recognised none */
            readType?: string;
        };
        DocumentValues: {
            /** Format: uuid */
            documentId: string;
            docType: string;
            /** @enum {string} */
            source: "SCANNED" | "TYPED";
            /** @description Stored values by field key, in the stored form (money as decimal text) */
            values: components["schemas"]["StoredValueMap"];
        };
        /**
         * @description Today one kind: `{"code":"year_mismatch","documentYear":2022,"caseYear":2026}` when the document's
         *     tax year differs from the case's. Empty for `TYPED`.
         */
        Warnings: components["schemas"]["Warning"][];
        /**
         * @description One warning on a proposal. Today one kind, `year_mismatch` with `documentYear` and `caseYear`
         *     (filing-service `Proposals.warningsFor`); a reader ignores a code it does not know.
         */
        Warning: {
            /** @example year_mismatch */
            code: string;
            documentYear?: number;
            caseYear?: number;
        } & {
            [key: string]: unknown;
        };
        /** @description The outcome of one template check on a field (document-service `checks.run_checks`; skipped checks leave no entry) */
        FieldCheck: {
            name: string;
            /** @enum {string} */
            status: "passed" | "failed";
        };
        /**
         * @description A value typed or confirmed for one field, by the field's type: text (text, money as a decimal string, date,
         *     year, eik, egn, iban, choice), a boolean (checkbox) or an integer (year). Null or blank means "nothing typed"
         *     for an optional field.
         */
        FieldInput: string | boolean | number | null;
        /** @description Field key (A-Z a-z 0-9 _ . -, up to 60) to the value */
        FieldInputMap: {
            [key: string]: components["schemas"]["FieldInput"];
        };
        /** @description A stored field value in its stored form (checkbox a boolean, everything else text; money as decimal text) */
        StoredFieldValue: string | boolean;
        /** @description Stored values by field key */
        StoredValueMap: {
            [key: string]: components["schemas"]["StoredFieldValue"];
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
        /** @description A row of the main form from the stored result (tax-engine `FormRow`, `refs` left out here) */
        FormRow: {
            /** @description Stable code from the year's form.yaml, such as `main.IV.tax_due` */
            code: string;
            formRow?: string | null;
            label: components["schemas"]["LocalText"];
            /** @description A decimal amount with 2 places */
            value: string;
        };
        ProposalField: {
            key: string;
            label: components["schemas"]["LocalText"];
            /** @description text, money, date, year, eik, egn, iban or checkbox */
            type: string;
            required: boolean;
            /** @description The scanner's value; absent when not found */
            value?: string | boolean;
            confidence: number;
            /** @description Zero-based */
            page?: number;
            /** @description x0, y0, x1, y1 relative to the page image (0..1) */
            bbox?: number[];
            checks?: components["schemas"]["FieldCheck"][];
        };
        Proposal: {
            /** Format: uuid */
            documentId: string;
            /** @enum {string} */
            status: "pending" | "confirmed" | "discarded" | "failed";
            docType?: string;
            /** @description Why it failed, when it did (document-service `reason`) */
            reason?: string;
            /** Format: date-time */
            receivedAt: string;
            fields: components["schemas"]["ProposalField"][];
            warnings: components["schemas"]["Warnings"];
        };
        ConfirmRequest: {
            /** @description Field key to confirmed value (blank values of optional fields are skipped) */
            fields?: {
                [key: string]: components["schemas"]["FieldInput"];
            };
        };
        ManualRequest: {
            docType: string;
            fields?: {
                [key: string]: unknown;
            };
        };
        PutDetailsRequest: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            /** @description ЕГН or ЛНЧ; the masked value from a GET keeps the stored one */
            egn?: string | null;
            /** @description Bulgarian IBAN */
            iban?: string | null;
            address?: string | null;
            phone?: string | null;
            email?: string | null;
            /** @description Computation inputs by key; counts as integers, amounts as decimal strings or numbers */
            details?: {
                [key: string]: string | number;
            };
            /** @enum {string|null} */
            taxResidence?: "BG" | "EU_EEA" | null;
            children?: components["schemas"]["Child"][] | null;
            spouse?: components["schemas"]["Spouse"] | null;
            repairedHome?: components["schemas"]["HomeAddress"] | null;
        };
        /**
         * @description The spouse for the young-family relief (чл. 22а), Appendix 10 Part V т. 3 and т. 6 (DX12b). The personal number is
         *     masked when shown unless revealed. Whether the spouse claims the relief is the answer L7B, not a field here.
         */
        Spouse: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            /** @description ЕГН or ЛНЧ */
            personalId?: string | null;
            /**
             * @description Who signed the mortgage contract (т. 3)
             * @enum {string|null}
             */
            loanSignedBy?: "self" | "spouse" | "both" | null;
        };
        /** @description The address of the repaired home (чл. 22е), Appendix 10 Part VIII т. 3.1 to 3.5 (DX12b); one per return. */
        HomeAddress: {
            /** @description Област (т. 3.1) */
            region?: string | null;
            /** @description Община (т. 3.2) */
            municipality?: string | null;
            /** @description Town or village (т. 3.3) */
            settlement?: string | null;
            postcode?: string | null;
            /** @description Street, number, block, entrance, flat (т. 3.5) */
            street?: string | null;
        };
        /** @description One child of forms 2005 and 2006 (Part II т. 1 to 7). Personal numbers are masked when shown unless revealed. */
        Child: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            /** @description ЕГН or ЛНЧ */
            personalId?: string | null;
            /** Format: date */
            birthDate?: string | null;
            /** @enum {string|null} */
            residence?: "BG" | "EU_EEA" | null;
            /**
             * @description The declarant's role on 31 December, form Part II т. 1 to 6
             * @enum {string|null}
             */
            role?: "parent" | "foster_parent" | "guardian" | "relative_family" | "parent_after_divorce" | "parent_unmarried" | null;
            /** @description Statement т. 6.8 */
            notInStateCare?: boolean | null;
            /** @description 50% or more disability; the child is on form 2006 too */
            disabled?: boolean | null;
            disabilityDecision?: {
                number?: string | null;
                /** Format: date */
                date?: string | null;
                /** Format: date */
                validUntil?: string | null;
            } | null;
            otherParent?: {
                firstName?: string | null;
                middleName?: string | null;
                lastName?: string | null;
                personalId?: string | null;
            } | null;
        };
        DeclaredPerson: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            personalId?: string | null;
            /** @enum {string|null} */
            personalIdKind?: "EGN" | "LNCH" | null;
        };
        ChildrenDeclaration: {
            caseVersion: number;
            /** @description True when the personal numbers are whole (owner in person) */
            whole: boolean;
            declarant: components["schemas"]["DeclaredPerson"];
            taxResidence?: string | null;
            children: {
                person: components["schemas"]["DeclaredPerson"];
                /** Format: date */
                birthDate?: string | null;
                residence?: string | null;
                role?: string | null;
                notInStateCare?: boolean | null;
                disabled: boolean;
                disabilityDecision?: {
                    number?: string | null;
                    date?: string | null;
                    validUntil?: string | null;
                } | null;
                otherParent?: components["schemas"]["DeclaredPerson"] | null;
            }[];
        };
        DetailsFields: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            egn?: string | null;
            iban?: string | null;
            address?: string | null;
            phone?: string | null;
            email?: string | null;
            /** @description Keys as in PutDetailsRequest; every value is text ("2", "150.50") */
            details: {
                [key: string]: string;
            };
            taxResidence?: string | null;
            /** @description The children of forms 2005 and 2006; personal numbers masked like `egn` unless revealed */
            children?: components["schemas"]["Child"][];
            /** @description The spouse of Appendix 10 Part V; the personal number masked like `egn` unless revealed */
            spouse?: components["schemas"]["Spouse"] | null;
            repairedHome?: components["schemas"]["HomeAddress"] | null;
        };
        DetailsResponse: {
            case: components["schemas"]["Case"];
            /** @description What is saved; the personal number is masked unless revealed */
            stored: components["schemas"]["DetailsFields"];
            /** @description From confirmed documents, only while nothing is stored */
            suggested?: components["schemas"]["DetailsFields"] | null;
        };
        ComputationResponse: {
            /** @description The case version this result belongs to */
            caseVersion: number;
            rulePackVersion: string;
            /** @description SHA-256 of the rule pack files that produced the result (PV17); null for a result stored before it was kept */
            rulePackChecksum?: string | null;
            /** Format: date-time */
            computedAt: string;
            /** @description tax-engine's `Computation` unchanged (contracts/computation/README.md) */
            computation: {
                [key: string]: unknown;
            };
            /** @description The pack version the case is pinned to (CY09); null for an older case not pinned yet */
            pinnedPackVersion?: string | null;
            /**
             * @description `pack_version_not_served` when `rulePackVersion` (what produced the result) is not the pinned version: tax-engine serves only its current version of a year until pinned versions can be loaded (CY08). The result is kept with the version that produced it; the client may say the rules were updated since the return was started. Null otherwise
             * @enum {string|null}
             */
            packNotice?: "pack_version_not_served" | null;
        };
        MissingEntry: {
            /** @enum {string} */
            kind: "QUESTION" | "DOCUMENT" | "DETAIL";
            /** @description A question key, a document type, or a details field (name, egn, address, iban, an engine key such as children.count, or the path of a stored detail to correct such as children[0].personalId) */
            key: string;
            reason: {
                bg: string;
                en: string;
            };
            refs: string[];
        };
        MissingResponse: {
            case: components["schemas"]["Case"];
            currency: string;
            missing: components["schemas"]["MissingEntry"][];
        };
        StoredValue: {
            key: string;
            /** @description Normalized value (money as decimal string, date as YYYY-MM-DD) */
            value?: unknown;
        };
        ConfirmManyResult: {
            case: components["schemas"]["Case"];
            confirmed: string[];
            alreadyConfirmed: string[];
            /** @description No proposal yet; ask again shortly */
            waiting: string[];
            /** @description Left pending, to check one by one */
            refused: {
                /** Format: uuid */
                documentId: string;
                code: string;
                /** @description The field key when one value was refused */
                field?: string;
            }[];
        };
        Items: {
            case: components["schemas"]["Case"];
            /** Format: uuid */
            documentId: string;
            docType: string;
            /** @description The document id (confirmed proposal) or the literal `typed` */
            source: string;
            items: components["schemas"]["StoredValue"][];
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
        /** @description Error (problem details with a stable `code`) */
        Problem: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `case_changed`: someone else changed this return; reload the step */
        CaseChanged: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /**
         * @description A value is not acceptable. `code` is one of invalid_money, invalid_year, invalid_date, invalid_egn,
         *     invalid_eik, invalid_iban, invalid_checkbox, invalid_text, unknown_field_type, unknown_field,
         *     required, or `unknown_document_type`. For field problems `detail` holds the field key; the value
         *     is never echoed.
         */
        FieldProblem: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        CaseId: string;
        DocumentId: string;
        RequestId: string;
        RequestItemId: string;
        /** @description `block` adds `step.page` (every applicable question of the current question's block, with the stored answer of each in `page.values`) for clients that show a block per page. Any other value is ignored. */
        View: "block";
        /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
        IfMatch: string;
        /** @description identity-service's approval token of a link (AC07); never a bearer token */
        ApprovalToken: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listCases: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cases */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"][];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createCase: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateCaseRequest"];
            };
        };
        responses: {
            /** @description The case */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            /** @description `tax_year_not_supported`, `jurisdiction_not_supported` (a country the registry does not list, CY09), `validation_failed` or `malformed_request` */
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
            404: components["responses"]["Problem"];
            /** @description `jurisdiction_not_open`: the year is closed for new cases, or nothing is open (CY09) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `engine_unavailable` (the registry could not be read, CY09), `slots_unavailable` (AC06) or `audit_unavailable` */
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
    createFirmClientCase: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmClientCaseRequest"];
            };
        };
        responses: {
            /** @description The new case */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            /** @description `validation_failed` (all four fields are required), `tax_year_not_supported` or `malformed_request` */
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
            /** @description `not_found`: the flag `portal.questionnaire` is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `case_exists` (with `caseId`), `grant_required` or `jurisdiction_not_open` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `keys_unavailable` (flag `privacy.taxpayer_keys` off for her), `grants_unavailable`, `engine_unavailable` or `audit_unavailable` */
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
    getCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The case */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteCase: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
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
            404: components["responses"]["Problem"];
            /** @description `case_changed` (the `If-Match` version is not the stored one, or is unreadable), `case_not_deletable` or `case_held_by_workspace` */
            409: {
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
    transitionCase: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TransitionRequest"];
            };
        };
        responses: {
            /** @description The case with its new status (same version) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            /** @description `unknown_status` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `owner_in_person_required`: only the taxpayer in person may approve, send back or abandon; a delegate outside its grant gets `permission_missing` (also without `filing:prepare` when sending to the client), `grant_year_mismatch` or `grant_expired` (grant ended or revoked, PV11) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["DenyProblem"];
                };
            };
            404: components["responses"]["Problem"];
            /** @description `case_changed`, `illegal_transition` or `case_not_complete` */
            409: {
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
    getInterview: {
        parameters: {
            query?: {
                /** @description Question key to revisit (Back). A value that is not a plausible key is ignored. */
                at?: string;
                /** @description `block` adds `step.page` (every applicable question of the current question's block, with the stored answer of each in `page.values`) for clients that show a block per page. Any other value is ignored. */
                view?: components["parameters"]["View"];
            };
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Case, step and stored answers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InterviewResponse"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getStoredAnswers: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Case and stored answers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        case: components["schemas"]["Case"];
                        /** @description All stored answers by question key */
                        answers: components["schemas"]["AnswerMap"];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    putAnswer: {
        parameters: {
            query?: {
                /** @description `block` adds `step.page` (every applicable question of the current question's block, with the stored answer of each in `page.values`) for clients that show a block per page. Any other value is ignored. */
                view?: components["parameters"]["View"];
            };
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
                key: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AnswerRequest"];
            };
        };
        responses: {
            /** @description Case (new version), the next step and stored answers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InterviewResponse"];
                };
            };
            /**
             * @description `unknown_question` (key malformed or unknown), an engine validation code, or `required`
             *     when `value` is null.
             */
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
            404: components["responses"]["Problem"];
            409: components["responses"]["CaseChanged"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    requiredDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description See tax-engine.yaml `RequiredDocument` */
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listCaseDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Documents */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: components["schemas"]["CaseDocument"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getProposal: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The proposal */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Proposal"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            /** @description `case_not_found` or `proposal_not_found` */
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
    confirmProposal: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfirmRequest"];
            };
        };
        responses: {
            /** @description Stored items and the case with its new version */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Items"];
                };
            };
            400: components["responses"]["FieldProblem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            /** @description `case_not_found` or `proposal_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `proposal_already_confirmed`, `proposal_not_confirmable` (no document type, or not pending) or `case_changed` */
            409: {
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
    confirmManyProposals: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    documentIds: string[];
                };
            };
        };
        responses: {
            /** @description What was confirmed and what was left, with the case after the write */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConfirmManyResult"];
                };
            };
            /** @description `validation_failed`: no document or more than 500 */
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
            /** @description `case_not_found`, or `not_found` while the flag is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `case_changed` */
            409: {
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
    documentFields: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
                docType: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description tax-engine `DocumentFields`, unchanged */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentFields"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            /** @description `case_not_found` or `document_type_unknown` */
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
    getDocumentValues: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The stored values */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentValues"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    removeDocument: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The case with its new version */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["CaseChanged"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    enterDocumentManually: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ManualRequest"];
            };
        };
        responses: {
            /** @description Stored items and the case with its new version */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Items"];
                };
            };
            /** @description `doc_type_required` or a field problem (see `FieldProblem`) */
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
            404: components["responses"]["Problem"];
            /** @description `proposal_already_confirmed` or `case_changed` */
            409: {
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
    placeDocument: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlacementRequest"];
            };
        };
        responses: {
            /** @description Where the document is now */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentPlacement"];
                };
            };
            /** @description `doc_type_required`: no usable type key */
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
            404: components["responses"]["Problem"];
            /** @description `proposal_already_confirmed`: values of this document are in the return; remove it first */
            409: {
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
    listDocumentRequests: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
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
                    "application/json": components["schemas"]["DocumentRequestList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createDocumentRequest: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DocumentRequestCreate"];
            };
        };
        responses: {
            /** @description The request with its items */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentRequest"];
                };
            };
            /** @description `validation_failed` or `unknown_document_type` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `delegate_required` (the client asks themself), or a deny reason (`DenyReason`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    dismissDocumentRequestItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
                requestId: components["parameters"]["RequestId"];
                itemId: components["parameters"]["RequestItemId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DismissRequestItem"];
            };
        };
        responses: {
            /** @description The request after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            /** @description `case_not_found`, `request_not_found` or `request_item_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `request_item_not_open` or `request_not_open` */
            409: {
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
    cancelDocumentRequest: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The cancelled request */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentRequest"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `not_requester`, or a deny reason (`DenyReason`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `case_not_found` or `request_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `request_not_open` */
            409: {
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
    getDetails: {
        parameters: {
            query?: {
                /** @description `egn` shows the personal number whole (owner in person only). Any other value is ignored. */
                reveal?: string;
            };
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The details */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DetailsResponse"];
                };
            };
            401: components["responses"]["Problem"];
            /** @description `owner_in_person_required`: a delegate asked for the whole personal number; `permission_missing` / `grant_year_mismatch`: a delegate outside its grant (PV06) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["DenyProblem"];
                };
            };
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    putDetails: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutDetailsRequest"];
            };
        };
        responses: {
            /** @description The saved details (personal number masked) and the case with its new version */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DetailsResponse"];
                };
            };
            /**
             * @description `validation_failed` with `errors[{field, code}]`. Fields: `firstName`, `middleName`, `lastName`, `egn`,
             *     `iban`, `address`, `phone`, `email`, `details.<key>`, `taxResidence`, `children`, `children[i].<field>`
             *     (`otherParent.<field>` and `disabilityDecision.<field>` below it), `spouse.<field>`, `repairedHome.<field>`.
             *     Codes: invalid_name, invalid_egn, invalid_iban, iban_not_bulgarian, invalid_address, invalid_phone,
             *     invalid_email, invalid_count, invalid_money, unknown_detail, exceeds_children_count, children_count_mismatch,
             *     invalid_residence, invalid_role, invalid_date, invalid_text, required, child_in_state_care, too_many_children,
             *     invalid_choice, invalid_postcode, child_age_not_eligible (the birth date gives no relief in the tax year). Values
             *     are never echoed.
             */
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
            404: components["responses"]["Problem"];
            409: components["responses"]["CaseChanged"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getChildrenDeclaration: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The declaration data */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChildrenDeclaration"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getComputation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The computation */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ComputationResponse"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["CaseChanged"];
            /** @description `engine_unavailable`: tax-engine could not answer; nothing is stored, repeat the call; or `audit_unavailable` (see AuditUnavailable) */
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
    getCaseProgress: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The progress */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseProgress"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    submitQuestionnaire: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Submitted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_not_complete` or `answers_locked` (with `reason`) */
            409: {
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
    getReturnSummary: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The summary */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReturnSummary"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    notePaid: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PaidNoteRequest"];
            };
        };
        responses: {
            /** @description Noted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description `paid_on_invalid` or `malformed_request` */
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
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getMissing: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The missing items */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MissingResponse"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["CaseChanged"];
            /** @description `engine_unavailable`; or `audit_unavailable` (see AuditUnavailable) */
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
    getCaseHistory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The timeline */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseTimeline"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    compareCaseVersions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
                from: number;
                to: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The differences */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VersionComparison"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            /** @description `case_not_found` or `version_not_found` */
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
    restoreCaseVersion: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the caller last saw, e.g. `"7"`. A mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RestoreRequest"];
            };
        };
        responses: {
            /** @description The case after the restore */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RestoreResponse"];
                };
            };
            /** @description `validation_failed`: no version */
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
            /** @description `case_not_found` or `version_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `case_changed`, `case_not_editable`, `nothing_to_restore` or `history_incomplete` */
            409: {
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
    startCorrection: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The new corrective case */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_not_filed`, `correction_already_open` or `not_latest_return` */
            409: {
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
    getCorrectionState: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The correction state */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorrectionState"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    exportMyCases: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's cases (an empty list when there are none) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FilingExport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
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
    getApprovalLinkCase: {
        parameters: {
            query?: never;
            header?: {
                /** @description identity-service's approval token of a link (AC07); never a bearer token */
                "X-Approval-Token"?: components["parameters"]["ApprovalToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The bound return */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkCase"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
        };
    };
    decideApprovalLink: {
        parameters: {
            query?: never;
            header?: {
                /** @description identity-service's approval token of a link (AC07); never a bearer token */
                "X-Approval-Token"?: components["parameters"]["ApprovalToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LinkDecisionRequest"];
            };
        };
        responses: {
            /** @description Decided */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkDecision"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
}
