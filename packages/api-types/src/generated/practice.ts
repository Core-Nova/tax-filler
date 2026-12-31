/**
 * GENERATED from contracts/openapi/practice.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/clients": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List client groups
         * @description Firm-scoped page of client group records with per-status counts on the first page.
         */
        get: operations["listClientGroups"];
        put?: never;
        /** Create a client group */
        post: operations["createClientGroup"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/clients/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a client group */
        get: operations["getClientGroup"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Edit a client group
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateClientGroup"];
        trace?: never;
    };
    "/v1/clients/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a client group to another status
         * @description Moves the client group: `to: leaving` starts offboarding (input `handoverDate`), `to: former` finishes the handover, `to: client` takes a former client back. `prospect` becomes `client` when the proposal is signed and the AML file approved (events), not here. V47: `to: lost` closes a prospect that will not become a client and `to: prospect` reopens it; compliance-service keeps its AML file for the legal period from then. Losing or resetting a public-page lead does the same to its prospect.
         */
        post: operations["transitionClientGroup"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/clients/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a client group */
        get: operations["listClientGroupHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/clients/{id}/service-suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Services a client could need, with the reason
         * @description TX04, flag `firm.service_catalogue` (off: 404). From the facts of the client group's entities (kind, VAT, employees, dormant) and the catalogue's rules, without the services an entity is engaged for already. Nothing is made: a person decides. `missingFacts` says what nobody entered.
         */
        get: operations["getServiceSuggestions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/clients/bulk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Act on several client groups (assign)
         * @description Action `assign` with `input` {leadId, backupId, teamIds}. Partial success is reported per id.
         */
        post: operations["bulkClientGroup"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/entities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List entitys
         * @description Firm-scoped page of entity records with per-status counts on the first page.
         */
        get: operations["listEntitys"];
        put?: never;
        /** Create a entity */
        post: operations["createEntity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/entities/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a entity */
        get: operations["getEntity"];
        put?: never;
        post?: never;
        /**
         * Delete a entity
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deleteEntity"];
        options?: never;
        head?: never;
        /**
         * Edit a entity
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateEntity"];
        trace?: never;
    };
    "/v1/entities/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a entity to another status
         * @description Moves the entity to another status; `actions` on the record lists what is allowed now.
         */
        post: operations["transitionEntity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/entities/{id}/filing-authority": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who may file for an entity
         * @description AF33, flag `firm.authorities` (off: 404). Derived from the powers of attorney of the entity, never stored: a power
         *     counts when it is registered (`active`, or `renewing` until it runs out), not past its expiry, covers the
         *     authority (`scope`: `tax_authority` and `vat` are NRA, `social_security` is NSSI, `general` both) and lists the
         *     `filing` capability. A power held by a member counts for that member (`via` `member_poa`) while they are an active
         *     member; the firm's power counts for the members assigned to the client group (`firm_poa`). The member's firm role
         *     is not known here: whoever consults the view still checks the caller's own permission. A restricted client is 404.
         */
        get: operations["getFilingAuthority"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/entities/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a entity */
        get: operations["listEntityHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/internal/contact-matches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Which client an e-mail sender is (conversation-service only)
         * @description AF14. conversation-service asks which active contacts of a firm have an inbound mail sender's address (case
         *     ignored), to file the mail to that client. Only a client-credentials token with the scope `contacts:match` (aud
         *     practice-service) is answered; a person's token and any other service's token get 403. The address is in the
         *     body, never in a URL; the answer carries ids only (at most 10), never the address. With `firm.practice` off for
         *     that firm the answer is an empty list.
         */
        post: operations["matchContactsByEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/internal/entities/{id}/filing-authority": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who may file for an entity (work-service only)
         * @description AF33. The view of `getFilingAuthority` for work-service's filing check (flag `firm.filer_check` there): before a
         *     job of the entity is marked filed, work-service asks which members may file and refuses a member who is not
         *     listed. Only a client-credentials token with the scope `filers:read` (aud practice-service) is answered; a
         *     person's token and any other service's token get 403. The firm is named in the query (there is no member token);
         *     ids only. An entity the firm does not hold is 404. Answered whatever `firm.authorities` says: the switch is
         *     work-service's.
         */
        get: operations["getFilingAuthorityForService"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/contacts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List contacts
         * @description Firm-scoped page of contact records with per-status counts on the first page.
         */
        get: operations["listContacts"];
        put?: never;
        /** Create a contact */
        post: operations["createContact"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/contacts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a contact */
        get: operations["getContact"];
        put?: never;
        post?: never;
        /**
         * Delete a contact
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deleteContact"];
        options?: never;
        head?: never;
        /**
         * Edit a contact
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateContact"];
        trace?: never;
    };
    "/v1/contacts/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a contact to another status
         * @description Moves the contact to another status; `actions` on the record lists what is allowed now. Deactivating (or deleting) the contact removes their portal access.
         */
        post: operations["transitionContact"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/contacts/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a contact */
        get: operations["listContactHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/facts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List pinned facts
         * @description Firm-scoped page of pinned fact records with per-status counts on the first page.
         */
        get: operations["listFacts"];
        put?: never;
        /** Create a pinned fact */
        post: operations["createFact"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/facts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a pinned fact */
        get: operations["getFact"];
        put?: never;
        post?: never;
        /**
         * Delete a pinned fact
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deleteFact"];
        options?: never;
        head?: never;
        /**
         * Edit a pinned fact
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateFact"];
        trace?: never;
    };
    "/v1/facts/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a pinned fact to another status
         * @description Moves the pinned fact to another status; `actions` on the record lists what is allowed now.
         */
        post: operations["transitionFact"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/facts/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a pinned fact */
        get: operations["listFactHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/assignments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List client assignments
         * @description Firm-scoped page of client assignment records with per-status counts on the first page.
         */
        get: operations["listAssignments"];
        put?: never;
        /** Create a client assignment */
        post: operations["createAssignment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/assignments/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a client assignment */
        get: operations["getAssignment"];
        put?: never;
        post?: never;
        /**
         * Delete a client assignment
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deleteAssignment"];
        options?: never;
        head?: never;
        /**
         * Edit a client assignment
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateAssignment"];
        trace?: never;
    };
    "/v1/assignments/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a client assignment to another status
         * @description Moves the client assignment to another status; `actions` on the record lists what is allowed now.
         */
        post: operations["transitionAssignment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/assignments/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a client assignment */
        get: operations["listAssignmentHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/services": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List catalogue services
         * @description Firm-scoped page of catalogue service records with per-status counts on the first page.
         */
        get: operations["listServices"];
        put?: never;
        /** Create a catalogue service */
        post: operations["createService"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/services/seed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add ready-made services to the firm's catalogue
         * @description TX04, flag `firm.service_catalogue` (off: 404). Makes one ordinary service record for each chosen key of `GET /v1/service-catalogue`, without a fee (the firm sets its own); `once` and `event` services get the recurrence `none`. A key the firm has already is left alone and reported in `skipped`; an unknown key is 400 `not_found` on `keys[i]` and nothing is made.
         */
        post: operations["seedServices"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/service-catalogue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ready-made services of the firm's country
         * @description TX04, flag `firm.service_catalogue` (off: 404). The services accounting firms sell, by group, with `firmService` for the ones the firm has already. No prices: a fee is the firm's own decision.
         */
        get: operations["getServiceCatalogue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/service-catalogue/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One ready-made service with its steps, documents and dates
         * @description TX04, flag `firm.service_catalogue` (off: 404).
         */
        get: operations["getCatalogueService"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/services/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a catalogue service */
        get: operations["getService"];
        put?: never;
        post?: never;
        /**
         * Delete a catalogue service
         * @description 409 `delete_not_allowed` with `reason` `has_engagements` when engagements use it (retire it instead).
         */
        delete: operations["deleteService"];
        options?: never;
        head?: never;
        /**
         * Edit a catalogue service
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateService"];
        trace?: never;
    };
    "/v1/services/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a catalogue service to another status
         * @description Moves the catalogue service to another status; `actions` on the record lists what is allowed now.
         */
        post: operations["transitionService"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/services/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a catalogue service */
        get: operations["listServiceHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/engagements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List engagements
         * @description Firm-scoped page of engagement records with per-status counts on the first page.
         */
        get: operations["listEngagements"];
        put?: never;
        /**
         * Create a engagement
         * @description 409 `clearance_required` while the firm requires AML and has not cleared the client (V47); 400 `within_withdrawal_period` on `from` for a private person's contract that still waits (V44)
         */
        post: operations["createEngagement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/engagements/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a engagement */
        get: operations["getEngagement"];
        put?: never;
        post?: never;
        /**
         * Delete a engagement
         * @description 409 `delete_not_allowed` with `reason` `from_proposal` when a signed proposal made it (end it instead). Deleting an active engagement emits `engagement.ended`.
         */
        delete: operations["deleteEngagement"];
        options?: never;
        head?: never;
        /**
         * Edit a engagement
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateEngagement"];
        trace?: never;
    };
    "/v1/engagements/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a engagement to another status
         * @description Moves the engagement to another status (`end`, input `endDate`, default its `to` or today); `actions` on the record lists what is allowed now. Ending emits `engagement.ended`.
         */
        post: operations["transitionEngagement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/engagements/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a engagement */
        get: operations["listEngagementHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List proposal or engagement letters
         * @description Firm-scoped page of proposal or engagement letter records with per-status counts on the first page.
         */
        get: operations["listProposals"];
        put?: never;
        /** Create a proposal or engagement letter */
        post: operations["createProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a proposal or engagement letter */
        get: operations["getProposal"];
        put?: never;
        post?: never;
        /**
         * Delete a proposal or engagement letter
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deleteProposal"];
        options?: never;
        head?: never;
        /**
         * Edit a proposal or engagement letter
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`; a proposal out for signature is locked (`proposal_sent`) until it is withdrawn, a signed one for good (`proposal_signed`).
         */
        patch: operations["updateProposal"];
        trace?: never;
    };
    "/v1/proposals/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a proposal or engagement letter to another status
         * @description Moves the proposal (withdraw, reopen as a draft, client declined). Sending is `/send`, signing is the provider callback or `portal.sign` through the BFF. A signed proposal is locked (`proposal_signed`).
         */
        post: operations["transitionProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a proposal or engagement letter */
        get: operations["listProposalHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals/{id}/send": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a proposal for e-signature
         * @description Moves a draft to `sent`, asks the e-signature provider for a signing request and emits `proposal.sent`.
         *     The proposal must have at least one line, an entity on every line (or on the proposal) and a recipient who is
         *     an active contact of the client, else 400 `validation_failed` naming each field. Not a draft: 409
         *     `transition_not_allowed`. While sent it is locked (`proposal_sent`). `message` goes to the provider only.
         *     With `firm.proposals` on, a client group of kind `person` gets the consumer information with it (V44), frozen now;
         *     without the firm's complete legal details the sending is refused: 409 `firm_details_incomplete` with `missing`.
         *     With `firm.aml_required` on, nothing is sent to a client the firm has not cleared: 409 `clearance_required` (V47), for
         *     the member only; never show or tell it to the client.
         */
        post: operations["sendProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals/{id}/fee-change": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Apply a percent fee change to a draft (flag `firm.proposals`)
         * @description Every line with a `previousFee` (a renewal's lines) gets `previousFee` plus the percent (decimal, two places,
         *     half up); the total is recomputed. Only a draft (409 `transition_not_allowed`), `If-Match` required, percent
         *     from -50 to 100 (400 `out_of_range`). Also drafts the client's fee-change letter (`GET .../fee-letter`); a line
         *     whose `from` is earlier than today plus the configured notice days is 400 `notice_period` on `lines[i].from`
         *     and nothing changes. Flag off: 404.
         */
        post: operations["changeProposalFees"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals/{id}/fee-letter": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The newest fee-change letter of a proposal, draft or sent (flag `firm.proposals`)
         * @description The letter the fee change drafted: per changed line the service, entity, period, old fee, new fee and the date
         *     the new fee applies from, each in the currency of the line's year. It is sent with the proposal and read-only
         *     from then on. No letter (no line changed): 404. Flag off: 404.
         */
        get: operations["getProposalFeeLetter"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/proposals/{id}/fee-letter": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The sent fee-change letter of a proposal, as its portal contact reads it (flag `firm.proposals`)
         * @description Only a sent letter of a proposal the client may see; marks nothing viewed. Flag off: 404.
         */
        get: operations["portalGetProposalFeeLetter"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/clients/{id}/entities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The entities of a client group its portal contact may use (AF27, AF59)
         * @description Those the contact's active accesses name, all of the group when an access names none; oldest first. Name and kind only.
         */
        get: operations["portalListEntities"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/clients/{id}/fee-letters": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The sent fee-change letters of a client group (flag `firm.proposals`)
         * @description Newest first; only letters of proposals the client may see. Flag off: 404.
         */
        get: operations["portalListFeeLetters"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/clients/{id}/proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The proposals sent to a client group, as its portal contact sees them (flag `firm.proposals`)
         * @description Never drafts or withdrawn ones; newest first. Flag off: 404.
         */
        get: operations["portalListProposals"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/proposals/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one proposal; the first read marks it viewed (flag `firm.proposals`) */
        get: operations["portalGetProposal"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/proposals/{id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept a proposal online with a simple e-signature (flag `firm.proposals`)
         * @description Needs `consent: true`, `signerName` (2 to 120 characters, typed as the signature) and the `contentHash` of the
         *     text the client read (409 `content_changed` when the stored one differs). A proposal past `validUntil` is 409
         *     `proposal_expired`, one not out for signature 409 `transition_not_allowed`. Stores the acceptance (name, tick,
         *     time, the hash of the address and of the text), signs the proposal, makes one engagement per line (work-service
         *     makes the jobs from `practice.proposal.signed.v1`) and activates a prospect. Accepting a signed proposal again
         *     changes nothing and answers the same. A qualified e-signature is a later phase (AF33).
         *
         *     **A private person** (V44; the proposal has `consumer`) is a consumer in a distance contract with the firm (ЗЗП чл. 47,
         *     49, 50, 52а, 55 [verify]). Show `consumer.text` in full above the button, and name the button bg "Поръчка със
         *     задължение за плащане" / en "Order with obligation to pay". `consumerInformationHash` is required (400) and must be
         *     the one shown (409 `content_changed`). `expressRequest` and `withdrawalAcknowledgement` are two unticked boxes with
         *     the words of the block: both or neither (400 `required` on the missing one, `unknown_version`). **Without both no
         *     work starts before the withdrawal period has ended**: no engagement is made and `practice.proposal.signed.v1` waits
         *     until then. 409 `consumer_information_missing`: sent before this existed; the firm withdraws it and sends it again.
         */
        post: operations["portalAcceptProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/proposals/{id}/contract": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The confirmation of a private person's contract, to keep (V44)
         * @description A plain text to save: the accepted proposal, the consumer information shown, the statements made and, after a
         *     withdrawal, its receipt. 404 until accepted, and for any client that is not a private person. Answers also while
         *     `firm.proposals` is off.
         */
        get: operations["portalGetContractCopy"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/proposals/{id}/withdrawal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * "Withdraw from the contract here": a private person withdraws (V44)
         * @description Two steps in the client: "Откажете се от договора тук" / "Withdraw from the contract here", then "Потвърждавам отказа
         *     от договора" / "Confirm withdrawal" (ЗЗП чл. 52а [verify]). No reason is asked. Within the period (409
         *     `withdrawal_period_over` after `contract.lastDay`); sending it again answers the first. The answer is the receipt.
         *     Nothing is owed when the work waited. After an early start each line costs what was done until now [verify]: a
         *     recurring service by time, a metered one by its units, a single piece of work once the firm says how much was
         *     done (`settled` false until then). The engagements end, the firm is told. Answers also while `firm.proposals` is off.
         */
        post: operations["portalWithdrawFromContract"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals/{id}/consumer-contract": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A private person's contract made from this proposal, for the firm (V44)
         * @description What the person was shown, whether work may start, and the withdrawal. 404 until accepted or for another client.
         */
        get: operations["getConsumerContract"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals/{id}/consumer-contract/settlement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Say how much of the work was done before a private person withdrew (V44)
         * @description One percentage (0 to 100) for every line of `basis` `by_work` whose `payable` is null, and for no other (400
         *     `required`, `not_allowed`, `out_of_range`, `duplicate`). Said once: the same again answers the same, another is 409
         *     `already_settled`. The person is told. The firm must be able to show what it did [verify]. No money moves here: the
         *     firm credits or pays back the rest by `refundBy`.
         */
        post: operations["settleConsumerWithdrawal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/proposals/{id}/decline": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Decline a proposal with a reason (flag `firm.proposals`)
         * @description The reason is required (400 `required` on `reason`, at most 500 characters) and stays on the proposal, never in an event. Declining a declined proposal answers the same; a signed or expired one is 409.
         */
        post: operations["portalDeclineProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/news-consent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Her consent to the firm's news, for one client group (flag `portal.self_signup`)
         * @description The portal contact's last decision on the firm's news (given at sign-up on the firm's page, or later), the text
         *     version and when; all null when she never decided. It belongs to the contact of her active access in the client
         *     group named in `client`; without one, 404. `portal.read` on the group is decided in the service. Flag off: 404.
         */
        get: operations["portalReadNewsConsent"];
        /**
         * Withdraw her consent to the firm's news, or give it again (flag `portal.self_signup`)
         * @description `decision: withdrawn` withdraws it (nothing changes when she never gave it); `given` gives it again for the current
         *     text version. The same decision twice records nothing new. The firm sees the decision on the contact
         *     (`newsConsent`). Same checks as the read. No event and no notice.
         */
        put: operations["portalDecideNewsConsent"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/poas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The powers of attorney sent to a client group, as its portal contact sees them (flag `portal.journey`)
         * @description Status `signing` and later, newest first (never drafts; a revoked one only when the client approved or withdrew it),
         *     each with its full `text` in Bulgarian, which governs, and English, and the `contentHash` of that text (V45). A
         *     contact whose accesses name some entities gets the powers of those only. `portal.read` on the client group named in `client` is decided in the service: a group the caller
         *     may not see, or that does not exist, is 404. Flag off: 404.
         */
        get: operations["portalListPoas"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/poas/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve the full text of a power of attorney online (flag `portal.journey`)
         * @description An approval of the text, **not a signature** (V45): the form the NRA and the NSSI ask for is [verify], so the firm
         *     still takes a handwritten or qualified signature and records it. Show the client next to the button: bg "Това още
         *     не е подпис пред НАП. Кантората ще ти каже как да подпишеш пълномощното." / en "This is not yet a signature for the
         *     NRA. The firm will tell you how to sign the power of attorney."
         *     Needs `consent: true`, `signerName` (2 to 120 characters) and the `contentHash` of the text that was shown (409
         *     `content_changed` when the text differs now: read it again). Only one out to the client (`signing`, else 409
         *     `transition_not_allowed`). The very text is kept with the approval and never changes; the power stays `signing`
         *     with `approval` set, the firm and the contact are told. Approving again answers the first approval.
         */
        post: operations["portalApprovePoa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/poas/{id}/copy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The client's copy of an approved power of attorney (flag `portal.journey`)
         * @description A plain text to save (V45): the approved text in both languages, who approved it and when, its hash and, once
         *     withdrawn, when. 404 when no full text was approved (also for an approval from before the full text was shown).
         */
        get: operations["portalGetPoaCopy"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/poas/{id}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Withdraw a power of attorney (flag `portal.journey`)
         * @description At any time and without a reason (ЗЗД чл. 38; V45): an approved, signed, registered or renewing power becomes
         *     `revoked` at once, also while the client group is former, and the firm is told. One the client gave nothing in yet
         *     is 409 `transition_not_allowed`. Withdrawing again answers the same.
         */
        post: operations["portalWithdrawPoa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/poas/{id}/text": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The full text of a power of attorney and the client's approval, for the firm (flag `portal.journey`)
         * @description The approved text while the power still says it, else the text as it would read now (V45). `text` is null while
         *     something is missing; `missing` names it: fields of the record, and `firm.<field>` for the firm's legal details.
         */
        get: operations["getPoaText"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/proposals/{id}/sign-callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * E-signature provider webhook (viewed, signed or declined)
         * @description Called by the provider through the gateway route `/webhooks/esign/*`. The signature header (hex HMAC-SHA256
         *     of the raw body) is verified against the provider key before anything is read; a bad signature is 401
         *     `invalid_signature`. Repeated `eventId`s change nothing. `viewed` moves sent to viewed; `declined` and
         *     `signed` take sent or viewed (else 409 `transition_not_allowed`). A `signed` event locks the proposal
         *     (`proposal_signed`), creates its engagements in the same transaction, makes a prospect a client and emits
         *     `proposal.signed`. No firm token is present: the firm is read from the proposal's signing request, and the
         *     firm's `firm.practice` flag applies (404 when off).
         */
        post: operations["proposalSignCallback"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/poas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List powers of attorney
         * @description Firm-scoped page of power of attorney records with per-status counts on the first page. `sort` also takes `expiresOn`.
         */
        get: operations["listPoas"];
        put?: never;
        /**
         * Create a power of attorney
         * @description A draft for an entity of the client group; `expiresOn` must be after `signedOn` (400 `before_signed`).
         */
        post: operations["createPoa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/poas/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a power of attorney */
        get: operations["getPoa"];
        put?: never;
        post?: never;
        /**
         * Delete a power of attorney
         * @description Only a draft; a power of attorney sent for signing or later stays on record (409 `delete_not_allowed`, reason `not_draft`; revoke it instead), and so does a draft whose text the client once approved (reason `approved`, V45).
         */
        delete: operations["deletePoa"];
        options?: never;
        head?: never;
        /**
         * Edit a power of attorney
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updatePoa"];
        trace?: never;
    };
    "/v1/poas/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a power of attorney to another status
         * @description Moves the power of attorney (`actions` on the record lists what is allowed now): draft → signing (`send`),
         *     signing → signed (`sign`, input `signedOn`, default today; emits `poa.signed`), signed → active (`register`,
         *     input `registeredOn`, default today), active → renewing (`renew`), renewing → active (`renewed`, input
         *     `signedOn` and the new `expiresOn`), active → revoked (`revoke`), revoked → draft (`prepare`). The firm records
         *     what happened; whether a power of attorney needs a qualified electronic signature or a notary for the authority
         *     it is given to is `[verify]` and is not checked here.
         */
        post: operations["transitionPoa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/poas/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a power of attorney */
        get: operations["listPoaHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/keps": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List KEP certificates
         * @description Firm-scoped page of KEP certificate records with per-status counts on the first page. `sort` also takes
         *     `expiresOn`. A contact's certificate of a restricted client is left out for people not assigned to it.
         */
        get: operations["listKeps"];
        put?: never;
        /**
         * Create a KEP certificate
         * @description One per holder (409 `duplicate`). A contact holder must be a contact of a client group the caller may write for (else 400 on `holderId`).
         */
        post: operations["createKep"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/keps/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a KEP certificate */
        get: operations["getKep"];
        put?: never;
        post?: never;
        /**
         * Delete a KEP certificate
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deleteKep"];
        options?: never;
        head?: never;
        /**
         * Edit a KEP certificate
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateKep"];
        trace?: never;
    };
    "/v1/keps/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a KEP certificate to another status
         * @description Moves the KEP certificate: valid → ordered (`order`, renewal ordered), ordered → valid (`install`, input `expiresOn` of the new certificate, required and later than the old one).
         */
        post: operations["transitionKep"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/keps/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a KEP certificate */
        get: operations["listKepHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/intake-forms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List intake forms
         * @description Firm-scoped page of intake form records with per-status counts on the first page.
         */
        get: operations["listIntakeForms"];
        put?: never;
        /** Create a intake form */
        post: operations["createIntakeForm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/intake-forms/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a intake form */
        get: operations["getIntakeForm"];
        put?: never;
        post?: never;
        /**
         * Delete a intake form
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deleteIntakeForm"];
        options?: never;
        head?: never;
        /**
         * Edit a intake form
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateIntakeForm"];
        trace?: never;
    };
    "/v1/intake-forms/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a intake form to another status
         * @description Moves the intake form: draft → sent (`send`, sets `sentAt`), sent → draft (`recall`), sent → submitted (`submit`, sets `submittedAt`), submitted → sent (`reopen`).
         */
        post: operations["transitionIntakeForm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/intake-forms/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a intake form */
        get: operations["listIntakeFormHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal-access": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List portal access
         * @description Firm-scoped page of portal access records with per-status counts on the first page.
         */
        get: operations["listPortalAccesss"];
        put?: never;
        /**
         * Prepare a contact's portal access
         * @description One per contact (409 `duplicate`); the contact must be an active contact of the client group, the entities of the same group. Starts `invited`; `POST /v1/portal-access/{id}/invite` sends the mail. Emits `portal.access_changed`.
         */
        post: operations["createPortalAccess"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal-access/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a portal access */
        get: operations["getPortalAccess"];
        put?: never;
        post?: never;
        /**
         * Delete a portal access
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deletePortalAccess"];
        options?: never;
        head?: never;
        /**
         * Edit a portal access
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updatePortalAccess"];
        trace?: never;
    };
    "/v1/portal-access/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a portal access to another status
         * @description Moves the portal access: invited or active → removed (`remove`), removed → invited (`reinvite`, which forgets the
         *     account). Nobody moves one to `active`: the contact's own acceptance of the invitation does
         *     (`identity.firm.contact_joined.v1`). Only an active access gives the account its portal rights on the client
         *     group; every change emits `portal.access_changed`. Deactivating or deleting the contact removes it too.
         */
        post: operations["transitionPortalAccess"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal-access/{id}/invite": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mail the contact an invitation to the portal (again)
         * @description Asks identity-service (`POST /v1/contact-invites`, as the caller) for a single-use code, mailed to the contact's
         *     `email`, and keeps the invitation's id (`invitationId`): only the acceptance of the last one activates the access.
         *     The access must be `invited` (else 409 `transition_not_allowed`), the contact active and with an address (else 400
         *     `validation_failed`). 503 `identity_unavailable`: nothing was sent and nothing changed.
         */
        post: operations["invitePortalAccess"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal-access/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a portal access */
        get: operations["listPortalAccessHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/leads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List leads
         * @description Firm-scoped page of lead records with per-status counts on the first page.
         */
        get: operations["listLeads"];
        put?: never;
        /** Create a lead */
        post: operations["createLead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/leads/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a lead */
        get: operations["getLead"];
        put?: never;
        post?: never;
        /**
         * Delete a lead
         * @description 409 `delete_not_allowed` with `reason` `has_engagements` when engagements use it (retire it instead).
         */
        delete: operations["deleteLead"];
        options?: never;
        head?: never;
        /**
         * Edit a lead
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateLead"];
        trace?: never;
    };
    "/v1/leads/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a lead to another status
         * @description Moves the lead to another status; `actions` on the record lists what is allowed now.
         */
        post: operations["transitionLead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/leads/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a lead */
        get: operations["listLeadHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/related-people": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List related-person links
         * @description Firm-scoped page of related-person link records with per-status counts on the first page.
         */
        get: operations["listRelatedPeople"];
        put?: never;
        /** Create a related-person link */
        post: operations["createRelatedPerson"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/related-people/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a related-person link */
        get: operations["getRelatedPerson"];
        put?: never;
        post?: never;
        /**
         * Delete a related-person link
         * @description 409 `delete_not_allowed` with a `reason` when other records depend on it.
         */
        delete: operations["deleteRelatedPerson"];
        options?: never;
        head?: never;
        /**
         * Edit a related-person link
         * @description JSON Merge Patch of `data`. A locked record answers 409 `record_locked` with `lockReason`.
         */
        patch: operations["updateRelatedPerson"];
        trace?: never;
    };
    "/v1/related-people/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a related-person link to another status
         * @description Moves the related-person link to another status; `actions` on the record lists what is allowed now.
         */
        post: operations["transitionRelatedPerson"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/related-people/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a related-person link */
        get: operations["listRelatedPersonHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firm-legal-details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who the firm is in law (V45)
         * @description Name, seat, address, phone, e-mail, register entry and VAT registration, once per firm; `version` 0 and every value
         *     null when nothing is set yet. Answers while `portal.journey`, `firm.proposals` or `portal.public_page` is on for
         *     the firm, else 404.
         */
        get: operations["getFirmLegalDetails"];
        /**
         * Set the firm's legal details (V45)
         * @description Replaces every value (null or absent clears one). May be saved incomplete: `missing` says what is left. Sending a
         *     power of attorney to the portal, or a proposal to a private person (V44), needs them complete (409
         *     `firm_details_incomplete` with `missing`), and so does the public page (V47). `If-Match` is required once they exist (428, 409 `record_changed`).
         */
        put: operations["updateFirmLegalDetails"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firm-branding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's portal branding (flag `firm.portal_branding`; off: 404)
         * @description What the caller's firm set for its client portal; `version` 0 and every value null when nothing is set yet.
         */
        get: operations["getFirmBranding"];
        /**
         * Set the display name and the accent colour (flag `firm.portal_branding`)
         * @description Replaces both values (null or absent clears one; the logo is left alone). The accent colour is the background
         *     of the portal header and buttons: the service picks white or near-black (`#111111`) text, whichever contrasts
         *     more, and refuses a colour neither reaches WCAG AA 4.5:1 on with 400 `validation_failed`, code `low_contrast`
         *     on `accentColour`. Colours are stored in lower case.
         */
        put: operations["updateFirmBranding"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firm-branding/logo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the portal logo, a PNG or JPEG (flag `firm.portal_branding`)
         * @description `data` is the file as base64, at most 100 KB decoded. PNG and JPEG only (no SVG: it can carry scripts); the
         *     type is read from the bytes and must match `contentType` (400 `type_mismatch` on `data`), a PNG at most 2048
         *     pixels a side (`too_large`), another type is `unsupported_type` on `contentType`. Kept in practice-service with
         *     its SHA-256.
         */
        put: operations["uploadFirmBrandingLogo"];
        post?: never;
        /** Remove the portal logo (flag `firm.portal_branding`) */
        delete: operations["deleteFirmBrandingLogo"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/branding/{firmId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A firm's portal branding, read without a token (the BFF, for the portal and the invitation landing)
         * @description The firm's public face only (name, colour, logo; nothing about its clients). 404 alike for an unknown firm, a
         *     firm that set nothing, and a firm with `firm.practice` or `firm.portal_branding` off. `Cache-Control: public,
         *     max-age=300`.
         */
        get: operations["getPublicBranding"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public-page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's public page (flag `portal.public_page`; off: 404)
         * @description `version` 0 and the page closed when nothing is set yet; an `ETag` once it exists.
         */
        get: operations["getPublicPage"];
        /**
         * Set the public page (flag `portal.public_page`)
         * @description Replaces the whole page; `If-Match` with the version read once the page exists (428 without it, 409
         *     `record_changed` for another version). An open page needs a `slug` (400 `required`); a slug another firm uses
         *     is 409 `slug_taken`. V47: opening it also needs the firm's complete legal details (409 `firm_details_incomplete` with
         *     `missing`) and its privacy information (400 `required` on `privacyUrl`). A page that was open before, or whose firm
         *     clears one of these later, stays `enabled` but is not served: `served` is false and `missing` says why. Every service must be a live catalogue service (400 `validation_failed`, code
         *     `service_not_live` on `serviceIds[i]`); the lead owner and the members to tell must be active members (`not_member`).
         */
        put: operations["updatePublicPage"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/firms/by-id/{firmId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The address of a firm's open public page, by firm id, read without a token
         * @description For links that name the firm rather than its page (identity's "sign in and join" mail, `/firms/by-id/{firmId}/join`):
         *     answers only the page's `slug`. 404 alike for an id that is no firm, an unknown firm, a closed page and a firm with
         *     `firm.practice` or `portal.public_page` off, as the read by address. `Cache-Control: public, max-age=60`.
         */
        get: operations["getPublicFirmSlug"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/firms/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A firm's open public page, read without a token (the BFF, for the page and its sign-up form)
         * @description The firm's texts, its live page services with the catalogue default fee (`feeFrom`, a decimal amount and its
         *     currency) and, when the firm has portal branding on, its name, accent and logo (`logoUrl`, the tokenless branding
         *     read), and since V47 who the firm is in law (`trader`) and its privacy information. `signUpOpen` says whether
         *     `portal.self_signup` is on for the firm. 404 alike for an unknown address, a closed page, one whose firm has not
         *     completed its legal details or privacy information (V47) and a firm with `firm.practice` or `portal.public_page` off. `Cache-Control: public, max-age=60`.
         */
        get: operations["getPublicFirmPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/clients/{id}/individual-proposal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Draft the fee proposal for a person who came through the public page (AF62, flag `portal.public_page`)
         * @description A draft proposal with one line per live page service that has a default fee (`fee` = the default fee, from today)
         *     for the client group's person entity, the default letter and its first active contact as the signer; with the
         *     page's `poaWithProposal`, also a draft power of attorney for the NRA (scope `tax_authority`, held by the firm,
         *     capability `filing`; needs `poa.write`). No such service or no person entity: 400 `validation_failed` (`lines`,
         *     `entityId`). The draft goes through the proposal rules as any other (client, entity, currency of the fee).
         */
        post: operations["createIndividualProposal"];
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
        /** Which build is running (public) */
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
        BrandingUpdate: {
            /** @description The name the firm's clients see; blank clears it */
            displayName?: string | null;
            /** @example #1f5f8b */
            accentColour?: string | null;
        };
        BrandingLogoUpload: {
            /** @enum {string} */
            contentType: "image/png" | "image/jpeg";
            /**
             * Format: byte
             * @description The file as base64, at most 100 KB decoded
             */
            data: string;
        };
        BrandingLogo: {
            /** @enum {string} */
            contentType: "image/png" | "image/jpeg";
            /** Format: byte */
            data: string;
            sha256: string;
        };
        Branding: {
            displayName?: string | null;
            accentColour?: string | null;
            /**
             * @description The text colour on the accent, chosen for WCAG AA (4.5:1); null with no accent
             * @enum {string|null}
             */
            onAccentColour?: "#ffffff" | "#111111" | null;
            logo?: components["schemas"]["BrandingLogo"] | null;
            /** @description 0 while nothing is set */
            version: number;
            /** Format: date-time */
            updatedAt?: string | null;
        };
        /** @description AF56: the firm's public page as its members set it; member ids are account ids */
        FirmPublicPage: {
            /** @description Open to the public at its slug */
            enabled: boolean;
            /** @example example-firm */
            slug?: string | null;
            intro: components["schemas"]["PageTexts"];
            howItWorks: components["schemas"]["PageTexts"];
            /** @description Catalogue services shown, in this order (only live ones) */
            serviceIds: string[];
            /**
             * Format: uuid
             * @description The member who owns the leads; null: nobody, the members to tell (or every member with `firm.manage`) hear of them
             */
            leadOwnerId?: string | null;
            notifyMemberIds: string[];
            /** @description The individual proposal comes with a draft power of attorney */
            poaWithProposal: boolean;
            version: number;
            /** Format: date-time */
            updatedAt?: string | null;
            /** @description V47: the firm's own privacy information, an https link */
            privacyUrl: string | null;
            privacyText: components["schemas"]["PrivacyTexts"];
            /** @description V47: open and nothing `missing`, so the public can read it */
            served: boolean;
            /**
             * @description V47: what keeps an open page from being served: `privacy`, and `firm.<detail>` for the firm's legal details. Show it to the firm next to the switch
             * @example [
             *       "privacy",
             *       "firm.phone"
             *     ]
             */
            missing: string[];
        };
        FirmPublicPageUpdate: {
            enabled: boolean;
            slug?: string | null;
            intro?: components["schemas"]["PageTexts"];
            howItWorks?: components["schemas"]["PageTexts"];
            serviceIds?: string[];
            /** Format: uuid */
            leadOwnerId?: string | null;
            notifyMemberIds?: string[];
            poaWithProposal?: boolean;
            /** @description V47: https only, with a host and no user name (400 `invalid`). This or `privacyText.bg` is required to open the page (400 `required`) */
            privacyUrl?: string | null;
            privacyText?: components["schemas"]["PrivacyTexts"];
        };
        /** @description V47: how the firm handles the data of the people who sign up, per language, plain text of at most 8000 characters */
        PrivacyTexts: {
            bg?: string;
            en?: string;
        };
        /** @description A firm text per language, at most 2000 characters each */
        PageTexts: {
            bg?: string;
            en?: string;
        };
        /** @description AF56: the address of a firm's open public page, and nothing else */
        PublicFirmSlug: {
            /** @example example-firm */
            slug: string;
        };
        PublicFirmPage: {
            /** Format: uuid */
            firmId: string;
            /** @description The firm's display name from its portal branding */
            name?: string | null;
            /** @description The tokenless branding read that carries the logo */
            logoUrl?: string | null;
            accent?: string | null;
            intro: components["schemas"]["PageTexts"];
            howItWorks: components["schemas"]["PageTexts"];
            services: components["schemas"]["PublicFirmService"][];
            /** @description `portal.self_signup` is on for the firm */
            signUpOpen: boolean;
            /** @description Sent back with a sign-up (`origin.pageVersion`) */
            pageVersion: number;
            /** @description V47: who the firm is in law; show all of it on the page (ЗЕТ чл. 4 [verify]) */
            trader: components["schemas"]["ConsumerTrader"];
            /** @description V47: "Как {name} обработва данните ти" / "How {name} handles your data"; this, `privacyText`, or both. Show it before the sign-up button */
            privacyUrl: string | null;
            privacyText: components["schemas"]["PrivacyTexts"];
        };
        PublicFirmService: {
            key: string;
            name: string;
            description?: string | null;
            /** @enum {string|null} */
            recurrence?: "none" | "monthly" | "quarterly" | "yearly" | null;
            /** @description V47: the VAT in percent included in `feeFrom`: "от {fee} с ДДС" / "from {fee} incl. VAT"; null: "от {fee}, не начислява ДДС" / "from {fee}, not VAT registered" */
            vatRate: string | null;
            /** @description The catalogue default fee, all taxes included (V47: with this year's VAT when the firm is registered) */
            feeFrom?: components["schemas"]["Money"] | null;
        };
        IndividualProposalRequest: {
            /** @description The tax year the proposal is for */
            year: number;
        };
        /** @description V45: the full text of a power of attorney: parties, authority, each capability, term, right to withdraw */
        PoaText: {
            /** @description The version of the wording */
            version: string;
            /**
             * @description The language that decides
             * @enum {string}
             */
            governs: "bg";
            /** @description Plain text; show it whole, with its line breaks */
            bg: string;
            en: string;
        };
        /** @description V45: the client's online approval of the text; not a signature before an authority [verify] */
        PoaApproval: {
            /** @description The name typed */
            signerName: string;
            /** Format: date-time */
            approvedAt: string;
            /** @description False: approved before the full text was shown (say so); then there is no text version or hash */
            withFullText: boolean;
            textVersion: string | null;
            contentHash: string | null;
            /** @description False: the power says something else now than what was approved (a renewed term) */
            current: boolean;
        };
        PoaCopy: {
            /** Format: uuid */
            poaId: string;
            /** @description A name for the saved file; nothing personal in it */
            fileName: string;
            /** @example text/plain; charset=utf-8 */
            mediaType: string;
            /** @description The whole content of the file */
            document: string;
            /** @description The hash of the approved text (not of the file) */
            contentHash: string;
            /** Format: date-time */
            approvedAt: string;
            /** Format: date-time */
            withdrawnAt: string | null;
        };
        PoaTextView: {
            /** Format: uuid */
            poaId: string;
            text: components["schemas"]["PoaText"] | null;
            contentHash: string | null;
            /**
             * @example [
             *       "capabilities",
             *       "firm.registerEntry"
             *     ]
             */
            missing: string[];
            approval: components["schemas"]["PoaApproval"] | null;
        };
        PortalPoa: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string | null;
            /** @enum {string} */
            scope: "general" | "tax_authority" | "social_security" | "vat";
            /** @enum {string} */
            holderKind: "member" | "firm";
            /**
             * @description V45: an online approval leaves it `signing`; `signed` is the signature the firm recorded
             * @enum {string}
             */
            status: "signing" | "signed" | "active" | "renewing" | "revoked";
            /** Format: uuid */
            documentId?: string | null;
            /** @description V45: what to show in full before the approval; null while the firm still has to complete its details */
            text: components["schemas"]["PoaText"] | null;
            /** @description SHA-256 (hex) over the UTF-8 of `text.bg`, an empty line (two line feeds) and `text.en`; the approval quotes it */
            contentHash: string | null;
            approval: components["schemas"]["PoaApproval"] | null;
            /**
             * Format: date-time
             * @description When the client withdrew it in the portal
             */
            withdrawnAt: string | null;
            canApprove: boolean;
            canWithdraw: boolean;
        };
        /** @description AF56: a portal contact's last decision on the firm's news; all null when she never decided */
        NewsConsent: {
            /** @enum {string|null} */
            decision: "given" | "withdrawn" | null;
            textVersion: string | null;
            /** Format: date-time */
            decidedAt: string | null;
        };
        NewsConsentRequest: {
            /** @enum {string} */
            decision: "given" | "withdrawn";
        };
        PortalPoaPage: {
            items: components["schemas"]["PortalPoa"][];
        };
        ApprovePoaRequest: {
            /** @description The client ticked that they read the text and approve it */
            consent: boolean;
            /** @description The full name typed */
            signerName: string;
            /** @description The `contentHash` of the text that was shown */
            contentHash: string;
            /** @description Hash of the client's address (the BFF hashes it; never the address) */
            ipHash?: string | null;
        };
        FirmLegalDetailsUpdate: {
            /** @description The name as registered */
            name?: string | null;
            seat?: string | null;
            address?: string | null;
            phone?: string | null;
            /** Format: email */
            email?: string | null;
            /** @description The register and the number in it */
            registerEntry?: string | null;
            /** @description Null: not said yet */
            vatRegistered?: boolean | null;
            /** @description Only with `vatRegistered` true (400 `not_allowed`), and then needed to be complete */
            vatNumber?: string | null;
        };
        FirmLegalDetails: {
            name: string | null;
            seat: string | null;
            address: string | null;
            phone: string | null;
            email: string | null;
            registerEntry: string | null;
            vatRegistered: boolean | null;
            vatNumber: string | null;
            complete: boolean;
            /** @description The names of the values still to fill in */
            missing: string[];
            version: number;
            /** Format: date-time */
            updatedAt: string | null;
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
        /** @description A 409 of a portal route */
        PortalConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "content_changed" | "proposal_expired" | "consumer_information_missing" | "withdrawal_period_over";
            lockReason?: components["schemas"]["LockReason"];
            /** @description With `record_changed` */
            currentVersion?: number;
        };
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate" | "content_changed" | "slug_taken" | "proposal_expired" | "firm_details_incomplete" | "clearance_required" | "consumer_information_missing" | "withdrawal_period_over" | "already_settled";
            /** @description With `firm_details_incomplete`: the legal details that are not set */
            missing?: string[];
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
        /** @description Fields of a client group */
        ClientGroupData: {
            /** @example Example Family */
            name: string;
            /**
             * @description What the group mostly is
             * @enum {string}
             */
            kind: "person" | "company" | "family";
            /**
             * @description Year the relationship started
             * @example 2026
             */
            since?: number;
            /**
             * Format: uuid
             * @description Lead member's account id, from the assignment
             */
            readonly leadId?: string;
            riskNote?: string | null;
            /**
             * @description Where the client came from; `self_signup`: the firm's public page (AF56)
             * @enum {string|null}
             */
            referralSource?: "client" | "partner" | "accountant" | "web" | "event" | "advertising" | "other" | "self_signup" | null;
            /** @description Free text about the referral; never leaves the record */
            referralNote?: string | null;
            /**
             * Format: date
             * @description Set by the `offboard` transition (input `handoverDate`) and cleared on take back
             */
            readonly handoverDate?: string | null;
            /** @description Mirrors the assignment flag */
            readonly restricted?: boolean;
        };
        ClientGroup: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["ClientGroupData"];
            status?: {
                /** @enum {string} */
                key?: "prospect" | "client" | "leaving" | "former" | "lost";
            };
        };
        ClientGroupPage: {
            items: components["schemas"]["ClientGroup"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description A company or person in a client group */
        EntityData: {
            /** Format: uuid */
            clientId: string;
            /** @example Example Ltd */
            name: string;
            /** @enum {string} */
            entityKind: "company" | "sole_trader" | "person" | "association";
            /**
             * @description Company register number (no personal identifier)
             * @example 000000000
             */
            registerId?: string | null;
            /** @description A simple flag for lists; where VAT is computed or filed the dated registration of accounting-service counts (contracts/openapi/accounting.yaml) */
            vatRegistered?: boolean;
            /**
             * @description MM-DD
             * @example 12-31
             */
            yearEnd?: string | null;
            /**
             * @description AF41: the size category (Accounting Act art. 19) a person entered; nothing computes it. Comes with `sizeClassAsOf` (400 `required` on the one missing); prefills the SAF-T readiness check.
             * @enum {string|null}
             */
            sizeClass?: "micro" | "small" | "medium" | "large" | null;
            /**
             * Format: date
             * @description AF41: the balance-sheet date the size class was determined for; required with `sizeClass`, not after today (400 `in_future`).
             * @example 2025-12-31
             */
            sizeClassAsOf?: string | null;
            /** @description TX04: how many people it employs, entered by a person; absent or null: not known. Read by the service suggestions */
            employees?: number | null;
        };
        Entity: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["EntityData"];
            status?: {
                /** @enum {string} */
                key?: "active" | "dormant" | "closed";
            };
        };
        EntityPage: {
            items: components["schemas"]["Entity"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        ContactMatchRequest: {
            /** Format: uuid */
            firmId: string;
            /**
             * Format: email
             * @example anna@example.test
             */
            email: string;
        };
        ContactMatches: {
            matches: {
                /** Format: uuid */
                clientId: string;
                /** Format: uuid */
                contactId: string;
                /**
                 * Format: uuid
                 * @description The one entity the contact's roles name; null for several or the whole group
                 */
                entityId?: string | null;
            }[];
        };
        /** @description A person the firm talks to */
        ContactData: {
            /** Format: uuid */
            clientId: string;
            /** @example Example Person */
            name: string;
            /** Format: email */
            email?: string | null;
            phone?: string | null;
            /** @enum {string} */
            language?: "bg" | "en";
            roles: {
                /**
                 * Format: uuid
                 * @description Null means the whole client group
                 */
                entityId?: string | null;
                /** @enum {string} */
                role: "owner" | "director" | "manager" | "accountant_contact" | "payroll" | "billing" | "approver" | "other";
            }[];
            /** @description AF56 (flag portal.self_signup): the contact's last decision on the firm's news, derived on read; absent when the contact never decided or the flag is off */
            readonly newsConsent?: {
                /** @enum {string} */
                decision: "given" | "withdrawn";
                textVersion: string;
                /** Format: date-time */
                decidedAt: string;
            };
        };
        Contact: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["ContactData"];
            status?: {
                /** @enum {string} */
                key?: "active" | "inactive";
            };
        };
        ContactPage: {
            items: components["schemas"]["Contact"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description A pinned fact */
        FactData: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string | null;
            /** @example Prefers e-mail in the morning */
            text: string;
            /**
             * Format: uuid
             * @description The account id of the member who pinned it
             */
            readonly pinnedBy?: string;
        };
        Fact: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["FactData"];
            status?: {
                /** @enum {string} */
                key?: "pinned";
            };
        };
        FactPage: {
            items: components["schemas"]["Fact"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description Who works on a client group: one assignment per client group (a second is 409 `duplicate`). Member ids are account ids (token `sub`, identity `MemberData.userId`), the ids the access checks use. Each id a change adds must be an active member of the firm (400 `not_member` on the field); the backup is not the lead (400 `same_as_lead`). */
        AssignmentData: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            leadId: string;
            /** Format: uuid */
            backupId?: string | null;
            teamIds?: string[];
            /** @description Only the listed members (and partners) may see the client; others get 404 */
            restricted?: boolean;
        };
        Assignment: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["AssignmentData"];
            status?: {
                /** @enum {string} */
                key?: "active";
            };
        };
        AssignmentPage: {
            items: components["schemas"]["Assignment"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description A catalogue service */
        ServiceData: {
            /** @example vat_monthly */
            key: string;
            /** @example Monthly VAT return */
            name: string;
            /** @enum {string} */
            recurrence?: "none" | "monthly" | "quarterly" | "yearly";
            defaultFee?: components["schemas"]["Money"] | null;
            description?: string;
        };
        Service: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["ServiceData"];
            status?: {
                /** @enum {string} */
                key?: "live" | "retired";
            };
        };
        ServicePage: {
            items: components["schemas"]["Service"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /**
         * @description A prospect before it is a client group. `lostReason` and `clientId` are set by the lose and win moves. A person who
         *     signed up on the firm's public page (AF56) is a lead with `referralSource` `self_signup`, `origin` and the prospect
         *     client group made already (`clientId`); winning it keeps that group.
         */
        LeadData: {
            /** @example Example Prospect */
            name: string;
            /** @enum {string} */
            kind: "person" | "company" | "family";
            contactName?: string | null;
            /** Format: email */
            email?: string | null;
            phone?: string | null;
            /** @enum {string|null} */
            referralSource?: "client" | "partner" | "accountant" | "web" | "event" | "advertising" | "other" | "self_signup" | null;
            referralNote?: string | null;
            /**
             * Format: uuid
             * @description Account id of the member who owns the lead; an active member of the firm
             */
            ownerId?: string | null;
            /** Format: date */
            nextStepOn?: string | null;
            nextStep?: string | null;
            /**
             * @description Set by the `lose` move (input `lostReason`), cleared when the lead is reset
             * @enum {string|null}
             */
            readonly lostReason?: "price" | "competitor" | "no_response" | "not_a_fit" | "other" | null;
            /**
             * Format: uuid
             * @description The client group a won lead made (or, AF56, the prospect a public-page sign-up made)
             */
            readonly clientId?: string | null;
            /** @description AF56: where the lead came from; the Onboarding screen shows "self sign-up (public page)" */
            readonly origin?: {
                /** @enum {string} */
                kind: "public_page";
                /** @description The version of the page the person signed up on */
                pageVersion?: number | null;
            } | null;
        };
        Lead: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["LeadData"];
            status?: {
                /** @enum {string} */
                key?: "new" | "contacted" | "proposal_sent" | "won" | "lost";
            };
        };
        LeadPage: {
            items: components["schemas"]["Lead"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description A link between people of client groups. Exactly one of `relatedClientId` and `relatedContactId`. */
        RelatedPersonData: {
            /** Format: uuid */
            clientId: string;
            /**
             * Format: uuid
             * @description A contact of `clientId` the link is from
             */
            contactId?: string | null;
            /** Format: uuid */
            relatedClientId?: string | null;
            /** Format: uuid */
            relatedContactId?: string | null;
            /** @enum {string} */
            relation: "spouse" | "parent" | "child" | "sibling" | "partner" | "shareholder" | "guardian" | "other";
            label?: string | null;
        };
        RelatedPerson: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["RelatedPersonData"];
            status?: {
                /** @enum {string} */
                key?: "active";
            };
        };
        RelatedPersonPage: {
            items: components["schemas"]["RelatedPerson"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        DocumentBand: {
            /** @description The most documents of this band; left out in the last one for no limit */
            upTo?: number;
            fee: components["schemas"]["Money"];
        };
        /** @description A text in Bulgarian and English */
        LocalisedText: {
            bg: string;
            en: string;
        };
        /** @description The firm's own service with this key */
        FirmServiceRef: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            status: "live" | "retired";
        };
        CatalogueGroup: {
            /** @example vat */
            key: string;
            name: components["schemas"]["LocalisedText"];
            /** @description Services of the group in this answer */
            count: number;
        };
        CatalogueService: {
            /** @example vat_monthly */
            key: string;
            name: components["schemas"]["LocalisedText"];
            /** @example vat */
            group: string;
            description: components["schemas"]["LocalisedText"];
            buyers: ("person" | "sole_trader" | "company" | "association")[];
            /**
             * @description `once` and `event` work is started for a client on a date
             * @enum {string}
             */
            recurrence: "monthly" | "quarterly" | "yearly" | "once" | "event";
            stepCount: number;
            documentCount: number;
            /** @description True while no practising accountant has confirmed the steps, roles and dates */
            verify: boolean;
            firmService?: components["schemas"]["FirmServiceRef"];
        };
        ServiceCatalogue: {
            /** @example BG */
            country: string;
            /** @description Version of the country's catalogue file */
            version: number;
            verify: boolean;
            groups: components["schemas"]["CatalogueGroup"][];
            items: components["schemas"]["CatalogueService"][];
        };
        CatalogueDocument: {
            /**
             * @description Document type of the document catalogue
             * @example bank_statement
             */
            type: string;
            name: components["schemas"]["LocalisedText"];
            /**
             * @description The firm-file kind such a file is kept as
             * @enum {string}
             */
            kind: "sales_invoices" | "purchase_invoices" | "bank_statements" | "payroll" | "contracts" | "nra_letters" | "filings" | "other";
        };
        CatalogueServiceDetail: {
            service: components["schemas"]["CatalogueService"];
            steps: components["schemas"]["LocalisedText"][];
            /** @description What the client is asked for */
            documents: components["schemas"]["CatalogueDocument"][];
            /** @description Rule keys of tax-engine's calendar that concern the service; not every one is in a pack yet */
            deadlines: string[];
            /** @description The rule its job is due on; absent when the date is the firm's own */
            dueRule?: string;
            /** @description Days after the period (or the start or event) used while the calendar does not know `dueRule`: a planning date, not a statutory one */
            dueDays: number;
            /** @description How many days before its due date a recurring job is made */
            leadDays?: number;
            /** @enum {string} */
            preparedBy: "assistant" | "accountant" | "partner" | "reception";
            /** @enum {string} */
            review: "none" | "second_person" | "accountant" | "partner";
            clientApproves: boolean;
            /** @description Product records the service uses */
            records: string[];
            verifyNote?: components["schemas"]["LocalisedText"];
        };
        ServiceSeedRequest: {
            /**
             * @example [
             *       "vat_monthly",
             *       "payroll"
             *     ]
             */
            keys: string[];
            /**
             * @description Language of the names and descriptions
             * @default bg
             * @enum {string}
             */
            language: "bg" | "en";
        };
        ServiceSeedResult: {
            created: {
                /** Format: uuid */
                id: string;
                key: string;
            }[];
            /** @description Keys the firm had already, live or retired */
            skipped: string[];
        };
        ServiceSuggestion: {
            serviceKey: string;
            name: components["schemas"]["LocalisedText"];
            group: string;
            /** @enum {string} */
            recurrence: "monthly" | "quarterly" | "yearly" | "once" | "event";
            /** Format: uuid */
            entityId: string;
            reason: components["schemas"]["LocalisedText"];
            firmService?: components["schemas"]["FirmServiceRef"];
        };
        ServiceSuggestions: {
            /** Format: uuid */
            clientId: string;
            items: components["schemas"]["ServiceSuggestion"][];
            /** @description Facts nobody entered that could add suggestions */
            missingFacts: {
                /** Format: uuid */
                entityId: string;
                /** @enum {string} */
                fact: "vatRegistered" | "employees";
            }[];
        };
        /** @description Entity x service x period x fee */
        EngagementData: {
            /** Format: uuid */
            entityId: string;
            /** @example vat_monthly */
            serviceKey: string;
            /** Format: date */
            from: string;
            /** Format: date */
            to?: string | null;
            fee: components["schemas"]["Money"];
            /**
             * @description What `fee` is the price of: the last four (TX04) need the flag `firm.service_catalogue` (off: 400 `not_available`). `fee` stays required: the price of one employee or return, the agreed band, or the fixed part of a percentage (0.00 when there is none)
             * @enum {string}
             */
            feeUnit?: "per_period" | "one_off" | "per_hour" | "per_document_band" | "per_employee" | "per_return" | "percentage";
            /** @description TX04: the least that is charged; only with `per_hour`, `per_employee`, `per_return`, `per_document_band` and `percentage` */
            minimumFee?: components["schemas"]["Money"];
            /**
             * @description TX04: above 0 and at most 100; required with `percentage`, refused with any other unit
             * @example 2.50
             */
            percent?: string;
            /** @description TX04: what the percentage is of, in words; only with `percentage` */
            percentOf?: string;
            /** @description TX04: the fee by number of documents in a period; required with `per_document_band`, refused with any other unit. `upTo` rises; only the last band may leave it out (no limit) */
            documentBands?: components["schemas"]["DocumentBand"][];
            /** @description AF59: the period the work is for (`2026`, `2026-Q1`, `2026-03`), from the proposal line; absent: the period of `from` */
            period?: string | null;
            /**
             * Format: uuid
             * @description The signed proposal that created it
             */
            readonly proposalId?: string | null;
        };
        Engagement: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["EngagementData"];
            status?: {
                /** @enum {string} */
                key?: "active" | "ended";
            };
        };
        EngagementPage: {
            items: components["schemas"]["Engagement"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description A proposal and engagement letter */
        ProposalData: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string | null;
            /** @example Bookkeeping and VAT */
            title: string;
            /**
             * Format: uuid
             * @description Contact who signs
             */
            recipientId?: string | null;
            /** Format: date */
            validUntil?: string | null;
            lines: {
                serviceKey: string;
                /** Format: uuid */
                entityId?: string | null;
                /** Format: date */
                from?: string;
                /**
                 * Format: date
                 * @description AF32: end of the term; a yearly renewal is proposed before it
                 */
                to?: string | null;
                fee: components["schemas"]["Money"];
                previousFee?: components["schemas"]["Money"];
                /** Format: uuid */
                engagementId?: string;
                /** @description AF59: the period the work is for (a tax year for a personal return), when not the period of `from`; the engagement keeps it */
                period?: string;
                /**
                 * @description TX04: absent, the engagement's unit follows the recurrence of the service. What `fee` is the price of: the last four (TX04) need the flag `firm.service_catalogue` (off: 400 `not_available`). `fee` stays required: the price of one employee or return, the agreed band, or the fixed part of a percentage (0.00 when there is none)
                 * @enum {string}
                 */
                feeUnit?: "per_period" | "one_off" | "per_hour" | "per_document_band" | "per_employee" | "per_return" | "percentage";
                /** @description TX04: the least that is charged; only with `per_hour`, `per_employee`, `per_return`, `per_document_band` and `percentage` */
                minimumFee?: components["schemas"]["Money"];
                /**
                 * @description TX04: above 0 and at most 100; required with `percentage`, refused with any other unit
                 * @example 2.50
                 */
                percent?: string;
                /** @description TX04: what the percentage is of, in words; only with `percentage` */
                percentOf?: string;
                /** @description TX04: the fee by number of documents in a period; required with `per_document_band`, refused with any other unit. `upTo` rises; only the last band may leave it out (no limit) */
                documentBands?: components["schemas"]["DocumentBand"][];
            }[];
            readonly total?: components["schemas"]["Money"] | null;
            /** Format: date-time */
            readonly sentAt?: string | null;
            /** Format: date-time */
            readonly signedAt?: string | null;
            /**
             * Format: uuid
             * @description The signed letter in document-service (set when document-service stores it; not yet)
             */
            readonly documentId?: string | null;
            /** @description AF32 (flag firm.proposals): the engagement letter text from the firm template; a blank one gets the default text when sent */
            letter?: string | null;
            /**
             * @description AF32: renewal when the yearly renewal sweep made it
             * @enum {string}
             */
            readonly kind?: "new" | "renewal";
            /** @description AF32: SHA-256 (hex) of the title, letter, validity and lines, set when sent */
            readonly contentHash?: string;
            /** Format: date-time */
            readonly viewedAt?: string;
            readonly declineReason?: string;
            /**
             * Format: uuid
             * @description V44: the consumer information it was sent with; only for a private person
             */
            readonly consumerInformationId?: string | null;
            /**
             * Format: date-time
             * @description V44: when the private person withdrew from the contract; the proposal stays `signed`
             */
            readonly consumerWithdrawnAt?: string | null;
        };
        Proposal: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["ProposalData"];
            status?: {
                /** @enum {string} */
                key?: "draft" | "sent" | "viewed" | "signed" | "declined" | "withdrawn" | "expired";
            };
        };
        FeeChangeRequest: {
            /** @example 3.5 */
            percent: string;
        };
        /** @description What a fee change did to one proposal line */
        FeeLetterLine: {
            serviceKey: string;
            /** Format: uuid */
            entityId?: string | null;
            /** Format: date */
            periodFrom: string;
            /** Format: date */
            periodTo?: string | null;
            previousFee: components["schemas"]["Money"];
            newFee: components["schemas"]["Money"];
            /**
             * Format: date
             * @description The day the new fee applies from
             */
            effectiveFrom: string;
        };
        /** @description The notice that goes with a fee-changed proposal (AF36); `sent` is read-only */
        FeeLetter: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            proposalId: string;
            /** @enum {string} */
            status: "draft" | "sent";
            lines: components["schemas"]["FeeLetterLine"][];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            sentAt?: string | null;
        };
        FeeLetterPage: {
            items: components["schemas"]["FeeLetter"][];
        };
        AcceptProposalRequest: {
            /** @description The client ticked that they accept the letter */
            consent: boolean;
            /** @description The name typed as the signature */
            signerName: string;
            /** @description The `contentHash` of the proposal the client read */
            contentHash: string;
            /** @description Hash of the client's address (the BFF hashes it; never the address) */
            ipHash?: string | null;
            /** @description V44: `consumer.informationHash` as shown; required for a private person (400), ignored for others */
            consumerInformationHash?: string;
            /** @description V44: the person ticked the express request to start at once; only together with the acknowledgement */
            expressRequest?: components["schemas"]["ConsumerTextConsent"];
            /** @description V44: the person ticked what an early start means for the right of withdrawal */
            withdrawalAcknowledgement?: components["schemas"]["ConsumerTextConsent"];
        };
        DeclineProposalRequest: {
            reason: string;
        };
        PortalProposal: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            status: "sent" | "viewed" | "signed" | "declined" | "expired";
            title?: string;
            letter?: string;
            /** Format: date */
            validUntil?: string;
            lines: {
                serviceKey?: string;
                /** Format: uuid */
                entityId?: string;
                /** Format: date */
                from?: string;
                /** Format: date */
                to?: string;
                fee?: components["schemas"]["Money"];
                previousFee?: components["schemas"]["Money"];
            }[];
            total?: components["schemas"]["Money"];
            /** @description SHA-256 (hex) of what is signed; sent back with the acceptance */
            contentHash?: string;
            /** Format: date-time */
            sentAt?: string;
            /** Format: date-time */
            signedAt?: string;
            declineReason?: string;
            /** @description The client may still accept or decline (out for signature and valid today) */
            open: boolean;
            /** @description The name typed when accepted online */
            signerName?: string;
            /** Format: date-time */
            acceptedAt?: string;
            /** @description V44: only for a client group that is a private person */
            consumer?: components["schemas"]["ConsumerBlock"];
        };
        LocalText: {
            bg: string;
            en: string;
        };
        /** @description V44: words the person states; send the version back */
        ConsumerStatement: {
            version: string;
            bg: string;
            en: string;
        };
        /** @description V44: who the contract is with (the firm's legal details when the proposal was sent) */
        ConsumerTrader: {
            name: string;
            seat: string;
            address: string;
            phone: string;
            email: string;
            registerEntry: string;
            vatRegistered: boolean;
            vatNumber: string | null;
        };
        ConsumerLine: {
            /** @description The place of the line in the proposal, from 0 */
            index: number;
            serviceKey: string;
            name: string;
            description: string | null;
            entityName: string | null;
            /** Format: date */
            from: string | null;
            /** Format: date */
            to: string | null;
            /** @description The one period the work is for (`2026`, `2026-Q1`, `2026-03`) */
            period: string | null;
            /** @enum {string} */
            recurrence: "none" | "monthly" | "quarterly" | "yearly";
            /**
             * @description How the price is shared after a withdrawal
             * @enum {string}
             */
            basis: "by_time" | "by_work" | "metered";
            price: components["schemas"]["Money"];
            /** @description The VAT rate in percent included in `price`; null: the firm charges no VAT */
            vatRate: string | null;
            /** @description What else the price depends on, in words */
            priceTerms: components["schemas"]["LocalText"] | null;
        };
        ConsumerWithdrawalLine: {
            index: number;
            /** @enum {string} */
            basis: "by_time" | "by_work" | "metered";
            price: components["schemas"]["Money"];
            /** @description What the firm said was done */
            performedPercent: string | null;
            /** @description What the person owes for it; null: the firm has not said yet, or the price is metered */
            payable: components["schemas"]["Money"] | null;
        };
        /** @description V44: the receipt of the withdrawal */
        ConsumerWithdrawal: {
            /** Format: date-time */
            receivedAt: string;
            statementVersion: string;
            consumerName: string;
            lines: components["schemas"]["ConsumerWithdrawalLine"][];
            payable: components["schemas"]["Money"] | null;
            /** @description The rest of the price: paid back when it was paid. Billing records payments, not this service */
            notOwed: components["schemas"]["Money"] | null;
            /**
             * Format: date
             * @description The last day for the firm to pay back
             */
            refundBy: string;
            /** @description False: the firm still has to say how much was done */
            settled: boolean;
        };
        ConsumerContract: {
            /** Format: date-time */
            concludedAt: string;
            /**
             * Format: date-time
             * @description Exclusive
             */
            withdrawalEndsAt: string;
            /**
             * Format: date
             * @description The last day to withdraw
             */
            lastDay: string;
            /** @description Both statements were given */
            earlyStart: boolean;
            /**
             * Format: date-time
             * @description The earliest the work may start
             */
            startsAt: string;
            /** @description For the firm: the engagements were made. In the portal: the work may have started (`startsAt` has come); a hold inside the firm is never shown (V47) */
            started: boolean;
            /** @description Show "Withdraw from the contract here" */
            canWithdraw: boolean;
            withdrawal: components["schemas"]["ConsumerWithdrawal"] | null;
        };
        /**
         * @description V44: what a private person must have before accepting (ЗЗП чл. 47 [verify]), frozen when the proposal was sent, and the
         *     contract once accepted. `text` says all of it; the other fields are the same facts to lay out.
         */
        ConsumerBlock: {
            informationVersion: string;
            /** @description SHA-256 (hex) over the UTF-8 of `text.bg`, an empty line and `text.en`; the acceptance quotes it */
            informationHash: string;
            text: components["schemas"]["LocalText"];
            trader: components["schemas"]["ConsumerTrader"];
            lines: components["schemas"]["ConsumerLine"][];
            /** @description All taxes included, one period of each service; null when a price depends on a quantity */
            total: components["schemas"]["Money"] | null;
            withdrawalDays: number;
            refundDays: number;
            expressRequest: components["schemas"]["ConsumerStatement"];
            withdrawalAcknowledgement: components["schemas"]["ConsumerStatement"];
            withdrawalStatement: components["schemas"]["ConsumerStatement"];
            modelForm: components["schemas"]["LocalText"];
            contract: components["schemas"]["ConsumerContract"] | null;
        };
        ConsumerTextConsent: {
            /** @description The version of the words ticked */
            textVersion: string;
        };
        WithdrawContractRequest: {
            /** @description The version of `withdrawalStatement` shown */
            statementVersion: string;
            /** @description The person's name: letters, spaces, dots, apostrophes and hyphens */
            consumerName: string;
        };
        SettleWithdrawalRequest: {
            lines: components["schemas"]["PerformedLine"][];
        };
        PerformedLine: {
            index: number;
            /** @example 40 */
            performedPercent: string;
        };
        ConsumerContractCopy: {
            /** Format: uuid */
            proposalId: string;
            /** @description A name for the saved file; nothing personal in it */
            fileName: string;
            /** @example text/plain; charset=utf-8 */
            mediaType: string;
            /** @description The whole content of the file */
            document: string;
        };
        PortalEntity: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            name: string;
            /** @enum {string} */
            kind: "company" | "sole_trader" | "person" | "association";
        };
        PortalEntityPage: {
            items: components["schemas"]["PortalEntity"][];
        };
        PortalProposalPage: {
            items: components["schemas"]["PortalProposal"][];
        };
        ProposalPage: {
            items: components["schemas"]["Proposal"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        FilingAuthority: {
            /** Format: uuid */
            entityId: string;
            /** @enum {string} */
            authority: "nra" | "nssi";
            /** Format: date */
            asOf: string;
            filers: {
                /** @description The member's account id (token `sub`) */
                memberId: string;
                /** @enum {string} */
                via: "member_poa" | "firm_poa";
                /** Format: uuid */
                poaId: string;
                /** Format: date */
                validTo?: string | null;
            }[];
            /** @description The firm's own valid power of attorney for the entity and authority */
            firmPower?: {
                /** Format: uuid */
                poaId?: string;
                /** Format: date */
                validTo?: string | null;
            } | null;
        };
        /** @description A power of attorney */
        PoaData: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string;
            /** @enum {string} */
            scope: "general" | "tax_authority" | "social_security" | "vat";
            /** Format: date */
            signedOn?: string | null;
            /** Format: date */
            expiresOn?: string | null;
            /**
             * Format: date
             * @description When it was registered with the authority
             */
            registeredOn?: string | null;
            /**
             * Format: uuid
             * @description The scanned original in document-service
             */
            documentId?: string | null;
            /**
             * @description AF33: who holds the power: one member (with `holderId`) or the firm
             * @default firm
             * @enum {string}
             */
            holderKind: "member" | "firm";
            /**
             * Format: uuid
             * @description AF33: the member's account id; an active member (400 `not_member`); only with `holderKind` member
             */
            holderId?: string | null;
            /** @description AF33: what the power covers; none listed: it permits no filing */
            capabilities?: ("filing" | "eservices" | "representation")[];
            /**
             * Format: uuid
             * @description AF59: the individual proposal it was drafted with (`poaWithProposal`), set by the server; the notice to sign names it too
             */
            readonly proposalId?: string | null;
            /** @description V45: the full name of the member who holds it, for the text the client reads; only with `holderKind` member (400 `not_allowed`) */
            holderName?: string | null;
            /**
             * Format: date-time
             * @description V45: when the client approved the full text online (not a signature). From then on the fields the text is made from do not change (400 `approved`): revoke and prepare the power again
             */
            readonly approvedAt?: string | null;
            /**
             * Format: date-time
             * @description V45: when the client withdrew it in the portal
             */
            readonly withdrawnAt?: string | null;
            /**
             * Format: date-time
             * @description V45: when a revoked power was last prepared again; earlier approvals no longer count
             */
            readonly preparedAt?: string | null;
        };
        Poa: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["PoaData"];
            status?: {
                /** @enum {string} */
                key?: "draft" | "signing" | "signed" | "active" | "renewing" | "revoked";
            };
        };
        PoaPage: {
            items: components["schemas"]["Poa"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description A KEP certificate */
        KepData: {
            /**
             * Format: uuid
             * @description A member's account id (token `sub`) or a contact id; never changes
             */
            holderId: string;
            /**
             * @default member
             * @enum {string}
             */
            holderKind: "member" | "contact";
            /** @example Example Trust Services */
            provider?: string;
            /**
             * @description AF33: the issuer [verify the list]
             * @enum {string}
             */
            issuer?: "b_trust" | "infonotary" | "evrotrust" | "stampit" | "other";
            /** @description AF33: serial number or fingerprint (hex), never a key or a PIN */
            serial?: string;
            /** Format: date */
            expiresOn: string;
        };
        Kep: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["KepData"];
            status?: {
                /** @enum {string} */
                key?: "valid" | "ordered";
            };
        };
        KepPage: {
            items: components["schemas"]["Kep"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description An intake form and its answers */
        IntakeFormData: {
            /** Format: uuid */
            clientId: string;
            /** @example new_company */
            templateKey?: string;
            /** Format: date-time */
            readonly sentAt?: string | null;
            /** Format: date-time */
            readonly submittedAt?: string | null;
            answers?: {
                /** @example registered_address */
                question: string;
                /** @description Personal data; never logged */
                answer?: string | number | boolean | null;
            }[];
        };
        IntakeForm: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["IntakeFormData"];
            status?: {
                /** @enum {string} */
                key?: "draft" | "sent" | "submitted";
            };
        };
        IntakeFormPage: {
            items: components["schemas"]["IntakeForm"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        /** @description Links an identity account to a client group */
        PortalAccessData: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            contactId: string;
            /**
             * Format: uuid
             * @description The identity-service account (token `sub`), set when they accept the invitation
             */
            readonly accountId?: string | null;
            /** @description Entities the person may use; empty means all of the group */
            entityIds?: string[];
            /** @description Each adds `portal.<right>`; every active access may also read and write to the firm (`portal.read`, `portal.message`) */
            rights: ("sign" | "pay" | "upload" | "approve")[];
            /** Format: date-time */
            readonly invitedAt?: string | null;
            /**
             * Format: uuid
             * @description The invitation sent last and not accepted yet
             */
            readonly invitationId?: string | null;
            /**
             * @description AF56: how the access came to be (absent: invitation)
             * @enum {string|null}
             */
            readonly origin?: "invitation" | "self_signup" | null;
        };
        PortalAccess: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["PortalAccessData"];
            status?: {
                /** @enum {string} */
                key?: "invited" | "active" | "removed";
            };
        };
        PortalAccessPage: {
            items: components["schemas"]["PortalAccess"][];
            nextCursor: string | null;
            counts?: {
                [key: string]: number;
            };
        };
        SendProposalRequest: {
            /** @description Cover text for the e-mail */
            message?: string;
            /**
             * @default portal
             * @enum {string}
             */
            channel: "portal" | "email";
        };
        SignCallback: {
            /** @description Provider event id; repeats are ignored */
            eventId: string;
            /**
             * @description `viewed`: the signer opened it (the demo's "Opened by the client")
             * @enum {string}
             */
            outcome: "viewed" | "signed" | "declined";
            /** Format: date-time */
            occurredAt?: string;
            /** @description Provider reference of the signed file */
            signedDocumentRef?: string;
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
         *     `delete_not_allowed` (with `reason`), `duplicate`, `content_changed` (the text signed is not the one now stored)
         *     or `slug_taken` (another firm's public page has the address, or a deleted firm's had it), `proposal_expired`,
         *     `firm_details_incomplete` (with `missing`), `clearance_required` (the firm's own check of the client is not finished),
         *     `consumer_information_missing`, `withdrawal_period_over`, `already_settled`
         */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ConflictProblem"];
            };
        };
        /**
         * @description What a client's portal contact may get: `transition_not_allowed` (also while the firm is not ready, without saying why),
         *     `record_changed`, `record_locked`, `content_changed` (the text read is not the one now stored), `proposal_expired`,
         *     `consumer_information_missing` or `withdrawal_period_over`. Never `clearance_required`: the firm's own checks are not
         *     the client's to know (V47).
         */
        PortalConflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["PortalConflictProblem"];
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
        /** @description Only records whose `expiresOn` is at most this many days from today (already expired included) */
        ExpiringWithin: number;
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
    listClientGroups: {
        parameters: {
            query?: {
                /** @description Status key */
                status?: string;
                /** @description A member's account id (token `sub`, identity `MemberData.userId`) */
                assignee?: string;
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
                    "application/json": components["schemas"]["ClientGroupPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createClientGroup: {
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
                "application/json": components["schemas"]["ClientGroupData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientGroup"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getClientGroup: {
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
                    "application/json": components["schemas"]["ClientGroup"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateClientGroup: {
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
                "application/merge-patch+json": components["schemas"]["ClientGroupData"];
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
                    "application/json": components["schemas"]["ClientGroup"];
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
    transitionClientGroup: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientGroup"];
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
    listClientGroupHistory: {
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
            /** @description One page of history lines */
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
    getServiceSuggestions: {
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
                    "application/json": components["schemas"]["ServiceSuggestions"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    bulkClientGroup: {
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
            /** @description One result per id */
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
    listEntitys: {
        parameters: {
            query?: {
                /** @description Status key */
                status?: string;
                /** @description Client group id */
                client?: string;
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
                    "application/json": components["schemas"]["EntityPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createEntity: {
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
                "application/json": components["schemas"]["EntityData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Entity"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getEntity: {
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
                    "application/json": components["schemas"]["Entity"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteEntity: {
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
    updateEntity: {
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
                "application/merge-patch+json": components["schemas"]["EntityData"];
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
                    "application/json": components["schemas"]["Entity"];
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
    transitionEntity: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Entity"];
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
    getFilingAuthority: {
        parameters: {
            query?: {
                /** @description The authority (default `nra`) */
                authority?: "nra" | "nssi";
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Who may file today (a Sofia date) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FilingAuthority"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    listEntityHistory: {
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
            /** @description One page of history lines */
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
    matchContactsByEmail: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactMatchRequest"];
            };
        };
        responses: {
            /** @description The matching contacts (ids only) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ContactMatches"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
        };
    };
    getFilingAuthorityForService: {
        parameters: {
            query: {
                /** @description The firm the entity belongs to */
                firmId: string;
                /** @description The authority (default `nra`) */
                authority?: "nra" | "nssi";
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Who may file today (a Sofia date) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FilingAuthority"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
        };
    };
    listContacts: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id */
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
                    "application/json": components["schemas"]["ContactPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createContact: {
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
                "application/json": components["schemas"]["ContactData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Contact"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getContact: {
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
                    "application/json": components["schemas"]["Contact"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteContact: {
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
    updateContact: {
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
                "application/merge-patch+json": components["schemas"]["ContactData"];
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
                    "application/json": components["schemas"]["Contact"];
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
    transitionContact: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Contact"];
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
    listContactHistory: {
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
            /** @description One page of history lines */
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
    listFacts: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id */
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
                    "application/json": components["schemas"]["FactPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createFact: {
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
                "application/json": components["schemas"]["FactData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Fact"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFact: {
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
                    "application/json": components["schemas"]["Fact"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteFact: {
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
    updateFact: {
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
                "application/merge-patch+json": components["schemas"]["FactData"];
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
                    "application/json": components["schemas"]["Fact"];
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
    transitionFact: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Fact"];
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
    listFactHistory: {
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
            /** @description One page of history lines */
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
    listAssignments: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description A member's account id (token `sub`, identity `MemberData.userId`) */
                assignee?: string;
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
                    "application/json": components["schemas"]["AssignmentPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createAssignment: {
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
                "application/json": components["schemas"]["AssignmentData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Assignment"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getAssignment: {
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
                    "application/json": components["schemas"]["Assignment"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteAssignment: {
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
    updateAssignment: {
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
                "application/merge-patch+json": components["schemas"]["AssignmentData"];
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
                    "application/json": components["schemas"]["Assignment"];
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
    transitionAssignment: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Assignment"];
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
    listAssignmentHistory: {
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
            /** @description One page of history lines */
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
    listServices: {
        parameters: {
            query?: {
                /** @description Status key */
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
                    "application/json": components["schemas"]["ServicePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createService: {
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
                "application/json": components["schemas"]["ServiceData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Service"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    seedServices: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ServiceSeedRequest"];
            };
        };
        responses: {
            /** @description What was made and what was skipped */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ServiceSeedResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getServiceCatalogue: {
        parameters: {
            query?: {
                /** @description Only this group (400 `not_found` for an unknown one) */
                group?: string;
                /** @description Text in the key, the names or the descriptions, in either language */
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The catalogue */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ServiceCatalogue"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getCatalogueService: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Service key */
                key: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The service */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogueServiceDetail"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getService: {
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
                    "application/json": components["schemas"]["Service"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteService: {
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
    updateService: {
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
                "application/merge-patch+json": components["schemas"]["ServiceData"];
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
                    "application/json": components["schemas"]["Service"];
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
    transitionService: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Service"];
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
    listServiceHistory: {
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
            /** @description One page of history lines */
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
    listEngagements: {
        parameters: {
            query?: {
                /** @description Status key */
                status?: string;
                /** @description Client group id */
                client?: string;
                /** @description Entity id */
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
                    "application/json": components["schemas"]["EngagementPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createEngagement: {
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
                "application/json": components["schemas"]["EngagementData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Engagement"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getEngagement: {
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
                    "application/json": components["schemas"]["Engagement"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteEngagement: {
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
    updateEngagement: {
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
                "application/merge-patch+json": components["schemas"]["EngagementData"];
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
                    "application/json": components["schemas"]["Engagement"];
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
    transitionEngagement: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Engagement"];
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
    listEngagementHistory: {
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
            /** @description One page of history lines */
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
    listProposals: {
        parameters: {
            query?: {
                /** @description Status key */
                status?: string;
                /** @description Client group id */
                client?: string;
                /** @description A member's account id (token `sub`, identity `MemberData.userId`) */
                assignee?: string;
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
                    "application/json": components["schemas"]["ProposalPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createProposal: {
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
                "application/json": components["schemas"]["ProposalData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Proposal"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getProposal: {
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
                    "application/json": components["schemas"]["Proposal"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteProposal: {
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
    updateProposal: {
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
                "application/merge-patch+json": components["schemas"]["ProposalData"];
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
                    "application/json": components["schemas"]["Proposal"];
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
    transitionProposal: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Proposal"];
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
    listProposalHistory: {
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
            /** @description One page of history lines */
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
    sendProposal: {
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
                    "application/json": components["schemas"]["Proposal"];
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
    changeProposalFees: {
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
                "application/json": components["schemas"]["FeeChangeRequest"];
            };
        };
        responses: {
            /** @description The draft with the new fees */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Proposal"];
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
    getProposalFeeLetter: {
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
            /** @description The letter */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FeeLetter"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalGetProposalFeeLetter: {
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
            /** @description The letter */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FeeLetter"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListEntities: {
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
            /** @description The entities */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalEntityPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListFeeLetters: {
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
            /** @description The letters */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FeeLetterPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListProposals: {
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
            /** @description The proposals */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalProposalPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalGetProposal: {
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
            /** @description The proposal */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalProposal"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalAcceptProposal: {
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
                "application/json": components["schemas"]["AcceptProposalRequest"];
            };
        };
        responses: {
            /** @description The signed proposal */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalProposal"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["PortalConflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalGetContractCopy: {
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
            /** @description The confirmation */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConsumerContractCopy"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalWithdrawFromContract: {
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
                "application/json": components["schemas"]["WithdrawContractRequest"];
            };
        };
        responses: {
            /** @description The contract with the withdrawal received */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConsumerBlock"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["PortalConflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getConsumerContract: {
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
            /** @description The contract */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConsumerBlock"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    settleConsumerWithdrawal: {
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
                "application/json": components["schemas"]["SettleWithdrawalRequest"];
            };
        };
        responses: {
            /** @description The contract with the settled withdrawal */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConsumerBlock"];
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
    portalDeclineProposal: {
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
                "application/json": components["schemas"]["DeclineProposalRequest"];
            };
        };
        responses: {
            /** @description The declined proposal */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalProposal"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["PortalConflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalReadNewsConsent: {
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
            /** @description Her last decision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NewsConsent"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalDecideNewsConsent: {
        parameters: {
            query: {
                client: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NewsConsentRequest"];
            };
        };
        responses: {
            /** @description Her last decision after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NewsConsent"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListPoas: {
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
            /** @description The powers of attorney */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalPoaPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalApprovePoa: {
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
                "application/json": components["schemas"]["ApprovePoaRequest"];
            };
        };
        responses: {
            /** @description The approved power of attorney */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalPoa"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["PortalConflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalGetPoaCopy: {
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
            /** @description The copy */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PoaCopy"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalWithdrawPoa: {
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
            /** @description The withdrawn power of attorney */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalPoa"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["PortalConflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getPoaText: {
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
            /** @description The text */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PoaTextView"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    proposalSignCallback: {
        parameters: {
            query?: never;
            header: {
                /** @description The provider's HMAC of the raw body */
                "X-Signature": string;
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SignCallback"];
            };
        };
        responses: {
            /** @description Accepted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    listPoas: {
        parameters: {
            query?: {
                /** @description Status key */
                status?: string;
                /** @description Client group id */
                client?: string;
                /** @description Entity id */
                entity?: string;
                /** @description Only records whose `expiresOn` is at most this many days from today (already expired included) */
                expiringWithin?: components["parameters"]["ExpiringWithin"];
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
                    "application/json": components["schemas"]["PoaPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createPoa: {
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
                "application/json": components["schemas"]["PoaData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Poa"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getPoa: {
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
                    "application/json": components["schemas"]["Poa"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deletePoa: {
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
    updatePoa: {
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
                "application/merge-patch+json": components["schemas"]["PoaData"];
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
                    "application/json": components["schemas"]["Poa"];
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
    transitionPoa: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Poa"];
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
    listPoaHistory: {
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
            /** @description One page of history lines */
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
    listKeps: {
        parameters: {
            query?: {
                /** @description Status key */
                status?: string;
                /** @description The holder: a member's account id (token `sub`) or a contact id */
                holder?: string;
                /** @description Only records whose `expiresOn` is at most this many days from today (already expired included) */
                expiringWithin?: components["parameters"]["ExpiringWithin"];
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
                    "application/json": components["schemas"]["KepPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createKep: {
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
                "application/json": components["schemas"]["KepData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Kep"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getKep: {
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
                    "application/json": components["schemas"]["Kep"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteKep: {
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
    updateKep: {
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
                "application/merge-patch+json": components["schemas"]["KepData"];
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
                    "application/json": components["schemas"]["Kep"];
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
    transitionKep: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Kep"];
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
    listKepHistory: {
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
            /** @description One page of history lines */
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
    listIntakeForms: {
        parameters: {
            query?: {
                /** @description Status key */
                status?: string;
                /** @description Client group id */
                client?: string;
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
                    "application/json": components["schemas"]["IntakeFormPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createIntakeForm: {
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
                "application/json": components["schemas"]["IntakeFormData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeForm"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getIntakeForm: {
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
                    "application/json": components["schemas"]["IntakeForm"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteIntakeForm: {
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
    updateIntakeForm: {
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
                "application/merge-patch+json": components["schemas"]["IntakeFormData"];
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
                    "application/json": components["schemas"]["IntakeForm"];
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
    transitionIntakeForm: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeForm"];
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
    listIntakeFormHistory: {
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
            /** @description One page of history lines */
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
    listPortalAccesss: {
        parameters: {
            query?: {
                /** @description Status key */
                status?: string;
                /** @description Client group id */
                client?: string;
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
                    "application/json": components["schemas"]["PortalAccessPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createPortalAccess: {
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
                "application/json": components["schemas"]["PortalAccessData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalAccess"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getPortalAccess: {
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
                    "application/json": components["schemas"]["PortalAccess"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deletePortalAccess: {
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
    updatePortalAccess: {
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
                "application/merge-patch+json": components["schemas"]["PortalAccessData"];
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
                    "application/json": components["schemas"]["PortalAccess"];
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
    transitionPortalAccess: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalAccess"];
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
    invitePortalAccess: {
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
            /** @description The portal access, with its invitation */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalAccess"];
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
    listPortalAccessHistory: {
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
            /** @description One page of history lines */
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
    listLeads: {
        parameters: {
            query?: {
                /** @description Status key */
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
                    "application/json": components["schemas"]["LeadPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createLead: {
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
                "application/json": components["schemas"]["LeadData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Lead"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getLead: {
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
                    "application/json": components["schemas"]["Lead"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteLead: {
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
    updateLead: {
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
                "application/merge-patch+json": components["schemas"]["LeadData"];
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
                    "application/json": components["schemas"]["Lead"];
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
    transitionLead: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Lead"];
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
    listLeadHistory: {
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
            /** @description One page of history lines */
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
    listRelatedPeople: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id */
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
                    "application/json": components["schemas"]["RelatedPersonPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createRelatedPerson: {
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
                "application/json": components["schemas"]["RelatedPersonData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RelatedPerson"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getRelatedPerson: {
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
                    "application/json": components["schemas"]["RelatedPerson"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteRelatedPerson: {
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
    updateRelatedPerson: {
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
                "application/merge-patch+json": components["schemas"]["RelatedPersonData"];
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
                    "application/json": components["schemas"]["RelatedPerson"];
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
    transitionRelatedPerson: {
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
            /** @description The updated record */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RelatedPerson"];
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
    listRelatedPersonHistory: {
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
            /** @description One page of history lines */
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
    getFirmLegalDetails: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The details */
            200: {
                headers: {
                    /** @description The version for `If-Match`; none while nothing is set */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmLegalDetails"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateFirmLegalDetails: {
        parameters: {
            query?: never;
            header?: {
                "If-Match"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmLegalDetailsUpdate"];
            };
        };
        responses: {
            /** @description The details after the change */
            200: {
                headers: {
                    /** @description The new version */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmLegalDetails"];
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
    getFirmBranding: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The branding */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Branding"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateFirmBranding: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BrandingUpdate"];
            };
        };
        responses: {
            /** @description The branding after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Branding"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    uploadFirmBrandingLogo: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BrandingLogoUpload"];
            };
        };
        responses: {
            /** @description The branding with the new logo */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Branding"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteFirmBrandingLogo: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The branding without a logo */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Branding"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getPublicBranding: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                firmId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The branding */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Branding"];
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
        };
    };
    getPublicPage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The page */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmPublicPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updatePublicPage: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmPublicPageUpdate"];
            };
        };
        responses: {
            /** @description The page after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmPublicPage"];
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
    getPublicFirmSlug: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                firmId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The page's address */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicFirmSlug"];
                };
            };
            404: components["responses"]["NotFound"];
        };
    };
    getPublicFirmPage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicFirmPage"];
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
        };
    };
    createIndividualProposal: {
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
                "application/json": components["schemas"]["IndividualProposalRequest"];
            };
        };
        responses: {
            /** @description The draft proposal */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Proposal"];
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
