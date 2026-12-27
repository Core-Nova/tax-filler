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
        /**
         * My work today: waiting for my review, risk, my time this week, my meetings
         * @description Sections: `my-work`, `waiting-for-review`, `risk`, `my-time`, `invoices` (only for `invoice.read` holders),
         *     `meetings`, `my-jobs`, `my-triage`. `meetings` (AX12) lists the member's meetings that start today, in time
         *     order: items `{meetingId, clientId?, start, end?, status, statusLabel?}` (`statusLabel` in the language of
         *     `Accept-Language`). No title, place or client name: the app names the client from its own directory. It comes
         *     from insights-service with the counts, so it is named in `partial` when that service does not answer; an
         *     older insights-service sends none and the section is empty.
         */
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
        /**
         * The triage inbox with counts
         * @description With `client` every list (and its count) is that client group's own: the filter is conversation-service's `client` parameter of `GET /v1/triage-items`, never applied over a page here. A conversation thread is read with the generic `GET /api/firm/v1/threads/{id}` (`/api/firm/v1/{records}/{id}`): the member's own token, so a restricted client, another firm's thread or a deleted one is that route's 404.
         */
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
        /**
         * The planner for one week
         * @description Section `items`: one row per job due date, deadline, meeting and absence. A `meeting` row carries `startsAt`
         *     and `endsAt` (when the event names one) next to `date`, and `stateLabel` (the label of `state`).
         */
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
    "/api/firm/v1/reports/{name}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One report as a CSV file (AF36)
         * @description insights-service's `GET /v1/reports/{name}/export` with the caller's token (flag `firm.reports`, 404 while off).
         *     The file is UTF-8 with a byte order mark, one row per report row, no names (ids only), decimals as plain numbers,
         *     cells that start with a formula character prefixed with an apostrophe. The BFF sends the bytes as they came.
         */
        get: operations["firmReportExport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/branding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's portal branding (AF27)
         * @description practice-service's `GET /v1/firm-branding` (flag `firm.portal_branding`, 404 while off). `version` 0 while nothing is set.
         */
        get: operations["firmBranding"];
        /**
         * Sets the display name and the accent colour of the portal (AF27)
         * @description practice-service's `PUT /v1/firm-branding`: both values replaced (null clears one). A colour on which neither white
         *     nor near-black text reaches WCAG AA 4.5:1 is 400 `validation_failed` with code `low_contrast` on `accentColour`.
         */
        put: operations["firmSetBranding"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/branding/logo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Sets the portal logo, a PNG or JPEG of at most 100 KB (AF27)
         * @description practice-service's `PUT /v1/firm-branding/logo`. The type is read from the bytes (`type_mismatch`), a PNG is at
         *     most 2048 pixels a side (`too_large`); SVG and other types are refused (`unsupported_type`).
         */
        put: operations["firmSetBrandingLogo"];
        post?: never;
        /** Removes the portal logo (AF27) */
        delete: operations["firmDeleteBrandingLogo"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/capacity/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Weekly working hours of the firm and its members (AF36)
         * @description work-service's `GET /v1/capacity/settings` (flag `firm.reports`, 404 while off).
         */
        get: operations["firmCapacitySettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/capacity/settings/default": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Sets the firm's default weekly hours (AF36) */
        put: operations["firmSetDefaultCapacity"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/capacity/settings/members/{memberId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Sets or takes away one member's own weekly hours (AF36) */
        put: operations["firmSetMemberCapacity"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/planner/week": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The planner's week: planned hours against capacity per member, with their jobs and tasks (AF36)
         * @description work-service's `GET /v1/planner/week` (flag `firm.reports`, 404 while off), passed on with the caller's token. Work of restricted clients the caller may not see is left out of the items. Not the same route as `/api/firm/v1/planner`, insights-service's read model of due dates.
         */
        get: operations["firmPlannerWeek"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/planner/moves": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Hands a job or task to another active member (AF36)
         * @description work-service's `POST /v1/planner/moves` (flag `firm.reports`): the ordinary edit of the job's preparer or the task's assignee, so the rules of the record, its history line and its events apply. Only a partner (`firm.manage`).
         */
        post: operations["firmPlannerMove"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/job-templates/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Makes the jobs of recurring work due within each job template's lead days (AF08)
         * @description Passed to work-service `POST /v1/job-templates/generate` with the caller's token (flag `firm.recurring_work`; off: 404). For every active job template, one job per engagement of its service and per period due from `asOf` (default today) to the template's lead days after it, with the due date of the compliance calendar of the tax-engine rule pack (every date `[verify]` there) or the template's own days after the period. Running it again makes nothing twice. The job templates themselves are the record type `job-templates`.
         */
        post: operations["firmGenerateRecurringJobs"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/service-catalogue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The ready-made services of the country, with the ones the firm has already (TX16)
         * @description practice-service's `GET /v1/service-catalogue` (flag `firm.service_catalogue`, 404 while off), passed on with the caller's token. No prices: the firm sets its own.
         */
        get: operations["firmServiceCatalogue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/service-catalogue/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One ready-made service: its steps, documents, dates and roles (TX16)
         * @description practice-service's `GET /v1/service-catalogue/{key}` with `deadlineTitles`: the names of its deadline rules from the year's rule pack in tax-engine. A rule no pack holds yet has the title null; when tax-engine did not answer every title is null and `partial` names `deadlineTitles`.
         */
        get: operations["firmCatalogueService"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/service-catalogue/add": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Adds chosen ready-made services to the firm: its catalogue, then the job templates (TX16)
         * @description Two steps with the caller's token: practice-service's `POST /v1/services/seed`, then work-service's `POST /v1/job-templates/seed`. A refusal of the first is the answer and nothing was made. When the services are added but the templates are not, the answer is still 200 and `templates.status` says so: `failed` (send the same request again; what exists is skipped in both places) or `off` (work-service answers 404: recurring work is not on for the firm). No fee is set.
         */
        post: operations["firmAddCatalogueServices"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/service-suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Services a client could need, each with its reason (TX16)
         * @description practice-service's `GET /v1/clients/{id}/service-suggestions` (flag `firm.service_catalogue`, 404 while off). Nothing is made: a person decides.
         */
        get: operations["firmServiceSuggestions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/job-templates/{id}/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Starts one-off work from a job template for a client on a date (TX16)
         * @description work-service's `POST /v1/job-templates/{id}/start`. With `sendRequest` the document list goes to the client in the same step. 409 `not_on_demand` for a recurring template, `template_paused` for a paused one, `duplicate` for a second job of the engagement in the period.
         */
        post: operations["firmStartWork"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/jobs/{id}/document-request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sends the document list of a job's template to the client, once per job (TX16)
         * @description work-service's `POST /v1/jobs/{id}/document-request`. 409 `already_requested` while a request of the template is not cancelled, `no_request_list` for a job without such a template.
         */
        post: operations["firmSendJobDocumentList"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/deadlines/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Makes the deadlines of a year that surely apply and lists those a person decides on (TX15)
         * @description work-service's `POST /v1/deadlines/generate` (flag `firm.deadline_generation`, 404 while off). Running it again makes nothing twice. Each entry of `conditional` gets the title of its rule and of the facts its conditions ask, from the year's rule pack in tax-engine; a title is null when the pack does not name it, and every one is null with `partial: [titles]` when tax-engine did not answer. A person adds one with `POST /api/firm/v1/deadlines`.
         */
        post: operations["firmGenerateDeadlines"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/deadlines/decisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Keeps or takes back that an open deadline does not apply (TX31)
         * @description work-service's `PUT /v1/deadlines/decisions` for an entry of `conditional`: kept for the year, so the next generation marks the entry `notApplicable`. It makes and deletes no deadline.
         */
        put: operations["firmDecideDeadline"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/registration-types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The kinds of registrations and certificates (TX19)
         * @description work-service's `GET /v1/registration-types` (flag `firm.registrations`, 404 while off): form, authority, documents, term, state fee and the work after the entry. What no source gave is left out; `verify` marks what must still be checked. The registrations themselves are the record type `registrations` (list filters `status`, `assignee`, `client`, `entity`, `kind`).
         */
        get: operations["firmRegistrationTypes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/registrations/{id}/follow-ups": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Makes the jobs of the work after an entry (TX19)
         * @description work-service's `POST /v1/registrations/{id}/follow-ups`: one job per chosen follow-up (all when `keys` is left out), once. 409 `not_entered` before the entry.
         */
        post: operations["firmRegistrationFollowUps"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/booking/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The booking rules and every member's weekly hours (AF17, flags firm.booking and firm.calendar; 404 while off) */
        get: operations["firmGetBooking"];
        /** Sets slot length, buffer, horizon, notice and the cancel window; a partner (AF17) */
        put: operations["firmSetBooking"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/booking/hours/{memberId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Replaces one member's weekly working hours in Europe/Sofia; their own, or anyone's for a partner (AF17) */
        put: operations["firmSetBookingHours"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/timer": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The member's own timer (AF24, flag firm.time_tracking; 404 while off) */
        get: operations["firmTimer"];
        put?: never;
        post?: never;
        /** Discards the timer without logging time (AF24) */
        delete: operations["firmDiscardTimer"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/timer/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Starts the timer on a job or task; another running timer is stopped into an entry (AF24) */
        post: operations["firmStartTimer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/timer/pause": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Pauses the timer (AF24) */
        post: operations["firmPauseTimer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/timer/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resumes the timer (AF24) */
        post: operations["firmResumeTimer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/timer/stop": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Stops the timer into a time entry, minutes rounded by the firm's rule (AF24) */
        post: operations["firmStopTimer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/time-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Rounding and rates; cost rates only for firm.manage (AF24) */
        get: operations["firmTimeSettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/time-settings/rounding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Sets the rounding of a timer's time (AF24) */
        put: operations["firmSetTimeRounding"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/time-settings/members/{memberId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Sets a member's billable and cost rate (AF24) */
        put: operations["firmSetMemberRates"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/time-settings/services/{serviceKey}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Sets a service's billable rate and billable default (AF24) */
        put: operations["firmSetServiceRates"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/calendar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The calendar of a range of days, layers merged (AF16, flag firm.calendar; 404 while off) */
        get: operations["firmCalendar"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/calendar/meetings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Books a meeting and mails the invitations (AF16) */
        post: operations["firmCreateMeeting"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/calendar/meetings/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One meeting (AF16) */
        get: operations["firmGetMeeting"];
        /** Changes a meeting; its organiser or a partner (AF16) */
        put: operations["firmChangeMeeting"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/calendar/meetings/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancels a meeting; its organiser or a partner (AF16) */
        post: operations["firmCancelMeeting"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/calendar/meetings/{id}/response": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** The caller's own answer to an invitation (AF16) */
        post: operations["firmAnswerMeeting"];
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
    "/api/firm/v1/onboarding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The onboarding board: enquiries with their meetings, AML files, proposals and intake forms
         * @description One page (at most 100) of each list the board joins by client id in the app: `leads` (practice-service, flag
         *     `firm.crm`; this read decides, so its 404 while the flag is off and its 403 are the answer, unchanged),
         *     `prospects` (client groups in status `prospect`), `meetings` (work-service), `aml-files` (compliance-service),
         *     `proposals` and `intake-forms` (practice-service). Items are labelled record envelopes, as in the record lists.
         *     A list the member may not read is left out; one whose service does not answer is named in `partial`.
         */
        get: operations["firmOnboarding"];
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
    "/api/firm/v1/clients/{id}/chat": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The member's unread count in a client's chat and when the client last read it (AF15)
         * @description conversation-service `GET /v1/chat/state?client=` with the member's own token (flag `firm.live_chat`: off, 404).
         *     `unread` counts the client's messages after the member's own read marker; `readByOtherAt` is when any portal
         *     contact of the client last read the chat ("seen"). The messages are the `messages` records (`?client=`), sent with
         *     `POST /api/firm/v1/messages`; the event stream sends `chat.changed` with the thread id when the chat changes.
         */
        get: operations["firmChatState"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/chat/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a client's chat read for the member (AF15)
         * @description conversation-service `POST /v1/chat/read?client=` with the member's own token (flag `firm.live_chat`: off, 404): the
         *     member's read marker moves to now and the client's portal sees "seen". Safe to repeat.
         */
        post: operations["firmMarkChatRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/entities/{id}/filing-authority": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who may file for an entity at an authority (AF33, flag `firm.authorities`)
         * @description Passed on from practice-service (contracts/openapi/practice.yaml `getFilingAuthority`) with the member's own token.
         */
        get: operations["firmFilingAuthority"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/rail": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The at-a-glance rail of a client page: lead, backup, AML, risk, fee, money owed, next four pieces of work
         * @description One call for the rail beside every tab of the client page (AF50). Fans out like the other screens (2 s per call):
         *     the client read decides (404 and 403 unchanged), every other part that fails is named in `partial`
         *     (`assignment`, `aml`, `fee`, `owed`, `companies`, `next`) and its fields are absent. `companies` (the group's
         *     companies and people, for the switcher) is present only when the group has more than one. Amounts are decimal strings added in whole
         *     cents; one currency only (the first one met), another currency's amounts are left out of the sum.
         */
        get: operations["firmClientRail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/questionnaire": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The client's questionnaire for the firm: progress by section and her answers, read only (AF57)
         * @description Flag `portal.questionnaire` (off: 404 `not_found`). The member's own token reads the client (practice
         *     `GET /v1/clients/{id}`; a refusal is the answer) and the client's portal accesses (`GET /v1/portal-access?client=`,
         *     the contacts' accounts), then identity `GET /v1/delegations` (`held`): a live firm grant (`granteeKind firm`,
         *     this firm, `active`, not ended) one of those accounts gave. The member's token is exchanged under that grant
         *     (RFC 8693, `act.sub` = the member) and only that token reads filing-service: her case of this client
         *     (`firmClientId`), its progress and answers; texts from the year's rule pack (tax-engine). No grant, or no
         *     case: 404 `questionnaire_not_found`. Never read with the member's own token; filing-service records the
         *     delegate's read on `act`. `no-store`; nothing of the answers is logged.
         */
        get: operations["firmClientQuestionnaire"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/settings/public-page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's public page settings (AF56, AF62)
         * @description practice-service `GET /v1/public-page` with the member's token (`firm.read`; flag `portal.public_page` for the
         *     firm, off: 404). `version` 0 and the page closed while nothing is set; the `ETag` once it exists.
         */
        get: operations["firmPublicPageSettings"];
        /**
         * Set the firm's public page (AF56, AF62)
         * @description practice-service `PUT /v1/public-page` (`firm.manage`), the whole page; `If-Match` with the version read once the
         *     page exists (428 without it, 409 `record_changed` for another). An open page needs a `slug`; another firm's slug is
         *     409 `slug_taken`; services must be live (400 `validation_failed`, `service_not_live`) and members active.
         */
        put: operations["firmUpdatePublicPageSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/individual-proposal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Draft the fee proposal from the public page's services for a person who came through it (AF62)
         * @description practice-service `POST /v1/clients/{id}/individual-proposal` (`proposal.write`; flag `portal.public_page`): a draft
         *     proposal with one line per live page service at its default fee and, with the page's `poaWithProposal`, a draft
         *     power of attorney. No such service or no person entity: 400 `validation_failed`.
         */
        post: operations["firmIndividualProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/requests/{id}/items/{itemId}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept a sent file of a return's document line (AF58)
         * @description Flag `portal.return_documents` in work-service (off: 404). work-service `POST /v1/requests/{id}/items/{itemId}/accept`
         *     with the member's token (`job.write`) and `If-Match` on the request. A `sent` line becomes `accepted` (else 409 `transition_not_allowed`).
         */
        post: operations["firmRequestItemAccept"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/requests/{id}/items/{itemId}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a file back with a reason the client sees (AF58)
         * @description Flag `portal.return_documents` in work-service (off: 404). work-service `POST /v1/requests/{id}/items/{itemId}/reject`
         *     with the member's token (`job.write`) and `If-Match` on the request. A `sent` or `accepted` line becomes `rejected` with `code` and an optional `note`, shown to the client and never in a notice or an event; the line is open again for a new upload.
         */
        post: operations["firmRequestItemReject"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/requests/{id}/items/{itemId}/reopen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Open a line again that the client answered (AF58)
         * @description Flag `portal.return_documents` in work-service (off: 404). work-service `POST /v1/requests/{id}/items/{itemId}/reopen`
         *     with the member's token (`job.write`) and `If-Match` on the request. A `dont_have` or `not_available_yet` line is `needed` again (else 409 `transition_not_allowed`).
         */
        post: operations["firmRequestItemReopen"];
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
    "/api/firm/v1/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm roles and what each allows, grouped (the roles screen)
         * @description Built by the BFF from the permission catalogue (`firmRoles` of contracts/permissions/catalogue.yaml); no
         *     service is called and nothing of the firm is read, so every member may see it. Labels follow
         *     `Accept-Language`. A member's roles are changed with `PATCH /api/firm/v1/members/{id}` and `{"roles": [...]}`
         *     (identity-service: `firm.members.manage`, at least one known role, 409 `last_partner` when the firm would be
         *     left without an active partner).
         */
        get: operations["getFirmRoles"];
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
    "/api/firm/v1/template-library": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The firm's templates */
        get: operations["listFirmTemplates"];
        put?: never;
        /** Create a template */
        post: operations["createFirmTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/fields": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The fields a template may use */
        get: operations["listFirmTemplateFields"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/uses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The template versions a job or request was made from */
        get: operations["listFirmTemplateUses"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/seed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add the standard Bulgarian practice templates */
        post: operations["seedFirmTemplates"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Fill a draft that is not saved */
        post: operations["previewFirmTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A template with its versions */
        get: operations["getFirmTemplate"];
        /** Edit a template: the edit is a new version */
        put: operations["editFirmTemplate"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/{id}/versions/{version}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One version of a template */
        get: operations["getFirmTemplateVersion"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/{id}/archive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Archive a template */
        post: operations["archiveFirmTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Restore an archived template */
        post: operations["restoreFirmTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/template-library/{id}/render": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Fill a saved template without a job */
        post: operations["renderFirmTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/jobs/{jobId}/templates/{templateId}/render": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Fill a template with a job's fields */
        post: operations["renderFirmTemplateForJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/jobs/{jobId}/templates/{templateId}/draft-mail": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Make a draft e-mail of the job's client from a message template */
        post: operations["draftFirmTemplateMail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/jobs/{jobId}/templates/{templateId}/apply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Use a template on a job */
        post: operations["applyFirmTemplateToJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/triage-items/{id}/{command}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Run a command on a triage item (assign, wait, snooze, done, file, priority, to-task)
         * @description conversation-service `POST /v1/triage-items/{id}/{command}` with the caller's token and `If-Match`; the body is the command's input (`assigneeId`, `until`, `resolution`, `clientId`, ...) and is passed on as sent. Assignment to someone who is not an active member is 400 `not_a_member` and `wait` is 404 while `firm.inbox_tools` is off (AF37). The answer is the item, labelled.
         */
        post: operations["runTriageCommand"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/threads/{id}/{command}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a conversation thread read or unread for the caller (AF13)
         * @description conversation-service `POST /v1/threads/{id}/read` or `/unread` with the caller's token: sets or removes the caller's own read marker, so `unreadForMe` of the thread changes for them and for nobody else. 404 while `firm.thread_states` is off. The thread list (`GET /api/firm/v1/threads`) takes `waiting=us|client`, `unread=true` and `overdue=true` with the flag on. The answer is the thread, labelled.
         */
        post: operations["runThreadCommand"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/inbox/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's inbox settings (first-reply time)
         * @description conversation-service `GET /v1/inbox/settings`. 404 while `firm.inbox_tools` is off: the app then shows the plain inbox.
         */
        get: operations["getInboxSettings"];
        /** Set the first-reply time of the inbox */
        put: operations["putInboxSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/mail-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's e-mail address and custom domain (AF14)
         * @description conversation-service `GET /v1/mail-settings`. 404 while `firm.mail` is off: the app then hides the card.
         */
        get: operations["getFirmMailSettings"];
        /** Set the firm's e-mail address and custom domain */
        put: operations["putFirmMailSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/mail-settings/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Check the custom domain's SPF, DKIM and DMARC records */
        post: operations["verifyFirmMailDomain"];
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
    "/api/firm/v1/document-types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The registry of document types (TX21)
         * @description document-service `GET /v1/document-types`, whole and unchanged: what every document type is, its group, how
         *     sensitive it is, how long it is kept, the folders it lands in, what it feeds and what the product does with it.
         *     Reference data, the same for every caller; the client searches and filters it. Read for the active firm.
         *
         *     The BFF keeps one copy per version and asks document-service again after a short time whether the caller may see
         *     it (`JURISDICTIONS_TTL_SECONDS`). `ETag` is the country and version (`"BG-1"`); a matching `If-None-Match` is 304.
         *     404 `not_found` while the flag `documents.type_registry` is off for the caller.
         */
        get: operations["listFirmDocumentTypes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/sort-queue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The files the template rules could not place, for a person to sort (AF12) */
        get: operations["listFirmSortQueue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/sort": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** A person gives a kind to a file in the sort queue, or corrects the rules (AF12) */
        post: operations["sortFirmFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/visits": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mark a client's (or an entity's) documents as seen (AF11) */
        post: operations["markFirmFilesVisited"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Take a firm file out of the bin (AF11) */
        post: operations["restoreFirmFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/confidential": {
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
         * @description A confidential file never reaches a portal contact and is left out of the client export; marking also unshares it,
         *     and sharing it is 409 `file_confidential`. `reason` `firm` (default) or `aml_evidence` (set when the file is
         *     attached to an AML file). The firm's UI control is a follow-up.
         */
        post: operations["markFirmFileConfidential"];
        /** Take the firm's confidential mark away (V23); the file stays unshared */
        delete: operations["unmarkFirmFileConfidential"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The versions of a firm file, the current one first (AF11) */
        get: operations["listFirmFileVersions"];
        put?: never;
        /** Register the next version of a firm file (AF11) */
        post: operations["createFirmFileVersion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/versions/{number}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Check the uploaded bytes of a new version; the file then holds them (AF11) */
        post: operations["completeFirmFileVersion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/content": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The stored bytes of a firm file, as an attachment (AF11) */
        get: operations["downloadFirmFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/versions/{number}/content": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The stored bytes of one version of a firm file, as an attachment (AF11) */
        get: operations["downloadFirmFileVersion"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/statement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The normalised bank statement of a firm file (AF41, flag `firm.bank_import`) */
        get: operations["getFirmFileStatement"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/files/{id}/statement/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The bank statement of a firm file as CSV for a bookkeeping program (AF41, flag `firm.bookkeeping_bridges`) */
        get: operations["exportFirmFileStatement"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/bookkeeping/files-index": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A client's firm documents index as CSV for a bookkeeping program (AF41, flag `firm.bookkeeping_bridges`) */
        get: operations["exportFirmFilesIndex"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/bookkeeping/saft-readiness": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Which NRA SAF-T phase applies to an entity and its first monthly period (AF41, flag `firm.bookkeeping_bridges`) */
        post: operations["checkFirmSaftReadiness"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/bookkeeping/account-mapping": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The account mapping of a client group or one of its entities (AF41, flag `firm.journal_import`) */
        get: operations["getFirmAccountMapping"];
        /**
         * Replace the account mapping of a client group or one of its entities (AF41, flag `firm.journal_import`)
         * @description Passed to document-service as it is. Rows are replaced as a whole. A first mapping needs no `If-Match` (or `"0"`);
         *     changing one does (428 `if_match_required`), a stale version is 409 `record_changed` with `currentVersion`. Account
         *     codes are opaque (400 `invalid_account`, `duplicate_source_account`, `invalid_label`); at most 2000 rows.
         */
        put: operations["putFirmAccountMapping"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/bookkeeping/journal-imports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The journal imports of a client group or one of its entities, newest first (AF41, flag `firm.journal_import`) */
        get: operations["listFirmJournalImports"];
        put?: never;
        /**
         * Read a journal CSV and store it as a preview (AF41, flag `firm.journal_import`)
         * @description The body is the file, `text/csv`, layout `taxfiller.journal.v1` (the columns are in document-service's contract,
         *     `previewJournalImport`). The BFF passes the bytes through without reading them (at most 5 MiB: 413
         *     `file_too_large`; another content type is 415 `unsupported_content_type`) and logs nothing of them. A refused file is
         *     422 `journal_invalid` with `issues` (row, column, code; never the cell's text); a file already confirmed for the
         *     client and entity is 409 `already_imported`. Nothing is booked until `confirm`.
         */
        post: operations["previewFirmJournalImport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/bookkeeping/journal-imports/{importId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One journal import (AF41, flag `firm.journal_import`) */
        get: operations["getFirmJournalImport"];
        put?: never;
        post?: never;
        /** Delete a journal import preview (AF41, flag `firm.journal_import`) */
        delete: operations["deleteFirmJournalImport"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/bookkeeping/journal-imports/{importId}/lines": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The lines of a journal import in file order (AF41, flag `firm.journal_import`)
         * @description Amounts are decimal strings. Once confirmed the lines carry the mapped accounts (`debitTarget`, `creditTarget`); in a preview they are null.
         */
        get: operations["listFirmJournalImportLines"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/bookkeeping/journal-imports/{importId}/confirm": {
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
         * @description Irreversible: a confirmed import never changes. 409 `mapping_changed` (with `mappingVersion`), `mapping_incomplete`
         *     (with `unmappedAccounts`), `already_confirmed` or `already_imported`.
         */
        post: operations["confirmFirmJournalImport"];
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
    "/api/firm/v1/aml-files/{id}/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Attach a firm file to an AML file as evidence (V23)
         * @description No tipping-off (ЗМИП чл. 80 [verify]): the BFF first marks the firm file confidential in document-service
         *     (`reason: aml_evidence`: unshared, never to a portal contact, never in the client export, the mark cannot be taken
         *     away), then adds the reference in compliance-service. A refused mark (an unknown file, another firm's, a
         *     restricted client's) comes back unchanged and no reference is added. 409 `duplicate` for a file already attached.
         */
        post: operations["addAmlDocument"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/aml-files/{id}/documents/{documentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove a firm file from an AML file (V23: the file stays confidential) */
        delete: operations["removeAmlDocument"];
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
    "/api/firm/v1/requests/{id}/remind": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Remind the client of a document request now (AF09)
         * @description The nudge: work-service counts it in `data.reminders`, notes the day (`lastReminderOn`, so the scheduled
         *     reminders skip the client today) and asks notification-service to tell the client group's portal contacts who
         *     may upload. The scheduled reminders (flag `firm.document_requests`) need no call.
         */
        post: operations["remindRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/billing-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The firm's billing settings (payment term, overdue days, pause work on overdue clients, direct-debit notice) */
        get: operations["getFirmBillingSettings"];
        /** Change the firm's billing settings (AF40: the pause on overdue clients and the direct-debit notice among them) */
        put: operations["setFirmBillingSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/statement-matching/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Which client group holds the firm's own bank statements (AF41d) */
        get: operations["getFirmStatementMatchingSettings"];
        /** Name the client group that holds the firm's own bank statements (AF41d) */
        put: operations["setFirmStatementMatchingSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/statement-imports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The firm's own bank statements imported in document-service (AF41d) */
        get: operations["listFirmStatementImports"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/statement-imports/{id}/proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Propose matches between a statement's credit lines and the firm's open invoices (AF41d)
         * @description The id is the statement file in document-service. billing-service reads the statement with the member's token
         *     (document-service decides: 404 when it cannot be read; 503 `document_unavailable` when it cannot be reached) and
         *     stores the proposals; later calls answer the stored ones. No reference, name or account is kept or returned.
         */
        post: operations["proposeFirmStatementMatches"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/statement-matches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The proposed, confirmed and rejected matches of one statement (AF41d) */
        get: operations["listFirmStatementMatches"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/statement-matches/{id}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm a match, which records the payment (AF41d) */
        post: operations["confirmFirmStatementMatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/statement-matches/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reject a proposed match; nothing is recorded (AF41d) */
        post: operations["rejectFirmStatementMatch"];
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
    "/api/firm/v1/notifications/controls": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My "urgent only" switch and mutes in my active firm (AF20)
         * @description notification-service `GET /v1/notifications/controls` with the caller's own token. 404 without an active firm.
         */
        get: operations["getNotificationControls"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/controls/urgent-only": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Switch "urgent only" on or off for my active firm (AF20)
         * @description Non-urgent push, SMS, Viber and e-mail stay off while it is on; the in-app list is unchanged.
         */
        put: operations["setNotificationUrgentOnly"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/controls/mutes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Mute a client group or a conversation in my active firm (AF20)
         * @description Ids only (client group id or conversation id), never a name or text. `until` is optional, in the future and less than a year ahead.
         */
        put: operations["muteNotificationSource"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/controls/mutes/{kind}/{sourceId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** End a mute (AF20) */
        delete: operations["unmuteNotificationSource"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/notifications/firm-defaults": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The firm's defaults for the notification grid (AF20) */
        get: operations["getNotificationFirmDefaults"];
        /** Change the firm's defaults (AF20) */
        put: operations["updateNotificationFirmDefaults"];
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
    "/api/firm/v1/clients/{id}/exports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The exports of a client group, newest first (AF28) */
        get: operations["firmClientExports"];
        put?: never;
        /**
         * Export a client group's data, or make its hand-over package (AF28, partners)
         * @description Flag `firm.data_protection` (decided by document-service: off, 404). document-service opens the export
         *     (`client.offboard`, partners only: another role 403 `partner_only`); the BFF then reads the client group's
         *     records from practice, work, billing, conversation and accounting with the caller's own token, every list filtered by
         *     `client` (each read is that service's decision and is in the access log of the client), and sends them as one
         *     part per service; document-service's worker zips them with the client's current files (`README.txt`,
         *     `records/<part>.json`, CSV per record type, `files/`). A list whose module is off is named in the part's
         *     `unavailable`. All or nothing: a service that does not answer cancels the export (502 `export_incomplete` with
         *     `parts`); more than 10 000 records in one list is 422 `export_too_large`. The file is kept 7 days.
         */
        post: operations["firmClientExportStart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/client-exports/{id}/link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A 15-minute download link for a ready export (AF28)
         * @description Each link is a decision record (`client.offboard`) in the client's access log. 409 `export_<status>` when not ready.
         */
        post: operations["firmClientExportLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/firm-exports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The firm's last 20 exports of every client's files, newest first (AF27) */
        get: operations["firmExports"];
        put?: never;
        /**
         * Start an export of every client's firm files (AF27, partners)
         * @description Flags `firm.files` and `firm.firm_export` (decided by document-service: either off, 404). document-service
         *     decides `client.offboard` (partners only: another role 403 `partner_only`) and builds the archive in the
         *     background, one client at a time; the BFF forwards the member's token and relays the answer unchanged. A client
         *     the partner may not see is left out and only counted (`clientsLeftOut`). The archive is kept 7 days. One export
         *     per firm at a time: 409 `export_running` with the running one's `exportId`.
         */
        post: operations["firmExportStart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/firm-exports/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One firm export and its progress (AF27) */
        get: operations["firmExport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/firm-exports/{id}/link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A 15-minute download link for a ready firm export (AF27)
         * @description Each link is a recorded decision (`client.offboard`). 409 `export_<status>` when not ready.
         */
        post: operations["firmExportLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/offboarding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The offboarding checklist of a client group (AF28)
         * @description Joined with the caller's token: the client (practice), its exports (document-service, which decides the flag
         *     and the permission: 404 off, 403 not a partner), its open jobs and tasks (work, first 100) and its portal
         *     accesses not removed (practice). Steps: `export` (a ready or expired hand-over package, else any export),
         *     `work` (nothing open), `portal` (no access left; with the flag on, the handover removes them) and `former`. A
         *     service that does not answer is named in `partial` and its step is not done.
         */
        get: operations["firmClientOffboarding"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/retention": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The entities of a client group with their retention settings (AF28)
         * @description document-service's settings (it decides the flag `firm.data_protection` and `client.offboard`: 404 off, 403 not
         *     a partner) joined with the client's entities from practice (first 100, the caller's token). An entity without a
         *     setting has `setting: null` (its files follow the per-kind rules); a setting of an entity practice no longer
         *     lists is kept with `name: null`. Practice not answering is `partial: [practice]`.
         */
        get: operations["firmClientRetention"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/entities/{entityId}/retention": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the firm's own retention period and legal hold of one entity (AF28)
         * @description Passed to document-service (`PUT /v1/entity-retention/{entityId}` with the client id), which decides and keeps
         *     it: `keepYears` replaces the per-kind rules for the entity's files, counted from the end of the later of the
         *     file's year and the year of `closedOn`; `legalHold` keeps every file. `If-Match` is passed on (stale: 409
         *     `record_changed`).
         */
        put: operations["firmPutEntityRetention"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/clients/{id}/entities/{entityId}/erasures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The deletion runs of one entity, newest first (AF28) */
        get: operations["firmEntityErasures"];
        put?: never;
        /**
         * Dry run or delete the files of one entity whose retention has ended (AF28)
         * @description Always asks document-service for the dry run first (it decides: 404 off, 403 not a partner), then reads the
         *     entity's jobs and tasks from work (first 100 each, the caller's token). `dryRun` (default true): the plan with
         *     `openWork` and `open_work` added to `blockers`; work not answering is `partial: [work]`. `dryRun: false`: 409
         *     `open_work` (with `openWork`) while anything is open, 503 `work_unavailable` when work does not answer,
         *     otherwise document-service's run (201, or its 409 `legal_hold`, `open_files`, `nothing_due`).
         */
        post: operations["firmEntityErasure"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/hand-back": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the cover took of my tasks and inbox while I was away
         * @description AF05, flag `firm.absence_cover` (off for the firm: `summary` is null). work-service's and conversation-service's
         *     `GET /v1/hand-back` with the caller's token, joined: for the caller's latest absence that ended within 14 days,
         *     the ids and counts of what the cover took. A service that does not answer is named in `partial` and counted as
         *     nothing. Shown on the Today screen until the member dismisses it.
         */
        get: operations["firmHandBack"];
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
    "/api/firm/v1/workflows": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Every record kind with its statuses in lifecycle order, and the firm's automation rules (AF52) */
        get: operations["firmWorkflows"];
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
    "/api/firm/v1/proposals/{id}/fee-letter": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The newest fee-change letter of a proposal, draft or sent (flag firm.proposals)
         * @description practice-service `GET /v1/proposals/{id}/fee-letter` with the caller's token: per changed line the service,
         *     entity, period, old fee, new fee and the day the new fee applies from, each in the currency of the line's year.
         *     A draft until the proposal is sent, read-only after. No letter (no line changed), the flag off or a client the
         *     caller may not see: 404.
         */
        get: operations["firmGetProposalFeeLetter"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/proposals/{id}/fee-change": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Apply a percent fee change to a draft proposal and draft the client's letter (flag firm.proposals)
         * @description practice-service `POST /v1/proposals/{id}/fee-change` with the caller's token and `If-Match`. Every line with a
         *     previous fee gets it plus the percent (decimal, two places, half up). Refusals come back unchanged: 400
         *     `out_of_range` (percent outside -50 to 100), 400 `notice_period` with `errors[].field` `lines[i].from` (the
         *     line starts before today plus the notice days; nothing changed), 409 `transition_not_allowed` (not a draft) or
         *     `version_conflict`, 428 without `If-Match`. The answer is the proposal with its new fees; read the letter with
         *     `GET .../fee-letter`.
         */
        post: operations["firmChangeProposalFees"];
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
        /**
         * To-dos in rank order (first task, the rest), the latest message from the firm, what the firm files this month
         * @description AF27: `client` and `entity` narrow the to-dos to the entity chosen in the portal header.
         */
        get: operations["portalHome"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start the questionnaire for the firm (AF57)
         * @description Flag `portal.questionnaire` (off: 404 `not_found`). She starts it on the screen that says what the firm will see.
         *     First the firm's grant for the year: identity-service `POST /v1/delegations/firm` with her own token (`firmId`
         *     from the token, the year, the country, scopes `case:read`, `documents:read`, `filing:prepare`; a live grant that
         *     already covers it is kept). identity's 403 `not_a_contact` is 404 `not_found`; any other refusal is the answer
         *     and no case is opened. Then filing-service `POST /v1/cases/firm-client` with her own token (`clientId` her client
         *     group): 201 with the new case. Idempotent: filing's 409 `case_exists` reads that case and answers 200 with it;
         *     filing's 409 `grant_required` is still passed on should the grant not be found. She withdraws the grant with
         *     identity's `DELETE /v1/delegations/{id}` (no portal route for it). `country` absent: the default country of
         *     tax-engine's pack registry (`GET /v1/jurisdictions`, her token); the registry not answering is 503
         *     `engine_unavailable`. The BFF never assumes a country.
         */
        post: operations["portalQuestionnaireStart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/progress": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Her questionnaire's progress by section (AF57)
         * @description Flag `portal.questionnaire` (off: 404 `not_found`). Her firm case of the year (`year` absent: the newest one)
         *     from filing-service `GET /v1/cases`, then `GET /v1/cases/{id}/progress`. No case yet: 404
         *     `questionnaire_not_started`. No answer value is in it.
         */
        get: operations["portalQuestionnaireProgress"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/interview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The current question of her questionnaire (AF57)
         * @description Flag `portal.questionnaire`. filing-service `GET /v1/cases/{id}/interview` of her firm case, with her token; the
         *     answer is the self-filing interview's (`InterviewResponse` of bff.yaml, contracts/questions/README.md), so
         *     Back is `at` = `step.previous`. No case yet: 404 `questionnaire_not_started`.
         */
        get: operations["portalQuestionnaireInterview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/answers/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Save one answer of her questionnaire (AF57)
         * @description Flag `portal.questionnaire`. filing-service `PUT /v1/cases/{id}/answers/{key}` with her token and `If-Match`. Once
         *     the return went to her for approval the answer is 409 `answers_locked` with `reason` (`sent_for_approval`,
         *     `approved`, `filed`); a stale version is 409 `case_changed`; the engine's checks are 400 with their code. The
         *     value is never logged.
         */
        put: operations["portalQuestionnaireAnswer"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Her answers by section, for the review page (AF57)
         * @description Flag `portal.questionnaire`. Her firm case's progress and stored answers (filing `GET /v1/cases/{id}/progress`
         *     and `GET /v1/cases/{id}/answers`, a pure read), with the question texts and option labels of the year's rule pack
         *     (tax-engine `GET /v1/{country}/{year}/questions`). When the pack cannot be read the answers come without texts.
         *     `no-store`. No case yet: 404 `questionnaire_not_started`.
         */
        get: operations["portalQuestionnaireReview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/submit": {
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
         * @description Flag `portal.questionnaire`. filing-service `POST /v1/cases/{id}/submit` with her token: 204. 409
         *     `case_not_complete` while a required question is open, 409 `answers_locked` (with `reason`) once locked.
         */
        post: operations["portalQuestionnaireSubmit"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/journey": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Her return with the firm as a stepper, the one thing to do first and what the firm is doing (AF59)
         * @description Flag `portal.journey` (off: 404 `not_found`). Composed with her own token: her questionnaire's progress (filing,
         *     only while `portal.questionnaire` is on for her), the proposals and powers of attorney sent to her (practice).
         *     Steps in order: `questionnaire`, `documents`, `signatures` (fee proposal and power of attorney), `return`,
         *     `payment`. A step whose service is not built for this journey yet (documents, return, payment) or whose flag is off
         *     is `unavailable`, never guessed. `first` and `waiting` are ranked with the home's rules (portalHomeRank).
         *     `firmDoing` is read from her case (sent to the firm, awaiting her approval, filing, filed); null when nothing says.
         *     A part that did not answer is named in `partial` and the rest still answers. `no-store`.
         */
        get: operations["portalJourney"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/poas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The powers of attorney sent to her client group (AF59)
         * @description Flag `portal.journey` (off: 404). practice-service `GET /v1/portal/poas?client=` with her own token: status
         *     `signing` and later, newest first, each with the `contentHash` of the text she signs.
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
    "/api/portal/v1/news-consent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Her last decision on the firm's news (AF56)
         * @description practice-service `GET /v1/portal/news-consent?client=` with her own token (its flag `portal.self_signup`, off:
         *     404). All null when she never decided.
         */
        get: operations["portalNewsConsent"];
        /**
         * Withdraw her consent to the firm's news, or give it again (AF56)
         * @description practice-service `PUT /v1/portal/news-consent?client=`; the same decision twice records nothing new.
         */
        put: operations["portalDecideNewsConsent"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What was sent to her, with each channel, its time, read state and the catalogue text (AF61)
         * @description Flag `portal.notices_page` (off: 404). notification-service `GET /v1/notifications/sent` and the catalogue of the
         *     `contact` audience in her language, with her own token; newest first. Paging: the `at` of the last item as
         *     `before`. Without the catalogue the items come with null texts and `partial: [catalogue]`. `no-store`.
         */
        get: operations["portalSentNotifications"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/notifications/{id}/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark the in-app copy of a sent notice read (AF61)
         * @description Flag `portal.notices_page` (off: 404). `id` is the notice's `inboxItemId`. notification-service
         *     `POST /v1/notifications/inbox/{id}/read` with her own token: 204, idempotent (the first read time is kept); 404 when
         *     the id is not one of her in-app notices.
         */
        post: operations["portalMarkNoticeRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/notifications/catalogue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The notice keys a portal contact may get, with their texts and channel defaults (AF61)
         * @description Flag `portal.notices_page` (off: 404). notification-service `GET /v1/notifications/catalogue` for both audiences she gets
         *     notices as (`contact` of a firm and her own `account`), one list, in her language (`Accept-Language`, `bg` or `en`).
         *     Fixed texts: no names, no amounts.
         */
        get: operations["portalNoticeCatalogue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The document list of her return: each line's why, where, from when, its state and the firm's reason (AF58)
         * @description Flag `portal.return_documents` (off: 404). work-service's `GET /v1/portal/requests` with her own token, narrowed to
         *     the return's requests (`kind: return`) of the client group, newest first. A line's `state` is `needed`,
         *     `not_available_yet` (until `availableFrom`), `dont_have` (with her `stateNote`), `sent`, `accepted`, `rejected`
         *     (with the firm's `rejectReason`) or `withdrawn`; `why` and `where` are the rule pack's texts. The request's
         *     `version` is the `If-Match` of her moves on a line. `no-store`.
         */
        get: operations["portalReturnDocuments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/requests/{id}/items/{itemId}/dont-have": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * "I don't have this", with an optional note for the firm (AF58)
         * @description Flag `portal.return_documents` (off: 404). work-service `POST /v1/portal/requests/{id}/items/{itemId}/dont-have`
         *     with her own token and `If-Match` (the request's `version`; 428 without it, 409 `record_changed` when stale): a
         *     `needed` line becomes `dont_have`. Her note is never in an event or a notice.
         */
        post: operations["portalRequestItemDontHave"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/requests/{id}/items/{itemId}/later": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * "Not available yet": the document comes on a later day (AF58)
         * @description Flag `portal.return_documents` (off: 404). work-service `POST /v1/portal/requests/{id}/items/{itemId}/later` with
         *     `If-Match`: a `needed` line becomes `not_available_yet` until `until` (after today, at most 12 months ahead, else
         *     400 `until_too_far`); no reminder before that day. The home shows it as a `document_later` to-do.
         */
        post: operations["portalRequestItemLater"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/requests/{id}/items/{itemId}/reopen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * She takes back her answer on a line (AF58)
         * @description Flag `portal.return_documents` (off: 404). work-service `POST /v1/portal/requests/{id}/items/{itemId}/reopen`
         *     with `If-Match`: a `dont_have` or `not_available_yet` line is `needed` again (else 409 `transition_not_allowed`).
         */
        post: operations["portalRequestItemReopen"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/requests/{id}/items/{itemId}/ask": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * "Ask about this": a chat message to the firm about one line (AF58)
         * @description Flag `portal.return_documents` (off: 404). The line must be one of her requests (read with her token; else 404).
         *     conversation-service `POST /v1/messages` with her own token into the chat of the request's client group, with
         *     `about: work:request_item:<itemId>` so the firm sees which line it is about. The text is never logged.
         */
        post: operations["portalRequestItemAsk"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Her return: the plain summary, the job's state and, after filing, what to pay and by when or the refund (AF60)
         * @description Flag `portal.return_summary` (off: 404). Her firm case of the year (`year` absent: the newest; none: 404
         *     `return_not_found`), with her own token: filing-service's plain summary of the latest computation (incomes by
         *     kind, tax withheld, reliefs, the result to pay or to refund; decimal strings in the year's `currency`; null
         *     before the first computation), the job from work-service (`preparing`, `awaiting_approval`, `approved`, `filed`,
         *     its due day, the NRA receipt number once filed). Once filed: `pay` (the amount and tax-engine's payment details of
         *     the year: payee, account, payment code, due day, any discount; `verify` while not checked against the primary
         *     source) or `refund` (the amount and the rule pack's words). `paidOn` is her own note. A part that did not answer is
         *     named in `partial`. `no-store`.
         */
        get: operations["portalReturn"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * She approves the return in person (AF60)
         * @description Flag `portal.return_summary` (off: 404). filing-service `POST /v1/cases/{id}/transitions` `{to: approved}` with her
         *     own token and `If-Match` (the case `version` of `GET /api/portal/v1/return`; 409 `case_changed` when stale). Only
         *     from `awaiting_client_approval` (else 409 `illegal_transition`); a delegated token gets 403
         *     `owner_in_person_required`. work-service follows by event.
         */
        post: operations["portalApproveReturn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/question": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * She asks the firm about the return (AF60)
         * @description Flag `portal.return_summary` (off: 404). While the firm's approval waits for her, work-service's
         *     `POST /v1/approvals/{id}/answer` `{answer: question, comment}` first (the job shows the query); then the text as a
         *     chat message into the chat of her client group (conversation-service, opened on first use). Her own token; the
         *     text is never logged.
         */
        post: operations["portalReturnQuestion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/return/paid": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Her own note of the day she paid the tax (AF60): not a payment, nothing checks it with the NRA
         * @description Flag `portal.return_summary` (off: 404). filing-service `POST /v1/cases/{id}/paid-note` `{paidOn}` with her own
         *     token (in person): 204. It replaces an earlier note and shows in the return as `paidOn`. 400 `paid_on_invalid` for
         *     a day after today or before the tax year.
         */
        post: operations["portalReturnPaid"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/branding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's portal branding: display name, accent colour, logo (AF27)
         * @description practice-service's tokenless `GET /v1/public/branding/{firmId}` for the firm of the contact's token. 404 while the
         *     firm has `firm.portal_branding` off or set nothing; the portal then looks as before.
         */
        get: operations["portalBranding"];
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
    "/api/portal/v1/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The checklist of each document request of the contact (AF09)
         * @description work-service's `GET /v1/portal/requests`, passed on with the contact's token: the requests that went out (not
         *     cancelled) of the client groups the contact may upload for, each with its lines (`title`, `kind`, `period`,
         *     `note`, `required`, `received`) and `progress` {received, required}. `client` narrows to one group. A line is
         *     uploaded with `.../requests/{id}/items/{itemId}/upload`; the file is stored under the line's kind and period.
         *     404 while the firm has `firm.document_requests` off.
         */
        get: operations["portalRequests"];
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
    "/api/portal/v1/proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The proposals sent to a client group (flag firm.proposals) */
        get: operations["portalListProposals"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/proposals/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a proposal; the first read marks it viewed */
        get: operations["portalGetProposal"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/proposals/{id}/fee-letter": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The sent fee-change letter of a proposal (flag firm.proposals)
         * @description Only a sent letter of a proposal the contact may see; reading it marks nothing viewed. No letter or the flag off: 404.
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
    "/api/portal/v1/fee-letters": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The sent fee-change letters of a client group (flag firm.proposals)
         * @description Newest first. `client` is needed when the contact has more than one client group (400 `client_required`); a group the contact has no access to is 404.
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
    "/api/portal/v1/proposals/{id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept a proposal online (simple e-signature)
         * @description The tick, the name typed as the signature and the content hash of the text read. The BFF adds a hash of the caller address; the address is never sent on or stored. Accepting a signed proposal again answers the same.
         */
        post: operations["portalAcceptProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/proposals/{id}/decline": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Decline a proposal with a reason */
        post: operations["portalDeclineProposal"];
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
        /**
         * Accept a power of attorney online with a simple e-signature (AF59)
         * @description Flag `portal.journey` (off: 404). practice-service `POST /v1/portal/poas/{id}/sign` with her own token
         *     (`portal.sign`): her tick, the name she typed and the `contentHash` she read (409 `content_changed` when the text
         *     changed since); the BFF adds the hash of her address (never the address). Only one out for signature (else 409
         *     `transition_not_allowed`); signing again answers the same. The legal form an NRA power of attorney needs is
         *     [verify]: the firm registers it with the NRA as before.
         */
        post: operations["portalSignPoa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/booking/slots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The free slots of the client's team (AF17, flags firm.booking and firm.calendar; 404 while off) */
        get: operations["portalBookingSlots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/booking/meetings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The contact's own bookings ahead (AF17) */
        get: operations["portalListBookings"];
        put?: never;
        /** Books a free slot as a calendar meeting; the invitation is mailed (AF17) */
        post: operations["portalBook"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/booking/meetings/{id}/reschedule": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Moves a booking to another free slot, until the firm's cancel window closes (AF17) */
        post: operations["portalRescheduleBooking"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/booking/meetings/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancels a booking, until the firm's cancel window closes (AF17) */
        post: operations["portalCancelBooking"];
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
        /**
         * Invoices addressed to the contact entities
         * @description billing-service's portal list. AF27: `client` and `entity` keep the invoices of the chosen client group and entity
         *     (an invoice without an entity is the whole group's and stays); the page keeps billing's cursor, so a page may hold
         *     fewer items than `limit`.
         */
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
    "/api/portal/v1/invoices/{id}/charges": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Pay an invoice with a saved card (AF40)
         * @description billing-service charges the card off-session through the payment provider; the answer is the attempt and the invoice turns paid when the provider's signed notice arrives. The attempt may be `requires_action` with `actionUrl`, the provider's page for the customer's step (OP14; the app opens it and the outcome still arrives by the signed notice), or `failed` at once with a `failureReason` (`authentication_failed` when that step failed). The `Idempotency-Key` makes a repeat the same payment. Flag `billing.saved_methods` off is 404.
         */
        post: operations["portalChargeInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/invoices/{id}/attempts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Payments of an invoice with saved methods and how they went (AF40) */
        get: operations["portalListPaymentAttempts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/payment-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Saved cards and direct-debit mandates of the contact's client groups (AF40)
         * @description Display hints only (brand, last four digits, expiry, mandate reference); `offered` lists the kinds the firm offers. Both flags (`billing.saved_methods`, `billing.direct_debit`) off is 404.
         */
        get: operations["portalListPaymentMethods"];
        put?: never;
        /**
         * Start saving a card or a direct-debit mandate on the payment provider's page (AF40)
         * @description The answer is the pending method and the provider's page; card numbers and IBANs are typed there, never in the app. The method turns active when the provider's signed notice arrives. A client group the contact has no access to is 404.
         */
        post: operations["portalSavePaymentMethod"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/payment-methods/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove a saved method; its scheduled collections are cancelled (AF40) */
        delete: operations["portalRemovePaymentMethod"];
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
    "/api/portal/v1/chat": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The contact's unread count in the chat and when the firm last read it (AF15)
         * @description conversation-service `GET /v1/chat/state?client=` with the contact's token (flag `firm.live_chat`: off, 404 and the
         *     app shows the chat without counts). `unread` counts the firm's messages after the contact's own read marker;
         *     `readByOtherAt` is when a member last read the chat ("seen"). Ids, a count and times only.
         */
        get: operations["portalChatState"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/chat/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark the chat read for the contact (AF15)
         * @description conversation-service `POST /v1/chat/read?client=` with the contact's token (flag `firm.live_chat`: off, 404): the
         *     contact's read marker moves to now and the firm sees "seen". Safe to repeat.
         */
        post: operations["portalMarkChatRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Server-sent chat and document request events for the portal (AF15, AF58) */
        get: operations["portalEvents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/away": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Whether the contact the client deals with is away
         * @description conversation-service's `GET /v1/away` (AF05, flag `firm.absence_cover`: off, `away` is false): `away` is true while
         *     the lead of the client group is away today; `until` is the last day away and `coverId` who replies. Ids and a date
         *     only; the portal shows "away until, a colleague replies" (a first name when it has one).
         */
        get: operations["portalAway"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/feedback/prompt": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The rating the contact is asked for now
         * @description conversation-service's prompt (AF43, flag `firm.feedback`: off, 404): `pending` is the one unanswered request
         *     shown today (a filed job, or a firm reply; at most one a day), `recent` the latest answer still open to change
         *     for 7 days. Either may be null.
         */
        get: operations["portalFeedbackPrompt"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/portal/v1/feedback/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Rate a filed job or a firm reply, or change the rating
         * @description One tap, 1 to 5, with an optional comment of at most 500 characters. Changeable for 7 days (409 `feedback_closed` after).
         */
        put: operations["portalRateFeedback"];
        post?: never;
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
         * @description The client group's files shared with the contact and their own uploads (document-service); `entity` (AF27) is passed on as document-service's filter.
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
    "/api/firm/v1/accounting-profiles": {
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
        get: operations["firmListAccountingProfiles"];
        put?: never;
        /**
         * Start the accounting profile of an entity
         * @description One profile per entity (409 `duplicate`). The client group comes from practice-service, read with the caller's own token: an
         *     entity it does not show is 400 `not_found` on `entityId`, and 503 `practice_unavailable` when it does not answer.
         */
        post: operations["firmCreateAccountingProfile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/accounting-profiles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one profile with its whole history of facts */
        get: operations["firmGetAccountingProfile"];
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
        patch: operations["firmUpdateAccountingProfile"];
        trace?: never;
    };
    "/api/firm/v1/accounting-profiles/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Archive or restore a profile */
        post: operations["firmTransitionAccountingProfile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/accounting-profiles/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one profile */
        get: operations["firmListAccountingProfileHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/accounting-profiles/{id}/on": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What the profile says on one day */
        get: operations["firmGetAccountingProfileOnDay"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/accounting-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The firm's choices for its bookkeeping */
        get: operations["firmGetAccountingSettings"];
        /**
         * Change the choices
         * @description `version` is the one read (0 before the first change); an older one is 409 `record_changed`.
         */
        put: operations["firmChangeAccountingSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List VAT months */
        get: operations["firmListVatPeriods"];
        put?: never;
        /**
         * Open a VAT month of an entity
         * @description Needs an active accounting profile (400 `no_profile` on `entityId`) and a VAT registration on at least one day of the month
         *     (422 `not_vat_registered`). One month per entity (409 `duplicate`).
         */
        post: operations["firmOpenVatPeriod"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one VAT month */
        get: operations["firmGetVatPeriod"];
        put?: never;
        post?: never;
        /**
         * Delete a month opened by mistake
         * @description Only an open month without entries that was never closed.
         */
        delete: operations["firmDeleteVatPeriod"];
        options?: never;
        head?: never;
        /**
         * Enter the cells and the credit a person gives
         * @description Only while the month is `open`.
         */
        patch: operations["firmUpdateVatPeriod"];
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/transitions": {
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
        post: operations["firmTransitionVatPeriod"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one month */
        get: operations["firmListVatPeriodHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/view": {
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
        get: operations["firmGetVatMonthView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/entries/bulk": {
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
        post: operations["firmBulkVatEntries"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/postings": {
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
        post: operations["firmPostVatDocument"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/imports": {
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
         *     At most 12 MiB as sent (413 `file_too_large`) and 30 packages per member in 10 minutes, previews included (429 `rate_limited`).
         */
        post: operations["firmImportVatFiles"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What the month was closed with, newest first */
        get: operations["firmListVatSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/snapshots/{revision}/files/{name}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One file of one close, byte for byte */
        get: operations["firmGetVatSnapshotFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/entries": {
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
        get: operations["firmListVatEntries"];
        put?: never;
        /**
         * Type an entry
         * @description Shape only is checked here; whether a type, a column or a sum is right is tax-engine's to say in the month view.
         */
        post: operations["firmCreateVatEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/entries/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one entry */
        get: operations["firmGetVatEntry"];
        put?: never;
        post?: never;
        /** Delete an entry */
        delete: operations["firmDeleteVatEntry"];
        options?: never;
        head?: never;
        /**
         * Edit an entry
         * @description Only while its month is `open` (409 `record_locked`, `lockReason` `vat_period_checked` or `vat_period_closed`).
         */
        patch: operations["firmUpdateVatEntry"];
        trace?: never;
    };
    "/api/firm/v1/vat/entries/{id}/transitions": {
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
        post: operations["firmTransitionVatEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/entries/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one entry */
        get: operations["firmListVatEntryHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/due/{period}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The last day to file the return of a month (TX17)
         * @description From the deadlines of the rule pack; `due` null when the year has none or tax-engine does not answer. It is the same
         *     for every client and holds nothing of any of them.
         */
        get: operations["firmGetVatDue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ledger columns, document types, operation kinds and return cells of a year
         * @description tax-engine's `GET /v1/BG/{year}/vat/layout`: the names and codes a screen needs, so it holds none itself. 404
         *     `tax_year_not_supported` or `vat_not_defined` for a year whose rule pack has no VAT rules.
         */
        get: operations["firmGetVatLayout"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/months": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The VAT months of one entity with due date, result and what blocks each (TX17)
         * @description Newest first, at most 12 a page: every month is computed (accounting-service's `view`). `due` is tax-engine's
         *     `vat_return_monthly` for the month (null when the rules have none). `result` is null for a month that could not be
         *     read now; its state is still right.
         */
        get: operations["firmListVatMonths"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/months/{period}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One month across the firm's clients (TX17)
         * @description The entities the caller may see that are VAT registered in the month, each with the state of its month; `periodId`
         *     null means nobody has opened it. Amounts and findings are not here: they are computed month by month
         *     (`/vat/months?entity=`). `truncated`: the firm has more months or profiles than the 1,000 of each that are read.
         */
        get: operations["firmGetVatFirmMonth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/vat/periods/{id}/imports/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * What an import of another program's files would change in the month (TX17)
         * @description Reads the package (tax-engine, stateless) and compares it with the entity's entries by the rule accounting-service
         *     uses for the same document. Nothing is stored. `refusals` are the reasons the import itself would refuse with;
         *     `comparedAll` false: the entity has more than 10,000 entries and only those were compared. The declarant's name in a
         *     package is dropped. Limits as for the import: 12 MiB as sent (413 `file_too_large`), 30 packages per member in 10
         *     minutes (429 `rate_limited`). 400 `vat_file_unknown` or `vat_file_unreadable` from tax-engine.
         */
        post: operations["firmPreviewVatImport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Kinds of insured, professions, activities, pay items, absences and declaration fields of a year (TX18)
         * @description tax-engine's `GET /v1/BG/{year}/payroll/layout`: the names, codes and limits a payroll screen needs, so it holds none
         *     itself. 404 `tax_year_not_supported` or `payroll_not_defined` for a year whose rule pack has no payroll rules.
         */
        get: operations["firmGetPayrollLayout"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/due/{period}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The last days for the declarations and payments of a payroll month (TX18)
         * @description From the deadlines of the rule pack: declarations 1 and 6, the contributions and the tax. `items` leaves out a rule the
         *     year does not have and is empty when tax-engine does not answer; a day is never guessed. The same for every client.
         */
        get: operations["firmGetPayrollDue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/months": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The payroll months of one employer with totals, last day and what blocks each (TX18)
         * @description Newest first, at most 12 a page. `totals` are those of the last computation (null: never computed). `state` is read only for
         *     a month still being worked on and is null for the others and for one that could not be read now.
         */
        get: operations["firmListPayrollMonths"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/months/{period}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One payroll month across the firm's clients (TX18)
         * @description The employers the caller may see: every opened month, and the entities whose accounting profile says they have employees in
         *     the month and whose month nobody has opened (`runId` null). State only, no amounts. `truncated`: the firm has more months or
         *     profiles than the 1,000 of each that are read.
         */
        get: operations["firmGetPayrollFirmMonth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/comparison": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The month beside the month before, person by person (TX18)
         * @description The payroll sheets of the month and of the same employer's month before, matched by contract. `before` null: that month was
         *     never opened or never computed. Which change is large says tax-engine's finding for the contract, not this answer. 409
         *     `payroll_not_computed` while the month itself has no result.
         */
        get: operations["firmComparePayrollRun"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/people": {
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
        get: operations["firmListPayrollPeople"];
        put?: never;
        /**
         * Add a person
         * @description Needs an active accounting profile of the entity (400 `no_profile` on `entityId`). The same identifier once per employer (409 `duplicate`).
         *     The identifier is stored sealed and is never answered in full again.
         */
        post: operations["firmCreatePayrollPerson"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/people/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a person */
        get: operations["firmGetPayrollPerson"];
        put?: never;
        post?: never;
        /**
         * Delete a person entered by mistake
         * @description Only without contracts and payments (409 `delete_not_allowed`, `in_use`); archive a person who left.
         */
        delete: operations["firmDeletePayrollPerson"];
        options?: never;
        head?: never;
        /**
         * Edit a person
         * @description Only an active person. Send `identifier` to replace it; left out, it stays. An open month then has to be computed again.
         */
        patch: operations["firmUpdatePayrollPerson"];
        trace?: never;
    };
    "/api/firm/v1/payroll/people/{id}/transitions": {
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
        post: operations["firmTransitionPayrollPerson"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/people/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a person */
        get: operations["firmListPayrollPersonHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/contracts": {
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
        get: operations["firmListPayrollContracts"];
        put?: never;
        /**
         * Add an employment contract
         * @description The person must be active (400 `archived` on `personId`). `terms` starts on or before `startedOn`. 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        post: operations["firmCreatePayrollContract"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/contracts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read an employment contract */
        get: operations["firmGetPayrollContract"];
        put?: never;
        post?: never;
        /**
         * Delete an employment contract entered by mistake
         * @description Only without absences (409 `delete_not_allowed`, `in_use`). 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        delete: operations["firmDeletePayrollContract"];
        options?: never;
        head?: never;
        /**
         * Edit an employment contract
         * @description The person cannot be changed (400 `fixed`). 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        patch: operations["firmUpdatePayrollContract"];
        trace?: never;
    };
    "/api/firm/v1/payroll/contracts/{id}/amendments": {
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
        post: operations["firmAmendPayrollContract"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/contracts/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of an employment contract */
        get: operations["firmListPayrollContractHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/absences": {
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
        get: operations["firmListPayrollAbsences"];
        put?: never;
        /**
         * Add an absence
         * @description Inside its contract (400 `outside_contract`) and never over another one (400 `overlaps`). There is no field for a diagnosis,
         *     the number of a sick note or a reason, and none may be written anywhere else. 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        post: operations["firmCreatePayrollAbsence"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/absences/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read an absence */
        get: operations["firmGetPayrollAbsence"];
        put?: never;
        post?: never;
        /**
         * Delete an absence entered by mistake
         * @description 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        delete: operations["firmDeletePayrollAbsence"];
        options?: never;
        head?: never;
        /**
         * Edit an absence
         * @description 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        patch: operations["firmUpdatePayrollAbsence"];
        trace?: never;
    };
    "/api/firm/v1/payroll/absences/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of an absence */
        get: operations["firmListPayrollAbsenceHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/civil-payments": {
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
        get: operations["firmListPayrollCivilPayments"];
        put?: never;
        /**
         * Add a payment under a civil contract
         * @description `kind` is a code of tax-engine's payroll layout (`civilKinds`). 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        post: operations["firmCreatePayrollCivilPayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/civil-payments/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a payment under a civil contract */
        get: operations["firmGetPayrollCivilPayment"];
        put?: never;
        post?: never;
        /**
         * Delete a payment under a civil contract entered by mistake
         * @description 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        delete: operations["firmDeletePayrollCivilPayment"];
        options?: never;
        head?: never;
        /**
         * Edit a payment under a civil contract
         * @description The person cannot be changed (400 `fixed`). 409 `payroll_month_locked` (with `months`) when it says something else of a month that is checked or closed: reopen that month first.
         */
        patch: operations["firmUpdatePayrollCivilPayment"];
        trace?: never;
    };
    "/api/firm/v1/payroll/civil-payments/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of a payment under a civil contract */
        get: operations["firmListPayrollCivilPaymentHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List payroll months */
        get: operations["firmListPayrollRuns"];
        put?: never;
        /**
         * Open a payroll month of an employer
         * @description Needs an active accounting profile (400 `no_profile` on `entityId`). One month per entity (409 `duplicate`).
         */
        post: operations["firmOpenPayrollRun"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one payroll month */
        get: operations["firmGetPayrollRun"];
        put?: never;
        post?: never;
        /**
         * Delete a month opened by mistake
         * @description Only an open month that was never closed (409 `delete_not_allowed`, `was_closed`).
         */
        delete: operations["firmDeletePayrollRun"];
        options?: never;
        head?: never;
        /**
         * Enter what holds for the month as a whole
         * @description Only while the month is `open`: the month of payment and the tax paid in, for declaration 6.
         */
        patch: operations["firmUpdatePayrollRun"];
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/transitions": {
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
        post: operations["firmTransitionPayrollRun"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one month */
        get: operations["firmListPayrollRunHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/view": {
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
        get: operations["firmGetPayrollRunView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/compute": {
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
        post: operations["firmComputePayrollRun"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/inputs": {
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
        get: operations["firmListPayrollInputs"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/inputs/{contractId}": {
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
        put: operations["firmPutPayrollInput"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/payslips": {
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
        get: operations["firmListPayslips"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/payslips/{ref}": {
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
        get: operations["firmGetPayslip"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/declarations": {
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
        get: operations["firmGetPayrollDeclarations"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/payroll/runs/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Every close of the month, newest first */
        get: operations["firmListPayrollSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/years": {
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
        get: operations["firmListCorporateYears"];
        put?: never;
        /**
         * Open a tax year of a company
         * @description Needs an active accounting profile (400 `no_profile` on `entityId`). One record per entity and tax year (409 `duplicate`). When the
         *     year before is closed, its registers are carried here: losses still to be used, open temporary differences and the tax plan.
         */
        post: operations["firmOpenCorporateYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/years/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one tax year */
        get: operations["firmGetCorporateYear"];
        put?: never;
        post?: never;
        /**
         * Delete a year opened by mistake
         * @description Only an open year that was never closed (409 `delete_not_allowed`, `was_closed`).
         */
        delete: operations["firmDeleteCorporateYear"];
        options?: never;
        head?: never;
        /**
         * Enter the figures of the year
         * @description Only while the year is `open`. A merge patch: a list or a part that is sent replaces the one that is there. The codes, kinds and
         *     categories are the rule pack's (tax-engine's `corporate/layout`); the shape is checked here, the rules when the year is computed.
         *     What was computed before is `stale` afterwards.
         */
        patch: operations["firmUpdateCorporateYear"];
        trace?: never;
    };
    "/api/firm/v1/corporate/years/{id}/transitions": {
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
        post: operations["firmTransitionCorporateYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/years/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one tax year */
        get: operations["firmListCorporateYearHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/years/{id}/view": {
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
        get: operations["firmGetCorporateYearView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/years/{id}/compute": {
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
        post: operations["firmComputeCorporateYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/years/{id}/carry": {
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
        post: operations["firmCarryCorporateYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/years/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Every close of the year, newest first */
        get: operations["firmListCorporateSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/years/{id}/snapshots/{revision}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What one close kept */
        get: operations["firmGetCorporateSnapshot"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Adjustments, asset categories, donations, social expenses, payments and sizes of a year
         * @description tax-engine's `GET /v1/BG/{year}/corporate/layout`: the names, codes, explanations and articles the forms are drawn from, so no
         *     screen holds one itself. 404 `tax_year_not_supported` or `corporate_not_defined` for a year whose rule pack has no company tax.
         */
        get: operations["firmGetCorporateLayout"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/advances": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The advance instalments of a year and the check of a forecast that is too low
         * @description tax-engine's `POST /v1/BG/{year}/corporate/advances/compute`: stateless, nothing is stored or logged. `expectedProfit` is what the year looks like now: `review` says whether interest would be owed and until when a change can be filed.
         *     400 with tax-engine's own code when it does not take the figures.
         */
        post: operations["firmComputeCorporateAdvances"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/withholding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The withholding tax of dividends and income of foreign persons
         * @description tax-engine's `POST /v1/BG/{year}/corporate/withholding/compute`: stateless, nothing is stored or logged. By payment and by quarter, with the days to declare and pay. `ref` is the caller's; never a name or an identifier.
         *     400 with tax-engine's own code when it does not take the figures.
         */
        post: operations["firmComputeCorporateWithholding"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/corporate/size": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The size category, what is published and whether an audit is due
         * @description tax-engine's `POST /v1/BG/{year}/corporate/size/compute`: stateless, nothing is stored or logged. The year ends of the tax year and the consecutive years before it.
         *     400 with tax-engine's own code when it does not take the figures.
         */
        post: operations["firmComputeCorporateSize"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/accounts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the accounts of a chart, by number */
        get: operations["firmListBookAccounts"];
        put?: never;
        /**
         * Add an own account
         * @description Needs an active accounting profile (400 `no_profile` on `entityId`). A number exists once per company (409 `duplicate`). An analytic
         *     account names the one it breaks down in `parentCode` and has its type.
         */
        post: operations["firmCreateBookAccount"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/accounts/start": {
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
        post: operations["firmStartBookAccounts"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/accounts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one account */
        get: operations["firmGetBookAccount"];
        put?: never;
        post?: never;
        /**
         * Delete one account
         * @description Only an account nothing uses (409 `delete_not_allowed`, `in_use`).
         */
        delete: operations["firmDeleteBookAccount"];
        options?: never;
        head?: never;
        /**
         * Change one account
         * @description Only while it is `active`. Once the account has lines, its number, type, role and currency stay (400 `in_use`).
         */
        patch: operations["firmUpdateBookAccount"];
        trace?: never;
    };
    "/api/firm/v1/books/accounts/{id}/transitions": {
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
        post: operations["firmTransitionBookAccount"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/accounts/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one account */
        get: operations["firmListBookAccountHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/entries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List journal entries, newest first */
        get: operations["firmListJournalEntries"];
        put?: never;
        /**
         * Enter a draft
         * @description Debits equal credits to the cent in the currency of the year (400 `unbalanced` on `lines`); each line stands on one side. A draft
         *     changes nothing in the books. 409 `record_locked` when the day lies in or before a month or year that is not open.
         */
        post: operations["firmCreateJournalEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/entries/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one entry */
        get: operations["firmGetJournalEntry"];
        put?: never;
        post?: never;
        /**
         * Delete one entry
         * @description Only a draft; the draft of a bank match goes by undoing the match (409 `delete_not_allowed`, `matched`).
         */
        delete: operations["firmDeleteJournalEntry"];
        options?: never;
        head?: never;
        /**
         * Change one entry
         * @description Only a draft (409 `record_locked`, `journal_entry_posted`). The lines of a bank match change by undoing the match (400 `matched`).
         */
        patch: operations["firmUpdateJournalEntry"];
        trace?: never;
    };
    "/api/firm/v1/books/entries/{id}/transitions": {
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
        post: operations["firmTransitionJournalEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/entries/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one entry */
        get: operations["firmListJournalEntryHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/entries/{id}/reversal": {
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
        post: operations["firmReverseJournalEntry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/posting-rules": {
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
        get: operations["firmListPostingRules"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/posting-rules/{rule}": {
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
        put: operations["firmChangePostingRule"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/proposals": {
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
        post: operations["firmProposeJournalEntries"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/bank-movements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List bank movements, newest first */
        get: operations["firmListBankMovements"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/bank-movements/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one movement */
        get: operations["firmGetBankMovement"];
        put?: never;
        post?: never;
        /**
         * Delete one movement
         * @description Only a movement nothing was matched with (409 `delete_not_allowed`, `matched`).
         */
        delete: operations["firmDeleteBankMovement"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/bank-movements/{id}/transitions": {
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
        post: operations["firmTransitionBankMovement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/bank-movements/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one movement */
        get: operations["firmListBankMovementHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/bank-movements/{id}/suggestions": {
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
        get: operations["firmListMatchSuggestions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/bank-movements/{id}/matches": {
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
        post: operations["firmAcceptBankMatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/bank-movements/{id}/undo": {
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
        post: operations["firmUndoBankMatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/assets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List fixed assets, by inventory number */
        get: operations["firmListFixedAssets"];
        put?: never;
        /**
         * Enter a fixed asset
         * @description The accounting and the tax plan are separate. The yearly tax rate is the one entered; the plan compares it with the highest one of the
         *     category in tax-engine's company tax rules (`aboveCap`). `notChecked` says `tax_rate_cap` when tax-engine did not answer or has no
         *     rate for it, and `tax_rate_condition` when only a condition of the category allows such a rate. An inventory number exists once per company (409 `duplicate`).
         */
        post: operations["firmCreateFixedAsset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/assets/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one asset */
        get: operations["firmGetFixedAsset"];
        put?: never;
        post?: never;
        /**
         * Delete one asset
         * @description Only an asset nothing was entered for (409 `delete_not_allowed`, `in_use`).
         */
        delete: operations["firmDeleteFixedAsset"];
        options?: never;
        head?: never;
        /**
         * Change one asset
         * @description Only while it is `active`. Once depreciation is in the books, the cost, the accounts and the accounting plan stay (400 `in_use`).
         */
        patch: operations["firmUpdateFixedAsset"];
        trace?: never;
    };
    "/api/firm/v1/books/assets/{id}/transitions": {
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
        post: operations["firmTransitionFixedAsset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/assets/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one asset */
        get: operations["firmListFixedAssetHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/assets/{id}/plan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Both plans of an asset by year */
        get: operations["firmGetFixedAssetPlan"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/months": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the months of the books */
        get: operations["firmListBookMonths"];
        put?: never;
        /**
         * Open a month of the books
         * @description Entries need no open month; it is what a month is checked and closed by. 409 `duplicate`; 409 `later_period_closed` when a later one is
         *     not open.
         */
        post: operations["firmOpenBookMonth"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/months/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one month */
        get: operations["firmGetBookMonth"];
        put?: never;
        post?: never;
        /**
         * Delete one month
         * @description Only an open month that was never closed (409 `delete_not_allowed`, `was_closed`).
         */
        delete: operations["firmDeleteBookMonth"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/months/{id}/transitions": {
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
        post: operations["firmTransitionBookMonth"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/months/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one month */
        get: operations["firmListBookMonthHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/months/{id}/view": {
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
        get: operations["firmGetBookMonthView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/months/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What a month was closed with, newest first */
        get: operations["firmListBookMonthSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/years": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the years of the books */
        get: operations["firmListBookYears"];
        put?: never;
        /**
         * Open a year of the books
         * @description Entries need no open year; it is what a year is checked and closed by. 409 `duplicate`; 409 `later_period_closed` when a later one is
         *     not open.
         */
        post: operations["firmOpenBookYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/years/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one year */
        get: operations["firmGetBookYear"];
        put?: never;
        post?: never;
        /**
         * Delete one year
         * @description Only an open year that was never closed (409 `delete_not_allowed`, `was_closed`).
         */
        delete: operations["firmDeleteBookYear"];
        options?: never;
        head?: never;
        /**
         * Change one year
         * @description Ticks the points of the checklist only a person can say (`confirm_*`); `confirmed` names all that are ticked. Only while the year is
         *     `open`.
         */
        patch: operations["firmUpdateBookYear"];
        trace?: never;
    };
    "/api/firm/v1/books/years/{id}/transitions": {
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
        post: operations["firmTransitionBookYear"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/years/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one year */
        get: operations["firmListBookYearHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/years/{id}/view": {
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
        get: operations["firmGetBookYearView"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/years/{id}/snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** What a year was closed with, newest first */
        get: operations["firmListBookYearSnapshots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/trial-balance": {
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
        get: operations["firmGetTrialBalance"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/ledger": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** General ledger of one account */
        get: operations["firmGetAccountLedger"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/open-items": {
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
        get: operations["firmGetOpenItems"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/year-figures": {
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
        get: operations["firmGetYearFigures"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/bank-statements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Hand the movements of a reviewed bank statement to the books
         * @description `fileId` is a firm file of kind `bank_statements` that document-service has read (flag `firm.bank_import`) and a person has reviewed.
         *     Its movements are stored in accounting-service for `accountId`, an account with the role bank or cash. What is there already is
         *     left as it is, so asking again adds nothing. Nothing is matched or posted. Refusals of the BFF's own: 422 `not_a_statement`,
         *     `statement_other_company`, `statement_empty`, `statement_accounts_differ` (the file holds more than one bank account and `iban`
         *     names none), 409 `statement_not_reviewed`. 400 with `movements[n].bookAmount: required` for a statement in another currency than
         *     the books: such movements cannot be handed over yet.
         */
        post: operations["firmTakeBankStatement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/chart": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The whole chart of accounts of one company, by number
         * @description The pages of `/books/accounts` in one answer, at most 1,000 accounts (`truncated` past that).
         */
        get: operations["firmGetBookChart"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/companies/{entityId}/months/{period}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One company's month of the books, and what its entries can be proposed from
         * @description The book month with its checklist, the VAT and the payroll month of the same period, and how many drafts and bank movements wait.
         *     `payrollVisible: false` when the member may not read payroll (`accounting.payroll.read`) or the firm has none; then nothing is
         *     said about it. A number that could not be read now is null.
         */
        get: operations["firmGetBookDesk"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/firm-months/{period}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One month of the books across the firm
         * @description Every company with an active accounting profile that the member may see: whether its books are started, the state of the month, and
         *     how many drafts and bank movements of the month wait. A fixed number of lists, not one call per client. `truncated`: there is more
         *     than the 1,000 records of each list that are read.
         */
        get: operations["firmGetBookFirmMonth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/firm/v1/books/asset-categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The tax depreciation categories of a year, with their highest rates
         * @description From the rule pack (tax-engine `corporate/layout`), so no screen holds a code or a rate. `known: false` and no items when the pack of
         *     the year has no company tax or tax-engine did not answer: the category is then typed by hand and its rate is not compared.
         */
        get: operations["firmGetBookAssetCategories"];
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
            kinds: ("sales_invoices" | "purchase_invoices" | "bank_statements" | "payroll" | "contracts" | "nra_letters" | "filings" | "other")[];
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
        /**
         * @description Why the request was refused: the closed list `denyReasons` of contracts/permissions/catalogue.yaml
         *     (`pnpm contracts:check` keeps this enum equal to it). `not_found` is answered 404; every other reason is a
         *     403 with the reason as `code`. `reviewer_must_differ` comes from a state machine guard, not the permission check.
         * @enum {string}
         */
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch" | "filer_not_authorised";
        /** @description A 403 from the permission check or a guard */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["ForbiddenCode"];
        };
        /**
         * @description A deny reason, or `csrf_token_invalid`: a cookie session's changing request without a valid
         *     `X-CSRF-Token` (BFF only, before any permission check).
         */
        ForbiddenCode: components["schemas"]["DenyReason"] | "csrf_token_invalid";
        /**
         * @description Why a record no longer changes. Open list; the client shows an unknown code with a generic text.
         * @enum {string}
         */
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked" | "aml_submitted" | "aml_approved" | "aml_rejected" | "vat_period_checked" | "vat_period_closed" | "corporate_year_checked" | "corporate_year_closed";
        /** @description A 429 from the invoice reminder route; no personal data */
        ReminderRateLimitedProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "reminder_rate_limited";
            /**
             * Format: date-time
             * @description When a reminder of this invoice is allowed again
             */
            nextAllowedAt: string;
            /** @description The same as a wait in whole seconds, rounded up */
            retryAfterSeconds: number;
            /**
             * @description Too soon after the last reminder, or the cap in the rolling period is reached
             * @enum {string}
             */
            reason: "interval" | "cap";
        };
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate" | "duplicate_entry" | "entries_changed" | "retention_running" | "previous_year_open";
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
         * @description An account code, opaque (no chart of accounts is assumed)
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
        JournalTotal: {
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
            sha256: string;
            size: number;
            lineCount: number;
            /** @description Distinct accounts the lines name */
            accountCount: number;
            /** @description Sum of the amounts per currency (one currency per file) */
            totals: components["schemas"]["JournalTotal"][];
            /** Format: date */
            dateFrom: string;
            /** Format: date */
            dateTo: string;
            unmappedAccounts: components["schemas"]["AccountCode"][];
            /** @description The mapping version the preview was made with; null when there was none */
            mappingVersion: number | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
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
            debitTarget: string | null;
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
        JournalIssue: {
            /** @description The file line (1 is the header, 0 the whole file) */
            row: number;
            /** @description The column name, or empty */
            column: string;
            /** @description A closed list in document-service's contract (`JournalIssue`) */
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
            unmappedAccounts?: components["schemas"]["AccountCode"][];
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
        AmlDocumentInput: {
            /**
             * Format: uuid
             * @description The firm file in document-service (it is marked confidential first)
             */
            documentId: string;
            /** @enum {string} */
            kind: "id_card" | "register_extract" | "ownership_declaration" | "funds_evidence" | "other";
            /**
             * Format: date
             * @description AF33, `id_card` only: the day the identity document expires (the expiry alerts read it)
             */
            expiresOn?: string;
        };
        FileConfidentialInput: {
            /**
             * @default firm
             * @enum {string}
             */
            reason: "firm" | "aml_evidence";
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
            /** @description The daily e-mail digest (AF20); `available` is false while the flag `notifications.digest` is off */
            digest?: {
                available?: boolean;
                enabled?: boolean;
                hour?: number;
            };
            notifications: components["schemas"]["NotificationSetting"][];
        };
        NotificationPreferencesUpdate: {
            /** @enum {string} */
            locale?: "bg" | "en";
            quietHours?: components["schemas"]["NotificationQuietHours"];
            digest?: {
                enabled: boolean;
                /** @description Required when enabled; Europe/Sofia */
                hour?: number;
            };
            settings?: {
                eventKey: string;
                channel: string;
                enabled?: boolean;
                reset?: boolean;
            }[];
        };
        NotificationMute: {
            /** @enum {string} */
            kind: "client" | "thread";
            /** Format: uuid */
            sourceId: string;
            /** Format: date-time */
            until?: string | null;
        };
        NotificationControls: {
            urgentOnly: boolean;
            mutes: components["schemas"]["NotificationMute"][];
        };
        NotificationMuteRequest: {
            /** @enum {string} */
            kind: "client" | "thread";
            /** Format: uuid */
            sourceId: string;
            /** Format: date-time */
            until?: string;
        };
        NotificationFirmDefaultChannel: {
            /** @enum {string} */
            channel: "email" | "push" | "sms" | "viber" | "in_app";
            /** @description What members get who have not chosen */
            enabled: boolean;
            catalogueDefault: boolean;
            overridden: boolean;
        };
        NotificationFirmDefaultSetting: {
            eventKey: string;
            /** @enum {string} */
            audience: "member" | "contact" | "account";
            label: string;
            locked: boolean;
            channels: components["schemas"]["NotificationFirmDefaultChannel"][];
        };
        NotificationFirmDefaults: {
            notifications: components["schemas"]["NotificationFirmDefaultSetting"][];
        };
        NotificationFirmDefaultsUpdate: {
            settings?: {
                eventKey: string;
                channel: string;
                enabled?: boolean;
                reset?: boolean;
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
            /**
             * @description The Updates tab the notice is listed under besides All (AF45); `all` is All only; left out by a server older than AF45
             * @enum {string}
             */
            audience?: "team" | "clients" | "all";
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
            /**
             * Format: uuid
             * @description The client group the record was about (AF28), when known
             */
            clientId?: string | null;
        };
        /** @description An export of a client group (AF28), as document-service's `ClientExport`. */
        ClientExport: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId?: string;
            /** @enum {string} */
            purpose?: "export" | "handover";
            /** @enum {string} */
            status: "collecting" | "building" | "ready" | "failed" | "expired";
            parts?: string[];
            requestedBy?: string;
            /** Format: date-time */
            createdAt?: string;
            /** Format: date-time */
            updatedAt?: string;
            /** Format: date-time */
            readyAt?: string | null;
            /** Format: date-time */
            expiresAt?: string | null;
            fileCount?: number | null;
            size?: number | null;
            failure?: string | null;
        };
        /** @description An export of every client's firm files (AF27), as document-service's `FirmExport`. Ids, codes, counts, times and sizes only. */
        FirmExport: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            status: "queued" | "running" | "ready" | "failed" | "expired";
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
            clientsTotal: number;
            clientsDone: number;
            /** @description Restricted clients the starter may not see (never named) */
            clientsLeftOut: number;
            fileCount?: number | null;
            size?: number | null;
            sha256?: string | null;
            /** @enum {string|null} */
            failure?: "too_large" | "timed_out" | "build_failed" | null;
        };
        FirmExportRunningProblem: components["schemas"]["Problem"] & {
            /**
             * Format: uuid
             * @description The export already queued or running
             */
            exportId?: string;
        };
        OffboardingItem: {
            id: string;
            /** @enum {string} */
            type: "jobs" | "tasks" | "portal-access";
            status: string;
            title: string | null;
        };
        ClientOffboarding: {
            /** Format: uuid */
            clientId: string;
            /** @description The client group status: prospect, client, leaving or former */
            status: string;
            /** Format: date */
            handoverDate: string | null;
            /** @description The client group version, for If-Match on its transitions */
            version: number;
            steps: {
                /** @enum {string} */
                key: "export" | "work" | "portal" | "former";
                done: boolean;
                count?: number;
            }[];
            export: null | components["schemas"]["ClientExport"];
            openWork: components["schemas"]["OffboardingItem"][];
            portalAccess: components["schemas"]["OffboardingItem"][];
            partial: ("practice" | "work")[];
        };
        /** @description The firm's retention setting of one entity (AF28), as document-service's `EntityRetention`. */
        EntityRetentionSetting: {
            /** Format: uuid */
            clientId?: string;
            /** Format: uuid */
            entityId: string;
            /** Format: date */
            closedOn?: string | null;
            keepYears: number | null;
            legalHold: boolean;
            version: number;
            updatedBy?: string;
            /** Format: date-time */
            updatedAt?: string;
        };
        EntityRetentionPut: {
            /** Format: date */
            closedOn?: string | null;
            keepYears?: number | null;
            /** @default false */
            legalHold: boolean;
        };
        ClientRetention: {
            /** Format: uuid */
            clientId: string;
            entities: {
                /** Format: uuid */
                entityId: string;
                name: string | null;
                /** @description active, dormant or closed (practice) */
                status: string | null;
                setting: null | components["schemas"]["EntityRetentionSetting"];
            }[];
            partial: "practice"[];
        };
        EntityErasureRequest: {
            /** @default true */
            dryRun: boolean;
        };
        /** @description document-service's dry run with the entity's open work (AF28) */
        EntityErasurePlan: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string;
            /** Format: date */
            today: string;
            blockers: ("legal_hold" | "open_files" | "open_work")[];
            openFiles: number;
            due: {
                files: number;
                versions: number;
                statements: number;
                bytes: number;
            };
            kept: {
                files: number;
                /** Format: date */
                until: string | null;
            };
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
            openWork: components["schemas"]["OffboardingItem"][];
            partial: "work"[];
        };
        /** @description One deletion run (AF28). Ids, a time and counts only. */
        EntityErasure: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string;
            actorId: string;
            /** Format: date-time */
            at: string;
            files: number;
            versions: number;
            statements: number;
            bytes: number;
            kept: number;
            failed: number;
        };
        EntityErasureList: {
            items: components["schemas"]["EntityErasure"][];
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
            /** @description The basis of late-payment interest (AF42), when the rule pack has one */
            interest?: string;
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
        WorkflowsView: {
            /** @description Every record type of `/api/firm/v1/{records}`, in RecordType order */
            kinds: components["schemas"]["WorkflowKind"][];
            automations: components["schemas"]["WorkflowAutomations"];
        };
        WorkflowKind: {
            type: components["schemas"]["RecordType"];
            /** @description The service that owns the records (`work`, `billing`) */
            service: string;
            /**
             * @description `service`: the statuses and `transitions` come from the owning service's `GET /v1/record-kinds`; `unavailable`: that service did not answer (no statuses, the rest of the page is still shown); `bff`: its service does not serve its lifecycles yet and the BFF lists the statuses (A-AF52b)
             * @enum {string}
             */
            origin?: "service" | "bff" | "unavailable";
            /** @description The statuses of its state machine, the first one where a record starts and the usual path after */
            statuses: components["schemas"]["WorkflowStatus"][];
            /** @description With `origin` `service`, the moves as the service enforces them, automatic ones included */
            transitions?: components["schemas"]["WorkflowTransition"][];
        };
        WorkflowStatus: {
            key: string;
            /** @description In the caller's language (`Accept-Language`); absent when the catalogue has none */
            label?: string;
            /** @description No move leaves it (with `origin` `service`) */
            terminal?: boolean;
        };
        WorkflowTransition: {
            /** @description The move's action key (`approve`) */
            key: string;
            from: string[];
            to: string;
            /** @description Set when only the service makes the move, naming what makes it (`billing.firm_invoice.issued.v1`) */
            automatic?: string;
        };
        WorkflowAutomations: {
            /**
             * @description `forbidden`: the member may not read the rules (`automation.manage`); `unavailable`: work-service did not answer
             * @enum {string}
             */
            access: "shown" | "forbidden" | "unavailable";
            rules: components["schemas"]["WorkflowRule"][];
        };
        WorkflowRule: {
            /** Format: uuid */
            id: string;
            name: string;
            /** @description The rule's status is `on` */
            on: boolean;
            /** @description Its trigger event key (`request.completed`) */
            event: string;
            afterDays?: number;
            /** @description Its action command (`notify.requested`, `work.create_from_template`) */
            command: string;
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
        /**
         * @description A rule pack text by language tag (CY19, `LocalText` of bff.yaml); the client shows its language, else English, else any
         * @example {
         *       "bg": "Доходи",
         *       "en": "Income"
         *     }
         */
        QuestionnaireLocalText: {
            [key: string]: string;
        };
        /** @description AF57: a 409 of her questionnaire; `answers_locked` carries why */
        AnswersLockedProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            reason?: "sent_for_approval" | "approved" | "filed";
        };
        /** @description AF57: her firm case as filing-service sends it (`Case` of bff.yaml): ids, year, status and version, no answer */
        PortalReturnCase: {
            /** Format: uuid */
            id: string;
            taxYear: number;
            status: string;
            version: number;
            currency?: string;
            /** Format: uuid */
            firmId?: string | null;
            /** Format: uuid */
            firmClientId?: string | null;
        };
        /**
         * @description AF57: filing-service's interview answer passed on unchanged: `InterviewResponse` of bff.yaml (`case`, `step`,
         *     `currentValue`, `answers`; contracts/questions/README.md). The renderer is the self-filing one.
         */
        PortalInterview: {
            case: components["schemas"]["PortalReturnCase"];
            /** @description `InterviewStep` of tax-engine.yaml, unchanged */
            step: Record<string, unknown>;
            /** @description The stored answer of the question shown, else null */
            currentValue?: unknown;
            /** @description Stored answers by question key */
            answers: Record<string, unknown>;
        };
        QuestionnaireBlock: {
            key: string;
            title: components["schemas"]["QuestionnaireLocalText"] | null;
            /** @enum {string} */
            state: "done" | "current" | "todo";
        };
        /** @description AF57: filing-service's progress of her firm case (no answer value) with the case's id, year, status and version */
        QuestionnaireProgress: {
            /** Format: uuid */
            caseId: string;
            taxYear: number;
            status: string;
            version: number;
            blocks: components["schemas"]["QuestionnaireBlock"][];
            answered: number;
            total: number;
            /** @description No required question is open */
            complete: boolean;
            /**
             * Format: date-time
             * @description When she sent it to the firm
             */
            submittedAt: string | null;
            /** @description From `awaiting_client_approval` on her answers cannot change */
            locked: boolean;
            /** @enum {string|null} */
            lockReason: "sent_for_approval" | "approved" | "filed" | null;
        };
        QuestionnaireAnswer: {
            /** @description The question key (`?at=` of the interview) */
            key: string;
            /** @description The question type (SINGLE, MULTI, MONEY, ...); `UNKNOWN` when the pack could not be read */
            type: string;
            /** @description The question; null when the pack could not be read */
            text: components["schemas"]["QuestionnaireLocalText"] | null;
            /** @description The stored answer as filing-service holds it (money a decimal string) */
            value: unknown;
            /** @description SINGLE and MULTI: the labels of the chosen options, in pack order; else null */
            choices: components["schemas"]["QuestionnaireLocalText"][] | null;
        };
        QuestionnaireSection: {
            key: string;
            title: components["schemas"]["QuestionnaireLocalText"] | null;
            /** @enum {string} */
            state: "done" | "current" | "todo";
            answers: components["schemas"]["QuestionnaireAnswer"][];
        };
        /**
         * @description AF57: her answers by section in the pack's order, with the progress. A section lists the stored answers of its
         *     questions; an answer to a question the pack no longer has is left out. Labels come from the year's rule pack.
         */
        QuestionnaireReview: {
            progress: components["schemas"]["QuestionnaireProgress"];
            /** @description The case's currency (pack.yaml), for amounts */
            currency: string | null;
            sections: components["schemas"]["QuestionnaireSection"][];
        };
        /** @description AF56: a firm text per language, at most 2000 characters each */
        PageTexts: {
            bg?: string;
            en?: string;
        };
        /** @description AF56: the firm's public page as its members set it (practice-service `FirmPublicPage`); member ids are account ids */
        FirmPublicPage: {
            /** @description Open to the public at its slug */
            enabled: boolean;
            slug?: string | null;
            intro: components["schemas"]["PageTexts"];
            howItWorks: components["schemas"]["PageTexts"];
            serviceIds: string[];
            /** Format: uuid */
            leadOwnerId?: string | null;
            notifyMemberIds: string[];
            poaWithProposal: boolean;
            version: number;
            /** Format: date-time */
            updatedAt?: string | null;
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
        };
        /** @description AF59: a power of attorney sent to her client group, as practice-service shows it to its portal contact */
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
            /** @enum {string} */
            status: "signing" | "signed" | "active" | "renewing";
            /** Format: uuid */
            documentId?: string | null;
            /** @description SHA-256 of what she signs */
            contentHash: string;
            signerName?: string | null;
            /** Format: date-time */
            acceptedAt?: string | null;
        };
        PortalPoaPage: {
            items: components["schemas"]["PortalPoa"][];
        };
        /** @description AF56: her last decision on the firm's news; all null when she never decided */
        NewsConsent: {
            /** @enum {string|null} */
            decision: "given" | "withdrawn" | null;
            textVersion: string | null;
            /** Format: date-time */
            decidedAt: string | null;
        };
        JourneyStep: {
            /** @enum {string} */
            key: "questionnaire" | "documents" | "signatures" | "return" | "payment";
            /**
             * @description `waiting`: on the firm (nothing sent to her yet); `unavailable`: not offered yet or its flag is off
             * @enum {string}
             */
            state: "todo" | "current" | "done" | "waiting" | "unavailable";
        };
        /** @description AF59: her return with the firm for one client group */
        PortalJourney: {
            /** Format: uuid */
            clientId: string;
            /** @description The year of her questionnaire; null before she starts it */
            taxYear: number | null;
            steps: components["schemas"]["JourneyStep"][];
            first?: components["schemas"]["PortalTodo"];
            waiting: components["schemas"]["PortalTodo"][];
            firmDoing: {
                /** @enum {string} */
                key: "reviewing_answers" | "awaiting_approval" | "filing" | "filed";
                /** @description The line in her language */
                text: string;
            } | null;
            /** @description The parts that did not answer */
            partial?: ("questionnaire" | "signatures" | "documents" | "return")[];
        };
        PortalSentNotice: {
            /** Format: uuid */
            eventId: string;
            eventKey: string;
            /** Format: date-time */
            at: string;
            /**
             * Format: date-time
             * @description When the in-app copy was read
             */
            readAt: string | null;
            read: boolean;
            /**
             * Format: uuid
             * @description The in-app copy's id, what `POST /api/portal/v1/notifications/{id}/read` takes; null without an in-app copy
             */
            inboxItemId?: string | null;
            /** @description App path to open */
            link: string;
            channels: {
                /** @enum {string} */
                channel: "email" | "push" | "sms" | "viber" | "in_app";
                /** @enum {string} */
                status: "scheduled" | "sending" | "retrying" | "sent" | "failed" | "dead" | "skipped" | "held";
                /** @description When the delivery last changed */
                at: string;
            }[];
            /** @description The catalogue text in her language; null without the catalogue */
            title: string | null;
            body: string | null;
        };
        PortalSentNotices: {
            items: components["schemas"]["PortalSentNotice"][];
            partial?: "catalogue"[];
        };
        /** @description AF61: notification-service's `NoticeCatalogue` of the contact and the account audience in one list */
        PortalNoticeCatalogue: {
            keys: {
                key: string;
                label: string;
                title: string;
                body: string;
                smsText?: string | null;
                channels: {
                    defaults: {
                        [key: string]: boolean;
                    };
                };
            }[];
        };
        /** @description AF58: one line of the return's document request, as work-service shows it to her */
        PortalReturnLine: {
            /** Format: uuid */
            id: string;
            title: string;
            kind?: string;
            period?: string;
            note?: string;
            required: boolean;
            received: boolean;
            /** @enum {string} */
            state?: "needed" | "not_available_yet" | "dont_have" | "sent" | "accepted" | "rejected" | "withdrawn";
            docType?: string;
            copy?: number;
            /** @enum {string} */
            source?: "rules" | "firm";
            why?: components["schemas"]["QuestionnaireLocalText"];
            where?: components["schemas"]["QuestionnaireLocalText"];
            /**
             * Format: date
             * @description From when the document exists (the pack's day, or her `later` day)
             */
            availableFrom?: string;
            /** @description Her note with `dont_have` */
            stateNote?: string;
            rejectReason?: {
                /** @enum {string} */
                code: "unreadable" | "wrong_document" | "wrong_year" | "incomplete" | "other";
                note?: string;
            };
            /** @description The display group (id, certificate, contract, statement, relief, other) */
            portalKind?: string;
        };
        /** @description AF58: the return's document request (work-service `PortalRequest`) */
        PortalReturnRequest: {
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
            lines: components["schemas"]["PortalReturnLine"][];
            /** @description The `If-Match` of her moves on a line */
            version?: number;
            /** @enum {string} */
            kind?: "return" | "general";
            /** Format: uuid */
            caseId?: string;
        };
        PortalReturnDocuments: {
            items: components["schemas"]["PortalReturnRequest"][];
        };
        /** @description AF60: the job of her return as work-service shows it to her */
        ReturnJob: {
            /** @enum {string} */
            status: "preparing" | "awaiting_approval" | "approved" | "filed";
            /** Format: date */
            due: string | null;
            /** @description The NRA receipt number once filed */
            nraNumber: string | null;
            /** Format: date-time */
            filedAt: string | null;
            /**
             * Format: uuid
             * @description The firm's approval waiting for her
             */
            approvalId: string | null;
            holds: "aml"[];
        };
        ReturnSummaryLine: {
            /** @description Incomes: the engine's category in lower case */
            kind?: string;
            /** @description Reliefs: the rule's key */
            key?: string;
            label: components["schemas"]["QuestionnaireLocalText"] | null;
            /** @description Decimal string */
            amount: string;
        };
        /** @description AF60: filing-service's plain summary of the latest computation; decimal strings in the year's currency */
        ReturnSummary: {
            /** Format: uuid */
            caseId: string;
            taxYear: number;
            currency: string;
            packVersion: string;
            /** Format: date-time */
            computedAt: string;
            caseVersion: number;
            /** @description The computation is of the case's current version */
            current: boolean;
            incomes: components["schemas"]["ReturnSummaryLine"][];
            withheld: string;
            reliefs: components["schemas"]["ReturnSummaryLine"][];
            result: {
                /** @enum {string} */
                kind: "to_pay" | "refund" | "nothing";
                /** @description Without its sign */
                amount: string;
            };
            verify: string[];
            /** Format: date */
            paidOn?: string;
        };
        /** @description AF60: her return with the firm */
        PortalReturnView: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            caseId: string;
            taxYear: number;
            /** @description The case status */
            status: string;
            /** @description The `If-Match` of the approval */
            version: number;
            currency: string | null;
            job: components["schemas"]["ReturnJob"] | null;
            summary: components["schemas"]["ReturnSummary"] | null;
            /** @description After filing, with tax to pay */
            pay: {
                /** @description Decimal string */
                amount: string;
                currency: string;
                /** Format: date */
                due: string;
                payee: components["schemas"]["QuestionnaireLocalText"];
                /** @description A placeholder while `verify` is true */
                iban: string;
                paymentCode: string;
                /** @description tax-engine's `PaymentDiscount`, or null */
                discount: unknown;
                verify: boolean;
            } | null;
            /** @description After filing, with a refund due */
            refund: {
                amount: string;
                currency: string;
                text: components["schemas"]["QuestionnaireLocalText"] | null;
            } | null;
            /**
             * Format: date
             * @description Her own note
             */
            paidOn: string | null;
            partial?: ("job" | "summary" | "payment")[];
        };
        /** @enum {string} */
        RecordType: "clients" | "entities" | "contacts" | "engagements" | "services" | "proposals" | "poas" | "keps" | "jobs" | "tasks" | "deadlines" | "requests" | "meetings" | "nra-letters" | "approvals" | "time-entries" | "timesheets" | "automations" | "job-templates" | "mailboxes" | "triage-items" | "messages" | "threads" | "templates" | "files" | "invoices" | "extra-work" | "aml-files" | "members" | "invites" | "absences" | "assignments" | "facts" | "intake-forms" | "portal-access" | "leads" | "related-people" | "registrations";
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
        FirmMailSettingsInput: {
            /** @example example-firm */
            localPart: string;
            /** @example Example Firm */
            displayName: string;
            /** Format: uuid */
            mailboxId?: string | null;
            /** @example example.test */
            customDomain?: string | null;
            /** @example office */
            customLocalPart?: string | null;
        };
        /** @description conversation-service's `FirmMailSettings` (AF14), passed through */
        FirmMailSettings: {
            configured: boolean;
            localPart?: string | null;
            displayName?: string | null;
            address?: string | null;
            fromAddress?: string | null;
            /** Format: uuid */
            mailboxId?: string | null;
            customDomain?: string | null;
            customLocalPart?: string | null;
            /** @enum {string} */
            domainStatus: "none" | "pending" | "verified" | "failed";
            records: {
                /** @enum {string} */
                purpose: "spf" | "dkim" | "dmarc";
                /** @enum {string} */
                type: "TXT" | "CNAME";
                name: string;
                value: string;
                found: boolean | null;
            }[];
            /** Format: date-time */
            checkedAt?: string | null;
            /** Format: date-time */
            verifiedAt?: string | null;
            /** Format: date-time */
            updatedAt?: string | null;
        };
        InboxSettings: {
            /** @description Hours a first reply may take; null: none */
            firstReplyHours: number | null;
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
        /** @description What the rail of a client page shows. Ids and keys only; the client names members from its directory. */
        ClientRail: {
            /** Format: uuid */
            clientId: string;
            /**
             * @description The client group's status key (`prospect`, `client`, `leaving`, `former`); a former client is read-only
             * @example client
             */
            status: string;
            /** @example 2026 */
            since?: number;
            /**
             * Format: uuid
             * @description Lead member's account id
             */
            leadId?: string;
            /** Format: uuid */
            backupId?: string | null;
            restricted?: boolean;
            /** @description The client's AML file; absent when there is none or compliance did not answer */
            aml?: {
                /**
                 * @description The file's status key
                 * @example approved
                 */
                status: string;
                statusLabel?: string;
                /** Format: date */
                nextReview?: string;
            };
            /**
             * @description The AML rating
             * @enum {string}
             */
            risk?: "low" | "medium" | "high";
            riskNote?: string;
            /** @description What the active engagements charge per period, added */
            fee?: {
                /** @example 240.00 */
                amount: string;
                /** @enum {string} */
                currency: "BGN" | "EUR";
            };
            /** @description What is still open on issued, part paid and overdue invoices (total less paid) */
            owed?: {
                /** @example 120.00 */
                amount: string;
                /** @enum {string} */
                currency: "BGN" | "EUR";
                invoices: number;
                overdue: boolean;
            };
            /** @description The client group's companies and people; absent when the group has only one (no switcher) */
            companies?: {
                /** Format: uuid */
                id: string;
                name: string;
                /** @enum {string} */
                kind: "company" | "sole_trader" | "person" | "association";
            }[];
            /** @description The next four open jobs by due date */
            next: {
                /** Format: uuid */
                id: string;
                title: string;
                /** Format: date */
                due?: string;
                state?: string;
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
        /**
         * @description Rows are permission groups, columns roles. `coverage` per role and group: `all` when the role holds every
         *     permission of the group, `some` for part of it, `none` for nothing. `canChange` is whether the caller's own
         *     roles hold `firm.members.manage` (identity-service still decides).
         */
        FirmRoleMatrix: {
            canChange: boolean;
            roles: components["schemas"]["FirmRoleColumn"][];
            groups: components["schemas"]["FirmPermissionGroup"][];
        };
        FirmRoleColumn: {
            /** @example accountant */
            key: string;
            /** @example Accountant */
            label: string;
            description: string;
            permissions: string[];
            /** @description Group key to `all`, `some` or `none` */
            coverage: {
                [key: string]: "all" | "some" | "none";
            };
        };
        FirmPermissionGroup: {
            /** @example invoices */
            key: string;
            /** @example Invoices */
            label: string;
            permissions: {
                /** @example invoice.issue */
                key: string;
                /** @example Issue invoices and reminders */
                label: string;
            }[];
        };
        /** @enum {string} */
        TodoKind: "sign" | "approve" | "poa" | "meeting" | "request_item" | "pay" | "invitation" | "questionnaire" | "document_later";
        PortalTodo: {
            kind: components["schemas"]["TodoKind"];
            /**
             * Format: uuid
             * @description Id of the record the to-do comes from (a `request_item`: the document request)
             */
            id: string;
            /**
             * Format: uuid
             * @description A `request_item` only: the line of the request to upload to
             */
            itemId?: string;
            title: string;
            /** Format: date */
            due?: string;
            status?: components["schemas"]["Status"];
            actions?: components["schemas"]["Action"][];
        };
        /** @description The latest message from the firm in the contact's chat (a short start of the text, personal data like the chat itself) */
        PortalLatest: {
            /** Format: uuid */
            id: string;
            preview: string;
            /** Format: date-time */
            sentAt?: string;
        };
        /** @description What the firm files for the client this month */
        PortalFiling: {
            /**
             * @description Year and month in the firm's time zone
             * @example 2026-12
             */
            month: string;
            count: number;
        };
        /**
         * @description The home screen, ordered here so web and phone show the same. `todos` is every to-do in rank order; `first` is
         *     the one to do first (the head of `todos`, absent when there is none) and `waiting` the rest, in the same order.
         *     Rank: an overdue payment, then approvals, powers of attorney to sign (`poa`), requested uploads (`request_item`),
         *     proposals to sign (`sign`), invitations, then the rest (payments not yet due, meetings); within a rank the
         *     earlier due date first, a to-do without a date last, then by id. A part whose service did not answer is named in
         *     `partial` and the others still show.
         */
        PortalHome: {
            todos: components["schemas"]["PortalTodo"][];
            first?: components["schemas"]["PortalTodo"];
            waiting?: components["schemas"]["PortalTodo"][];
            latest?: components["schemas"]["PortalLatest"];
            filing?: components["schemas"]["PortalFiling"];
            partial?: components["schemas"]["Partial"];
        };
        /**
         * @description AF27: how the firm's portal looks. Every field is absent when the firm did not set it. `onAccentColour` is the
         *     text colour practice-service chose so that text on `accentColour` reaches WCAG AA (4.5:1); the two come together
         *     or not at all. `logo` is a `data:` address of a PNG or JPEG (at most 100 KB), never SVG.
         */
        PortalBranding: {
            /** @example Example Books */
            displayName?: string;
            /** @example #1f5f8b */
            accentColour?: string;
            /** @enum {string} */
            onAccentColour?: "#ffffff" | "#111111";
            logo?: string;
        };
        FirmBrandingUpdate: {
            displayName?: string | null;
            /** @example #1f5f8b */
            accentColour?: string | null;
        };
        FirmBrandingLogoUpload: {
            /** @enum {string} */
            contentType: "image/png" | "image/jpeg";
            /**
             * Format: byte
             * @description The file as base64
             */
            data: string;
        };
        /** @description practice-service's `Branding` (AF27), passed on as it is. */
        FirmBranding: {
            displayName?: string | null;
            accentColour?: string | null;
            /** @enum {string|null} */
            onAccentColour?: "#ffffff" | "#111111" | null;
            logo?: {
                /** @enum {string} */
                contentType: "image/png" | "image/jpeg";
                /** Format: byte */
                data: string;
                sha256: string;
            } | null;
            version: number;
            /** Format: date-time */
            updatedAt?: string | null;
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
        };
        FirmFeeChangeRequest: {
            /**
             * @description Decimal percent, -50 to 100
             * @example 3.5
             */
            percent: string;
        };
        /** @description What a fee change did to one proposal line; the amounts are decimal strings with their currency */
        FirmFeeLetterLine: {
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
        /** @description The notice that goes with a fee-changed proposal; `sent` is read-only */
        FirmFeeLetter: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            proposalId: string;
            /** @enum {string} */
            status: "draft" | "sent";
            lines: components["schemas"]["FirmFeeLetterLine"][];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            sentAt?: string | null;
        };
        FirmFeeLetterPage: {
            items: components["schemas"]["FirmFeeLetter"][];
        };
        PortalProposalPage: {
            items: components["schemas"]["PortalProposal"][];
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
        PortalFeedbackRequest: {
            score: number;
            comment?: string;
        };
        /** @description One request for a rating and its answer (conversation-service `Feedback`) */
        PortalFeedback: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "job" | "message";
            /** Format: uuid */
            subjectId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: date-time */
            requestedAt: string;
            score?: number;
            comment?: string;
            /** Format: date-time */
            changeableUntil?: string;
        };
        /** @description The caller's view of a client's chat (AF15): ids, a count and times only. */
        ChatState: {
            /**
             * Format: uuid
             * @description The client's open chat thread; null before the first message
             */
            threadId: string | null;
            /** @description The other side's messages after the caller's own read marker */
            unread: number;
            /**
             * Format: date-time
             * @description When the other side last read the chat
             */
            readByOtherAt: string | null;
            /** Format: date-time */
            lastMessageAt: string | null;
        };
        PortalAway: {
            away: boolean;
            /**
             * Format: uuid
             * @description The lead's account id
             */
            memberId?: string;
            /**
             * Format: uuid
             * @description Who replies while the lead is away
             */
            coverId?: string;
            /**
             * Format: date
             * @description The last day away
             */
            until?: string;
        };
        FirmCapacitySettings: {
            /** @example 40.00 */
            defaultWeeklyHours: string;
            firmDefaultSet: boolean;
            members: {
                /** Format: uuid */
                memberId: string;
                weeklyHours: string;
            }[];
        };
        FirmPlannerItem: {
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
            /** @description Unspent budget of a job in hours; left out for a task or a job without one */
            hoursLeft?: string;
        };
        FirmPlannerMember: {
            memberId: string;
            capacityHours: string;
            plannedHours: string;
            absenceHours: string;
            items: components["schemas"]["FirmPlannerItem"][];
        };
        FirmPlannerWeek: {
            /** @example 2026-W51 */
            week: string;
            members: components["schemas"]["FirmPlannerMember"][];
            unassigned: components["schemas"]["FirmPlannerItem"][];
        };
        FirmPlannerMove: {
            /** @enum {string} */
            kind: "job" | "task";
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            memberId: string;
        };
        FirmPlannerMoveResult: {
            /** @enum {string} */
            kind: "job" | "task";
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            memberId: string;
            version: number;
        };
        FirmRecurringGenerateResult: {
            /** Format: date */
            asOf: string;
            /** @description Jobs made */
            created: number;
            /** @description Periods that already had a job */
            existing: number;
            /** @description Active job templates read */
            templates: number;
            /** @description Rule keys a template names that no rule pack read holds */
            missingRules: string[];
        };
        /** @description A text in Bulgarian and English */
        FirmText: {
            bg: string;
            en: string;
        };
        /** @description A text of the rule pack, a LocalText (language tag to text, CY19); null when the pack has none */
        FirmPackText: null | {
            [key: string]: string;
        };
        /** @description The firm's own service with this key */
        FirmServiceRef: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            status: "live" | "retired";
        };
        FirmCatalogueService: {
            /** @example vat_monthly */
            key: string;
            name: components["schemas"]["FirmText"];
            /** @example vat */
            group: string;
            description: components["schemas"]["FirmText"];
            buyers: ("person" | "sole_trader" | "company" | "association")[];
            /** @enum {string} */
            recurrence: "monthly" | "quarterly" | "yearly" | "once" | "event";
            stepCount: number;
            documentCount: number;
            /** @description true: no practising accountant has confirmed the steps, roles and dates yet */
            verify: boolean;
            firmService?: components["schemas"]["FirmServiceRef"];
        };
        FirmServiceCatalogue: {
            /** @example BG */
            country: string;
            version: number;
            verify: boolean;
            groups: {
                key: string;
                name: components["schemas"]["FirmText"];
                count: number;
            }[];
            items: components["schemas"]["FirmCatalogueService"][];
        };
        FirmCatalogueServiceDetail: {
            service: components["schemas"]["FirmCatalogueService"];
            steps: components["schemas"]["FirmText"][];
            /** @description What the client is asked for */
            documents: {
                type: string;
                name: components["schemas"]["FirmText"];
                kind: string;
            }[];
            /** @description Rule keys of the tax calendar */
            deadlines: string[];
            /** @description The same rules, in the same order, with their names */
            deadlineTitles: {
                ruleKey: string;
                title: components["schemas"]["FirmPackText"];
            }[];
            dueRule?: string;
            /** @description A planning date used while no pack holds `dueRule`, not a statutory one */
            dueDays: number;
            leadDays?: number;
            /** @enum {string} */
            preparedBy: "assistant" | "accountant" | "partner" | "reception";
            /** @enum {string} */
            review: "none" | "second_person" | "accountant" | "partner";
            clientApproves: boolean;
            records: string[];
            verifyNote?: components["schemas"]["FirmText"];
            /** @description What could not be read */
            partial?: "deadlineTitles"[];
        };
        FirmAddServicesRequest: {
            keys: string[];
            /**
             * @description Language of the names
             * @default bg
             * @enum {string}
             */
            language: "bg" | "en";
        };
        FirmAddServicesResult: {
            services: {
                created: {
                    /** Format: uuid */
                    id: string;
                    key: string;
                }[];
                /** @description Keys the firm had already */
                skipped: string[];
            };
            templates: {
                /** @enum {string} */
                status: "done" | "failed" | "off";
                /** @description With `failed`: the problem code of work-service, or `upstream_unavailable` */
                code?: string;
                /** @description Job templates made */
                created: number;
                /** @description Services that had one already */
                skipped: number;
                /** @description Services dated by planning days because no rule pack holds their rule yet */
                ruleFallbacks: string[];
            };
        };
        FirmServiceSuggestions: {
            /** Format: uuid */
            clientId: string;
            items: {
                serviceKey: string;
                name: components["schemas"]["FirmText"];
                group: string;
                /** @enum {string} */
                recurrence: "monthly" | "quarterly" | "yearly" | "once" | "event";
                /** Format: uuid */
                entityId: string;
                reason: components["schemas"]["FirmText"];
                firmService?: components["schemas"]["FirmServiceRef"];
            }[];
            /** @description Facts nobody entered that could add suggestions */
            missingFacts: {
                /** Format: uuid */
                entityId: string;
                /** @enum {string} */
                fact: "vatRegistered" | "employees";
            }[];
        };
        FirmStartWorkRequest: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId: string;
            /**
             * Format: date
             * @description The day the work begins (`once`) or the event happened (`event`)
             */
            date: string;
            /** Format: uuid */
            engagementId?: string;
            /** @description true: the document list goes to the client in the same step */
            sendRequest?: boolean;
        };
        FirmStartedWork: {
            /** Format: uuid */
            jobId: string;
            /** Format: date */
            due?: string;
            /** @enum {string} */
            dueSource: "rule" | "days" | "none";
            /** Format: uuid */
            requestId?: string;
        };
        FirmDeadlineGeneration: {
            year: number;
            created: number;
            existing: number;
            /** @description Currency of the amounts in the conditions (the pack's) */
            currency: string | null;
            conditional: components["schemas"]["FirmConditionalDeadline"][];
            partial?: "titles"[];
        };
        FirmConditionalDeadline: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            ruleKey: string;
            title: components["schemas"]["FirmPackText"];
            /** @description All must hold; empty when the deadline is only optional or comes once */
            conditions: {
                fact: string;
                op: string;
                value: string;
                /** @enum {string|null} */
                type: "boolean" | "money" | "entity_kind" | null;
                title: components["schemas"]["FirmPackText"];
                perPeriod: boolean;
            }[];
            optional: boolean;
            once: boolean;
            periods: {
                period?: string | null;
                /**
                 * Format: date
                 * @description The rule pack's statutory date
                 */
                due: string;
            }[];
            /** @description The firm said it does not apply in this year (TX31) */
            notApplicable: boolean;
        };
        FirmRegistrationTerm: {
            rule?: string;
            days?: number;
            months?: number;
            law?: string;
            verify: boolean;
        };
        FirmRegistrationTypes: {
            country: string;
            version: number;
            verify: boolean;
            types: components["schemas"]["FirmRegistrationType"][];
        };
        FirmRegistrationType: {
            key: string;
            /** @enum {string} */
            group: "registration" | "certificate";
            name: components["schemas"]["FirmText"];
            /** @enum {string} */
            authority: "registry_agency" | "nra" | "nssi";
            form?: string;
            serviceKey: string;
            /** @description true: the company does not exist yet, so no entity is needed */
            newEntity: boolean;
            /** @description What the event date means */
            event: components["schemas"]["FirmText"];
            term?: components["schemas"]["FirmRegistrationTerm"];
            fee?: {
                paper: components["schemas"]["Money"];
                electronic: components["schemas"]["Money"];
                verify: boolean;
            };
            answerDays?: number;
            note?: components["schemas"]["FirmText"];
            checks: components["schemas"]["FirmText"][];
            documents: {
                name: components["schemas"]["FirmText"];
                docType?: string;
                notarised: boolean;
                optional: boolean;
            }[];
            followUps: {
                key: string;
                name: components["schemas"]["FirmText"];
                serviceKey: string;
                term?: components["schemas"]["FirmRegistrationTerm"];
            }[];
        };
        FirmWeeklyHours: {
            /** @description Null takes a member's own hours away; the firm default needs a number */
            weeklyHours: number | null;
        };
        FirmMeetingBody: {
            title: string;
            /** Format: date-time */
            start: string;
            /** Format: date-time */
            end: string;
            timeZone?: string;
            location?: string;
            /** @description https only; the service validates it */
            videoUrl?: string;
            /** Format: uuid */
            clientId?: string;
            attendees?: {
                accountId: string;
                /** @enum {string} */
                kind: "member" | "contact";
            }[];
            reminders?: number[];
        };
        FirmMeetingResponse: {
            /** @enum {string} */
            response: "accepted" | "declined" | "tentative";
        };
        FirmHandBack: {
            summary: components["schemas"]["FirmHandBackSummary"] | null;
            /** @description The services that did not answer */
            partial: ("work" | "conversation")[];
        };
        FirmHandBackSummary: {
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            /** Format: uuid */
            coverId: string | null;
            taskIds: string[];
            tasksDone: number;
            tasksOpen: number;
            triageItemIds: string[];
            threadIds: string[];
            itemsDone: number;
            itemsOpen: number;
        };
        PortalFeedbackPrompt: {
            pending: components["schemas"]["PortalFeedback"] | null;
            recent: components["schemas"]["PortalFeedback"] | null;
        };
        /** @description The firm's billing settings (billing-service `BillingSettings`); on a change fields left out keep their value */
        BillingSettings: {
            paymentTermDays?: number;
            /** @description New work of a client with an overdue invoice is paused until it is paid or credited */
            pauseOnOverdue?: boolean;
            /** @description Days past the due date before an unpaid invoice is overdue (and the pause starts) */
            overdueDays?: number;
            /** Format: int64 */
            firstInvoiceNumber?: number;
            readonly seriesStarted?: boolean;
            /** @description Days between a direct debit's pre-notification and the collection `[verify]` */
            debitNoticeDays?: number;
        };
        StatementMatchingSettings: {
            /**
             * Format: uuid
             * @description The client group under which the firm files its own bank statements; null: none is matched
             */
            ownClientId: string | null;
        };
        StatementImport: {
            /**
             * Format: uuid
             * @description The statement file in document-service
             */
            documentId: string;
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            format: "camt.053" | "mt940";
            transactionCount: number;
            /** @enum {string} */
            status: "pending" | "proposed";
            /** Format: date-time */
            receivedAt: string;
            /** Format: date-time */
            proposedAt?: string | null;
            /** @description Member id of whoever asked for the proposals */
            proposedBy?: string | null;
        };
        StatementImportList: {
            items: components["schemas"]["StatementImport"][];
        };
        /** @description One credit line of a statement and the invoice it may pay; only positions, amounts and dates of the line are kept */
        StatementMatch: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            documentId: string;
            statement: number;
            entry: number;
            amount: components["schemas"]["Money"];
            /** Format: date */
            bookedOn: string;
            /** @enum {string} */
            status: "proposed" | "ambiguous" | "confirmed" | "rejected";
            /**
             * @description What else besides the amount matched
             * @enum {string|null}
             */
            basis?: "number" | "client_name" | null;
            /**
             * Format: uuid
             * @description The proposed invoice, or the one confirmed; null while ambiguous
             */
            invoiceId?: string | null;
            /** @description The invoices with the same evidence (one for `proposed`) */
            candidates: string[];
            decidedBy?: string | null;
            /** Format: date-time */
            decidedAt?: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        StatementMatchList: {
            items: components["schemas"]["StatementMatch"][];
        };
        StatementMatchConfirm: {
            /**
             * Format: uuid
             * @description Required for an ambiguous match (one of its candidates)
             */
            invoiceId?: string;
        };
        /** @description A saved card or direct-debit mandate (AF40); display hints only */
        SavedMethod: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            kind: "card" | "direct_debit";
            /** @enum {string} */
            status: "pending" | "active" | "removed";
            /** @enum {string} */
            brand?: "visa" | "mastercard" | "amex" | "other";
            last4?: string;
            expMonth?: number;
            expYear?: number;
            mandateReference?: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            activatedAt?: string;
        };
        SavedMethodList: {
            items: components["schemas"]["SavedMethod"][];
            offered: ("card" | "direct_debit")[];
        };
        SavedMethodInput: {
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            kind: "card" | "direct_debit";
        };
        SavedMethodSetup: {
            method: components["schemas"]["SavedMethod"];
            /**
             * Format: uri
             * @description The payment provider's page
             */
            setupUrl: string;
        };
        ChargeInput: {
            /** Format: uuid */
            paymentMethodId: string;
        };
        PaymentAttempt: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            invoiceId: string;
            /** Format: uuid */
            paymentMethodId: string;
            /** @enum {string} */
            kind: "charge" | "collection";
            /** @enum {string} */
            status: "scheduled" | "pending" | "requires_action" | "succeeded" | "failed" | "cancelled";
            amount: components["schemas"]["Money"];
            /** Format: date */
            collectOn?: string;
            /** @enum {string} */
            failureReason?: "card_declined" | "insufficient_funds" | "expired_method" | "mandate_revoked" | "authentication_failed" | "provider_unavailable" | "method_removed" | "other";
            /**
             * Format: uri
             * @description OP14: the payment provider's page where the customer finishes the payment (3-D Secure). Present only while `requires_action` and only when it is an https address on a host of the BFF's allow list (`PAYMENT_ACTION_HOSTS`); otherwise left out and the status is still shown.
             */
            actionUrl?: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
        };
        PaymentAttemptList: {
            items: components["schemas"]["PaymentAttempt"][];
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
        FirmTemplateItem: {
            /** @description May hold {field} placeholders */
            text?: string;
            dueInDays?: number;
            /** @enum {string} */
            priority?: "normal" | "urgent";
        };
        FirmTemplateContent: {
            subject?: string;
            body?: string;
            title?: string;
            dueInDays?: number;
            items?: components["schemas"]["FirmTemplateItem"][];
        };
        FirmTemplateInput: {
            /** @enum {string} */
            kind: "task_list" | "checklist" | "message" | "request_list";
            name: string;
            content: components["schemas"]["FirmTemplateContent"];
        };
        FirmTemplateEdit: {
            name: string;
            content: components["schemas"]["FirmTemplateContent"];
        };
        FirmTemplatePreviewInput: {
            /** @enum {string} */
            kind: "task_list" | "checklist" | "message" | "request_list";
            content: components["schemas"]["FirmTemplateContent"];
            /** @description Values of client.name, entity.name, firm.name, sender.name */
            context?: {
                [key: string]: string;
            };
        };
        FirmTemplateUseInput: {
            version?: number;
            context?: {
                [key: string]: string;
            };
        };
        FirmTemplateVersion: {
            /** Format: uuid */
            templateId: string;
            version: number;
            name: string;
            content: components["schemas"]["FirmTemplateContent"];
            /** Format: date-time */
            createdAt: string;
            createdBy: string;
        };
        FirmTemplate: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "task_list" | "checklist" | "message" | "request_list";
            name: string;
            /** @enum {string} */
            status: "active" | "archived";
            version: number;
            content: components["schemas"]["FirmTemplateContent"];
            fields: string[];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            createdBy: string;
            /** @description Only on a single read, newest first */
            versions?: components["schemas"]["FirmTemplateVersion"][];
        };
        FirmTemplateList: {
            items: components["schemas"]["FirmTemplate"][];
        };
        FirmTemplateFields: {
            fields: {
                /** @example client.name */
                key: string;
                /** @enum {string} */
                source: "job" | "context";
            }[];
        };
        FirmTemplateUses: {
            items: {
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
            }[];
        };
        FirmRenderedTemplate: {
            kind: string;
            subject?: string;
            body?: string;
            /** @description Escaped for an HTML e-mail, line breaks as <br> */
            bodyHtml?: string;
            title?: string;
            items: string[];
            /** @description Fields without a value; they stay as written */
            missing: string[];
            /** @description Fields no template may use (a draft only) */
            unknown: string[];
        };
        FirmAppliedTemplate: {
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
        FirmDraftMailInput: {
            version?: number;
            context?: {
                [key: string]: string;
            };
            to: string[];
            cc?: string[];
            /** Format: uuid */
            mailboxId?: string;
        };
        /**
         * @description An amount with two places
         * @example 100.00
         */
        VatDecimal: string;
        /**
         * @description Amounts by the pack's column or cell number
         * @example {
         *       "11": "100.00",
         *       "12": "20.00"
         *     }
         */
        VatDecimalMap: {
            [key: string]: components["schemas"]["VatDecimal"];
        };
        VatText: {
            bg: string;
            en: string;
        };
        /** @description Something tax-engine wants said: an unconfirmed rule, a check it could not make, a question for a person */
        VatEngineNote: {
            key: string;
            text: components["schemas"]["VatText"];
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
        VatCreditCoefficient: {
            year: number;
            value: components["schemas"]["VatDecimal"];
            /** @description Set once the year is over; it wins over the running one */
            final?: boolean;
        };
        AccountingBranch: {
            number: number;
            name?: string | null;
            /** Format: date */
            from: string;
            /** Format: date */
            to?: string | null;
        };
        /** @description Who signs for the entity. The personal number is never kept */
        AccountingRepresentative: {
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
        AccountingPayrollFacts: {
            hasEmployees: boolean;
            activityCode?: string | null;
            /** Format: date */
            from: string;
            /** Format: date */
            to?: string | null;
        };
        AccountingCompanyYear: {
            year: number;
            netSales?: components["schemas"]["VatDecimal"] | null;
            assets?: components["schemas"]["VatDecimal"] | null;
            averageStaff?: number | null;
        };
        AccountingProfileData: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            vatRegistrations: components["schemas"]["VatRegistration"][];
            vatSettings: components["schemas"]["VatSettings"][];
            creditCoefficients: components["schemas"]["VatCreditCoefficient"][];
            branches: components["schemas"]["AccountingBranch"][];
            representatives: components["schemas"]["AccountingRepresentative"][];
            payroll: components["schemas"]["AccountingPayrollFacts"][];
            companyYears: components["schemas"]["AccountingCompanyYear"][];
            firstInactiveYear: number | null;
        };
        AccountingProfileCreate: {
            /** Format: uuid */
            entityId: string;
            vatRegistrations?: components["schemas"]["VatRegistration"][];
            vatSettings?: components["schemas"]["VatSettings"][];
            creditCoefficients?: components["schemas"]["VatCreditCoefficient"][];
            branches?: components["schemas"]["AccountingBranch"][];
            representatives?: components["schemas"]["AccountingRepresentative"][];
            payroll?: components["schemas"]["AccountingPayrollFacts"][];
            companyYears?: components["schemas"]["AccountingCompanyYear"][];
            firstInactiveYear?: number | null;
        };
        AccountingProfilePatch: {
            vatRegistrations?: components["schemas"]["VatRegistration"][];
            vatSettings?: components["schemas"]["VatSettings"][];
            creditCoefficients?: components["schemas"]["VatCreditCoefficient"][];
            branches?: components["schemas"]["AccountingBranch"][];
            representatives?: components["schemas"]["AccountingRepresentative"][];
            payroll?: components["schemas"]["AccountingPayrollFacts"][];
            companyYears?: components["schemas"]["AccountingCompanyYear"][];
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
            creditCoefficient?: components["schemas"]["VatDecimal"] | null;
            branches: components["schemas"]["AccountingBranch"][];
            representative?: components["schemas"]["AccountingRepresentative"] | null;
            payroll?: components["schemas"]["AccountingPayrollFacts"] | null;
            companyYear?: components["schemas"]["AccountingCompanyYear"] | null;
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
        VatMonthKey: string;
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
            period: components["schemas"]["VatMonthKey"];
            enteredCells: components["schemas"]["VatDecimalMap"];
            /** @description Null means the amount the previous month's close carried on */
            carriedCredit?: components["schemas"]["VatDecimal"] | null;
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
            period: components["schemas"]["VatMonthKey"];
        };
        VatPeriodPatch: {
            enteredCells?: components["schemas"]["VatDecimalMap"];
            carriedCredit?: components["schemas"]["VatDecimal"] | null;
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
            amounts: components["schemas"]["VatDecimalMap"];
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
            amounts?: components["schemas"]["VatDecimalMap"];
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
            amounts?: components["schemas"]["VatDecimalMap"];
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
            base: components["schemas"]["VatDecimal"];
            vat?: components["schemas"]["VatDecimal"] | null;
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
            amounts: components["schemas"]["VatDecimalMap"];
            acceptDuplicate?: boolean;
        };
        VatProposedRow: {
            fields: components["schemas"]["VatRowFields"];
            month?: components["schemas"]["VatMonthKey"] | null;
            reasons: components["schemas"]["VatText"][];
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
            personReasons: components["schemas"]["VatEngineNote"][];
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
            text: components["schemas"]["VatText"];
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
            declaredCells: components["schemas"]["VatDecimalMap"];
            findings: components["schemas"]["VatFinding"][];
            /** Format: date-time */
            createdAt: string;
        };
        VatReturnCell: {
            cell: string;
            name: components["schemas"]["VatText"];
            amount: components["schemas"]["VatDecimal"];
            /** @description A person gave it */
            entered: boolean;
            explanation: components["schemas"]["VatText"];
            verify: boolean;
        };
        VatLedgerTotals: {
            rows: number;
            columns: components["schemas"]["VatDecimalMap"];
        };
        VatViesLine: {
            number: number;
            partnerVatNumber: string;
            goods: components["schemas"]["VatDecimal"];
            triangular: components["schemas"]["VatDecimal"];
            services: components["schemas"]["VatDecimal"];
        };
        VatReturnOutcome: {
            outcome: string;
            payable: components["schemas"]["VatDecimal"];
            refundRequested: components["schemas"]["VatDecimal"];
            carriedBefore: components["schemas"]["VatDecimal"];
            carriedAfter: components["schemas"]["VatDecimal"];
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
            verify: components["schemas"]["VatEngineNote"][];
            notChecked: components["schemas"]["VatEngineNote"][];
        };
        /** @description One ledger; totals are the plain sums of the ready entries */
        VatLedgerSummary: {
            /** @description Entries by status */
            counts: {
                [key: string]: number;
            };
            duplicates: number;
            totals: components["schemas"]["VatDecimalMap"];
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
        /** @enum {string} */
        VatLedgerName: "SALES" | "PURCHASES";
        /** @description A code with its name */
        VatCode: {
            code: string;
            name: components["schemas"]["VatText"];
            verify: boolean;
        };
        VatColumn: {
            /** @description Printed column (`8а` has a Cyrillic letter) */
            column: string;
            /** @example 02-11 */
            field: string;
            name: components["schemas"]["VatText"];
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
            name: components["schemas"]["VatText"];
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
            name: components["schemas"]["VatText"];
            ledgers: components["schemas"]["VatLedgerName"][];
            until: string | null;
            verify: boolean;
        };
        VatCellLayout: {
            cell: string;
            field: string;
            name: components["schemas"]["VatText"];
            entered: boolean;
            explanation: components["schemas"]["VatText"];
            verify: boolean;
        };
        VatRate: {
            /** @description Percent */
            rate: string;
            name: components["schemas"]["VatText"];
            legalRef: string;
        };
        VatRule: {
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            text: components["schemas"]["VatText"];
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
            verify: components["schemas"]["VatEngineNote"][];
        };
        /** @description The last day to file the return of a month, from the rule pack */
        VatDue: {
            /**
             * Format: date
             * @description Moved to a working day when the pack has a calendar
             */
            date: string;
            /**
             * Format: date
             * @description The day the law names
             */
            statutory: string;
            /** @description The rule is not checked against the primary source yet */
            verify: boolean;
        };
        /** @description The last day of one month's return; `due` null when it is not known */
        VatMonthDue: {
            period: components["schemas"]["VatMonthKey"];
            due: components["schemas"]["VatDue"] | null;
        };
        VatMonthResult: {
            outcome: components["schemas"]["VatReturnOutcome"] | null;
            currency: string | null;
            missing: components["schemas"]["VatMissingItem"][];
            /** @description Findings that block filing */
            blockingFindings: number;
            warnings: number;
            /** @description Why there is no computed return */
            engineProblem: string | null;
        };
        VatMonthItem: {
            /** Format: uuid */
            id: string;
            period: components["schemas"]["VatMonthKey"];
            status: components["schemas"]["Status"];
            due: components["schemas"]["VatDue"] | null;
            /** @description How often it was closed */
            closes: number;
            result: components["schemas"]["VatMonthResult"] | null;
        };
        VatMonthList: {
            items: components["schemas"]["VatMonthItem"][];
            nextCursor: string | null;
        };
        VatFirmMonthRow: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** @description Null when practice-service did not answer */
            entityName: string | null;
            vatNumber: string | null;
            /**
             * Format: uuid
             * @description Null: nobody has opened the month
             */
            periodId: string | null;
            status: components["schemas"]["Status"] | null;
            /** @description Member id of who sent it to review */
            checkedBy: string | null;
        };
        VatFirmMonth: {
            period: components["schemas"]["VatMonthKey"];
            due: components["schemas"]["VatDue"] | null;
            items: components["schemas"]["VatFirmMonthRow"][];
            truncated: boolean;
        };
        VatPreviewRow: {
            /** @description Its number in the file */
            number: number;
            documentType: string;
            documentNumber: string;
            /** Format: date */
            documentDate: string | null;
            partnerId: string | null;
            partnerName: string | null;
            amounts: components["schemas"]["VatDecimalMap"];
            /** @description The same document is there already, or twice in the file: it would come in as a draft */
            alreadyThere: boolean;
        };
        VatPreviewSums: {
            /** @description Entries that count in the return */
            ready: number;
            totals: components["schemas"]["VatDecimalMap"];
        };
        VatPreviewLedger: {
            rowsInFile: number;
            alreadyThere: number;
            now: components["schemas"]["VatPreviewSums"];
            after: components["schemas"]["VatPreviewSums"];
            /** @description Those already there first, then in the order of the file */
            rows: components["schemas"]["VatPreviewRow"][];
        };
        VatImportPreview: {
            /** @description The month the package names */
            period: string | null;
            vatNumber: string | null;
            registrantName: string | null;
            currency: string;
            refusals: ("other_period" | "other_vat_number" | "not_vat_registered")[];
            sales: components["schemas"]["VatPreviewLedger"];
            purchases: components["schemas"]["VatPreviewLedger"];
            declaredCells: components["schemas"]["VatDecimalMap"];
            findings: components["schemas"]["VatFinding"][];
            comparedAll: boolean;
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
            basicPay: components["schemas"]["VatDecimal"];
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
            seniorityPercent?: components["schemas"]["VatDecimal"] | null;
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
            dailyPay: components["schemas"]["VatDecimal"] | null;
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
            dailyPay?: components["schemas"]["VatDecimal"] | null;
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
            dailyPay?: components["schemas"]["VatDecimal"] | null;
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
            amount: components["schemas"]["VatDecimal"];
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
            amount: components["schemas"]["VatDecimal"];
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
            amount?: components["schemas"]["VatDecimal"];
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
            month: components["schemas"]["VatMonthKey"];
            withheld: components["schemas"]["VatDecimal"];
            advance?: components["schemas"]["VatDecimal"] | null;
        };
        /** @description What one account of the tax authority is owed; the product never starts a payment */
        PayrollAccountSum: {
            /** @enum {string} */
            account: "social" | "pension_funds" | "health" | "tax";
            amount: components["schemas"]["VatDecimal"];
        };
        /** @description Sums over everyone of the amounts tax-engine computed */
        PayrollRunTotals: {
            people: number;
            gross: components["schemas"]["VatDecimal"];
            nonTaxable: components["schemas"]["VatDecimal"];
            employeeContributions: components["schemas"]["VatDecimal"];
            tax: components["schemas"]["VatDecimal"];
            deductions: components["schemas"]["VatDecimal"];
            net: components["schemas"]["VatDecimal"];
            employerContributions: components["schemas"]["VatDecimal"];
            employerCost: components["schemas"]["VatDecimal"];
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
            period: components["schemas"]["VatMonthKey"];
            /** @description The month the pay was paid in; the same month when left out */
            paidIn: components["schemas"]["VatMonthKey"] | null;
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
            period: components["schemas"]["VatMonthKey"];
        };
        /** @description JSON merge patch */
        PayrollRunPatch: {
            /** @description The month the pay was paid in; the same month when left out */
            paidIn?: components["schemas"]["VatMonthKey"] | null;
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
            amount: components["schemas"]["VatDecimal"];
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
            insurableElsewhere?: components["schemas"]["VatDecimal"] | null;
            garnishmentLimit?: components["schemas"]["VatDecimal"] | null;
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
            gross: components["schemas"]["VatDecimal"];
            employeeContributions: components["schemas"]["VatDecimal"];
            tax: components["schemas"]["VatDecimal"];
            net: components["schemas"]["VatDecimal"];
            employerCost: components["schemas"]["VatDecimal"];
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
            basicPay: components["schemas"]["VatDecimal"];
            workedDays: number;
        };
        PayrollAbsenceDays: {
            kind: string;
            /** @description Working days */
            days: number;
            continuation: boolean;
            insuredElsewhere: boolean;
            dailyPay: components["schemas"]["VatDecimal"] | null;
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
            name: components["schemas"]["VatText"];
            days: number | null;
            base: components["schemas"]["VatDecimal"] | null;
            percent: components["schemas"]["VatDecimal"] | null;
            amount: components["schemas"]["VatDecimal"];
            insurable: boolean;
            taxable: boolean;
            paid: boolean;
            explanation: components["schemas"]["VatText"] | null;
            legalRef: string | null;
        };
        PayrollContributionLine: {
            kind: string;
            name: components["schemas"]["VatText"];
            base: components["schemas"]["VatDecimal"];
            employerPercent: components["schemas"]["VatDecimal"];
            employeePercent: components["schemas"]["VatDecimal"];
            employer: components["schemas"]["VatDecimal"];
            employee: components["schemas"]["VatDecimal"];
            explanation: components["schemas"]["VatText"];
            legalRef: string | null;
        };
        PayrollInsurableIncome: {
            pay: components["schemas"]["VatDecimal"];
            floorFullMonth: components["schemas"]["VatDecimal"] | null;
            floor: components["schemas"]["VatDecimal"];
            cap: components["schemas"]["VatDecimal"];
            /** @description What earlier grounds left of the cap */
            capLeft: string;
            amount: components["schemas"]["VatDecimal"];
            reason: string;
        };
        PayrollIncomeTax: {
            taxable: components["schemas"]["VatDecimal"];
            contributions: components["schemas"]["VatDecimal"];
            relief: components["schemas"]["VatDecimal"];
            base: components["schemas"]["VatDecimal"];
            percent: components["schemas"]["VatDecimal"];
            amount: components["schemas"]["VatDecimal"];
            withheld: components["schemas"]["VatDecimal"];
            explanation: components["schemas"]["VatText"];
            legalRef: string | null;
        };
        PayrollPayTotals: {
            gross: components["schemas"]["VatDecimal"];
            nonTaxable: components["schemas"]["VatDecimal"];
            employeeContributions: components["schemas"]["VatDecimal"];
            tax: components["schemas"]["VatDecimal"];
            deductions: components["schemas"]["VatDecimal"];
            net: components["schemas"]["VatDecimal"];
            employerContributions: components["schemas"]["VatDecimal"];
            employerCost: components["schemas"]["VatDecimal"];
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
            text: components["schemas"]["VatText"];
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
            verify: components["schemas"]["VatEngineNote"][];
            notChecked: components["schemas"]["VatEngineNote"][];
        };
        /** @description A payment under a civil contract */
        PayrollComputedCivil: {
            pack: components["schemas"]["PayrollPackInfo"];
            income: components["schemas"]["VatDecimal"];
            expensePercent: components["schemas"]["VatDecimal"];
            expenses: components["schemas"]["VatDecimal"];
            base: components["schemas"]["VatDecimal"];
            insurance: string;
            insurable: components["schemas"]["VatDecimal"];
            contributions: components["schemas"]["PayrollContributionLine"][];
            tax: components["schemas"]["PayrollIncomeTax"];
            employeeContributions: components["schemas"]["VatDecimal"];
            payerContributions: components["schemas"]["VatDecimal"];
            paidOut: components["schemas"]["VatDecimal"];
            payerCost: components["schemas"]["VatDecimal"];
            verify: components["schemas"]["VatEngineNote"][];
            notChecked: components["schemas"]["VatEngineNote"][];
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
            period: components["schemas"]["VatMonthKey"];
            amounts: components["schemas"]["VatDecimalMap"];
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
            fileNote: components["schemas"]["VatText"];
            findings: components["schemas"]["PayrollFinding"][];
            verify: components["schemas"]["VatEngineNote"][];
            notChecked: components["schemas"]["VatEngineNote"][];
        };
        PayrollAccountChange: {
            account: string;
            filed: components["schemas"]["VatDecimal"];
            now: components["schemas"]["VatDecimal"];
            difference: components["schemas"]["VatDecimal"];
        };
        /** @description What follows a filed month that changed. Which column of declaration 6 takes the difference, and whether the term for a correction has passed, a person decides */
        PayrollCorrection: {
            /** @description The close that was filed */
            ofRevision: number;
            /** @description Only what must be sent: corrected (К), deleted (З) and new rows */
            declaration1: components["schemas"]["PayrollDeclaration1Row"][];
            accounts: components["schemas"]["PayrollAccountChange"][];
            findings: components["schemas"]["PayrollFinding"][];
            verify: components["schemas"]["VatEngineNote"][];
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
            verify: components["schemas"]["VatEngineNote"][];
            notChecked: components["schemas"]["VatEngineNote"][];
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
            cap: components["schemas"]["VatDecimal"];
            selfInsuredMinimum: components["schemas"]["VatDecimal"];
            minimumWage: components["schemas"]["VatDecimal"];
            minimumHourlyWage: components["schemas"]["VatDecimal"];
            foodVoucherTaxFree: components["schemas"]["VatDecimal"];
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
            name: components["schemas"]["VatText"];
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
            name: components["schemas"]["VatText"];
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
            name: components["schemas"]["VatText"];
            /** @description By first month, the values of groups 1 to 9; null where the table has none */
            values: {
                [key: string]: (string | null)[];
            };
        };
        /** @description An activity with its accident fund rate */
        PayrollActivity: {
            code: string;
            name: components["schemas"]["VatText"];
            /** @description Percent by first month */
            percents: {
                [key: string]: string;
            };
        };
        /** @description A code with its name */
        PayrollCode: {
            code: string;
            name: components["schemas"]["VatText"];
            legalRef: string | null;
            verify: boolean;
        };
        /** @description A field of a declaration */
        PayrollField: {
            field: string;
            name: components["schemas"]["VatText"];
        };
        /** @description A check */
        PayrollRule: {
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            text: components["schemas"]["VatText"];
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
            fileNote: components["schemas"]["VatText"];
            verify: components["schemas"]["VatEngineNote"][];
            notChecked: components["schemas"]["VatEngineNote"][];
        };
        /** @description One last day of a payroll month, from the rule pack */
        PayrollDueDate: {
            /** @enum {string} */
            rule: "declaration_1_monthly" | "declaration_6_monthly" | "contributions_payment_monthly" | "employment_tax_payment_monthly";
            title: components["schemas"]["VatText"];
            /**
             * Format: date
             * @description Moved to a working day when the pack has a calendar
             */
            date: string;
            /**
             * Format: date
             * @description The day the law names
             */
            statutory: string;
            legalRef: string | null;
            /** @description The rule is not checked against the primary source yet */
            verify: boolean;
        };
        PayrollMonthDue: {
            period: components["schemas"]["VatMonthKey"];
            items: components["schemas"]["PayrollDueDate"][];
        };
        /** @description What stands in the way of a month that is still being worked on */
        PayrollMonthState: {
            missing: components["schemas"]["PayrollMissingItem"][];
            /** @description Findings that block filing */
            blockingFindings: number;
            warnings: number;
            /** @description Something changed since the month was computed */
            stale: boolean;
        };
        PayrollMonthItem: {
            /** Format: uuid */
            id: string;
            period: components["schemas"]["VatMonthKey"];
            status: components["schemas"]["Status"];
            /** @description The first last day of the month */
            due: components["schemas"]["PayrollDueDate"] | null;
            /** @description How often it was closed */
            closes: number;
            currency: string | null;
            totals: components["schemas"]["PayrollRunTotals"] | null;
            state: components["schemas"]["PayrollMonthState"] | null;
        };
        PayrollMonthList: {
            items: components["schemas"]["PayrollMonthItem"][];
            nextCursor: string | null;
        };
        PayrollFirmMonthRow: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** @description Null when practice-service did not answer */
            entityName: string | null;
            /**
             * Format: uuid
             * @description Null: nobody has opened the month
             */
            runId: string | null;
            status: components["schemas"]["Status"] | null;
            /** @description Member id of who sent it to review */
            checkedBy: string | null;
            computed: boolean;
            /** @description The last computation has a finding that blocks filing */
            blocked: boolean;
        };
        PayrollFirmMonth: {
            period: components["schemas"]["VatMonthKey"];
            due: components["schemas"]["PayrollDueDate"][];
            items: components["schemas"]["PayrollFirmMonthRow"][];
            truncated: boolean;
        };
        PayrollComparedMonth: {
            /** Format: uuid */
            runId: string;
            period: components["schemas"]["VatMonthKey"];
            revision: number | null;
            currency: string;
            totals: components["schemas"]["PayrollRunTotals"];
        };
        /** @description One contract in both months; null where it is not in a month */
        PayrollComparedRow: {
            /** Format: uuid */
            ref: string;
            personName: string;
            contractNumber: string | null;
            before: components["schemas"]["PayslipSummary"] | null;
            now: components["schemas"]["PayslipSummary"] | null;
        };
        PayrollComparison: {
            now: components["schemas"]["PayrollComparedMonth"];
            before: components["schemas"]["PayrollComparedMonth"] | null;
            /** @description Employment contracts only; a payment under a civil contract belongs to one month */
            rows: components["schemas"]["PayrollComparedRow"][];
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
            debit?: components["schemas"]["VatDecimal"];
            credit?: components["schemas"]["VatDecimal"];
            /** @description An identifier of the partner; a name alone serves too */
            partnerId?: string | null;
            partnerName?: string | null;
            /** Format: date */
            dueOn?: string | null;
            note?: string | null;
            /** @description The other currency of the amount, only noted */
            currency?: string | null;
            currencyAmount?: components["schemas"]["VatDecimal"] | null;
        };
        BookJournalLine: {
            /** Format: uuid */
            accountId: string;
            /** @description The number of the account */
            accountCode: string;
            debit: components["schemas"]["VatDecimal"];
            credit: components["schemas"]["VatDecimal"];
            /** @description An identifier of the partner; a name alone serves too */
            partnerId: string | null;
            partnerName: string | null;
            /** Format: date */
            dueOn: string | null;
            note: string | null;
            /** @description The other currency of the amount, only noted */
            currency: string | null;
            currencyAmount: components["schemas"]["VatDecimal"] | null;
        };
        /** @description What a draft was made from, by which rule and why */
        JournalOrigin: {
            /** @description An id, a month or a year */
            ref: string;
            rule: string | null;
            ruleName: components["schemas"]["VatText"] | null;
            reasons: components["schemas"]["VatEngineNote"][];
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
            total: components["schemas"]["VatDecimal"];
            lines: components["schemas"]["BookJournalLine"][];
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
            name: components["schemas"]["VatText"];
            description: components["schemas"]["VatText"];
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
            month?: components["schemas"]["VatMonthKey"] | null;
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
            reason: components["schemas"]["VatEngineNote"];
        };
        /** @description `skipped` is said once: a retry with the same key answers with the drafts only */
        BookProposalResult: {
            entries: components["schemas"]["JournalEntry"][];
            skipped: components["schemas"]["BookProposalSkipped"][];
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
            amount: components["schemas"]["VatDecimal"];
            currency: string;
            /** @description The amount in the currency of the books, when it is another one */
            bookAmount: components["schemas"]["VatDecimal"] | null;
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
            amount: components["schemas"]["VatDecimal"];
            /** @description Null when the entry came from a posting rule */
            score: number | null;
            reasons: components["schemas"]["VatEngineNote"][];
            matchedBy: string;
            /** Format: date-time */
            matchedAt: string;
        };
        BankMovementView: {
            movement: components["schemas"]["BankMovement"];
            matches: components["schemas"]["BankMatch"][];
            /** @description Not covered yet, without a sign */
            left: components["schemas"]["VatDecimal"];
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
            amount: components["schemas"]["VatDecimal"];
            remaining: components["schemas"]["VatDecimal"];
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
            amount: components["schemas"]["VatDecimal"];
            score: number;
            reasons: components["schemas"]["VatEngineNote"][];
        };
        MatchSuggestionList: {
            items: components["schemas"]["MatchSuggestion"][];
        };
        BankMatchItem: {
            /** Format: uuid */
            entryId: string;
            lineNo: number;
            amount: components["schemas"]["VatDecimal"];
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
            from: components["schemas"]["VatMonthKey"];
            months: number;
            residual?: components["schemas"]["VatDecimal"];
        };
        /** @description For the corporate return */
        TaxPlan: {
            /** @description The rule pack's code of the category */
            category: string;
            value: components["schemas"]["VatDecimal"];
            /** @description Percent a year, as a person entered it */
            yearlyRate: components["schemas"]["VatDecimal"];
            from: components["schemas"]["VatMonthKey"];
            /** @description Depreciated for tax before the books were kept here */
            before?: components["schemas"]["VatDecimal"];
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
            cost: components["schemas"]["VatDecimal"];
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
            depreciatedBefore: components["schemas"]["VatDecimal"];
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
            cost: components["schemas"]["VatDecimal"];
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
            depreciatedBefore?: components["schemas"]["VatDecimal"];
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
            cost?: components["schemas"]["VatDecimal"];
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
            depreciatedBefore?: components["schemas"]["VatDecimal"];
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
            amount: components["schemas"]["VatDecimal"];
            accumulated: components["schemas"]["VatDecimal"];
            left: components["schemas"]["VatDecimal"];
            /** @description The rate is over the pack's highest for the category (tax plan) */
            aboveCap: boolean;
        };
        FixedAssetPlans: {
            accounting: components["schemas"]["PlanYear"][];
            tax: components["schemas"]["PlanYear"][];
            /** @description A usual month of the accounting plan */
            monthly: components["schemas"]["VatDecimal"];
            /** @description In the books, drafts too, with what was depreciated before */
            booked: components["schemas"]["VatDecimal"];
            carrying: components["schemas"]["VatDecimal"];
            notChecked: components["schemas"]["VatEngineNote"][];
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
            period: components["schemas"]["VatMonthKey"];
        };
        BookYearCreate: {
            /** Format: uuid */
            entityId: string;
            year: number;
        };
        BookYearPatch: {
            confirmed: ("confirm_inventory" | "confirm_balances" | "confirm_receivables" | "confirm_provisions" | "confirm_currency" | "confirm_cut_off" | "confirm_unpaid_fees" | "confirm_private_use" | "confirm_tax_plan" | "confirm_losses")[];
        };
        BookChecklistItem: {
            point: components["schemas"]["VatEngineNote"];
            count: number;
            /** @description The period cannot be checked while it is there */
            blocking: boolean;
        };
        /** @description An amount on the side it stands on; the other is zero */
        Sides: {
            debit: components["schemas"]["VatDecimal"];
            credit: components["schemas"]["VatDecimal"];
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
            from: components["schemas"]["VatMonthKey"];
            to: components["schemas"]["VatMonthKey"];
            currency: string;
            rows: components["schemas"]["TrialBalanceRow"][];
            opening: components["schemas"]["Sides"];
            turnover: components["schemas"]["Sides"];
            closing: components["schemas"]["Sides"];
            balanced: boolean;
        };
        BookPeriodView: {
            period: components["schemas"]["BookPeriod"];
            checklist: components["schemas"]["BookChecklistItem"][];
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
            debit: components["schemas"]["VatDecimal"];
            credit: components["schemas"]["VatDecimal"];
            /** @description Of the account after the line, debit less credit */
            balance: components["schemas"]["VatDecimal"];
        };
        AccountLedger: {
            /** Format: uuid */
            accountId: string;
            code: string;
            name: string;
            from: components["schemas"]["VatMonthKey"];
            to: components["schemas"]["VatMonthKey"];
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
            total: components["schemas"]["VatDecimal"];
            /** @description Sums by `AgeBand` */
            bands: {
                [key: string]: components["schemas"]["VatDecimal"];
            };
            items: components["schemas"]["OpenItem"][];
        };
        OpenItems: {
            /** Format: date */
            asOf: string;
            currency: string;
            receivable: components["schemas"]["VatDecimal"];
            payable: components["schemas"]["VatDecimal"];
            partners: components["schemas"]["PartnerItems"][];
        };
        TagAmount: {
            tag: components["schemas"]["BookAccountTag"];
            amount: components["schemas"]["VatDecimal"];
            /** @description The numbers of the accounts summed */
            accounts: string[];
        };
        YearDepreciation: {
            /** @description In the books */
            accounting: components["schemas"]["VatDecimal"];
            /** @description By the tax plans */
            tax: components["schemas"]["VatDecimal"];
            notChecked: components["schemas"]["VatEngineNote"][];
        };
        YearFigures: {
            year: number;
            currency: string;
            income: components["schemas"]["VatDecimal"];
            expense: components["schemas"]["VatDecimal"];
            result: components["schemas"]["VatDecimal"];
            /** @description Income and expense were carried to the account of the result */
            resultCarried: boolean;
            assets: components["schemas"]["VatDecimal"];
            liabilities: components["schemas"]["VatDecimal"];
            equity: components["schemas"]["VatDecimal"];
            tags: components["schemas"]["TagAmount"][];
            depreciation: components["schemas"]["YearDepreciation"];
            accounts: components["schemas"]["TrialBalanceRow"][];
        };
        BookStatementTake: {
            /** Format: uuid */
            entityId: string;
            /**
             * Format: uuid
             * @description An account with the role bank or cash
             */
            accountId: string;
            /**
             * Format: uuid
             * @description A reviewed firm file of kind `bank_statements`
             */
            fileId: string;
            /** @description Which bank account of the file, when it holds more than one */
            iban?: string;
        };
        BookStatementTaken: {
            created: number;
            /** @description Of the statement, in the books already */
            known: number;
            /** @description Entries of zero that were left out */
            withoutAmount: number;
        };
        BookChart: {
            items: components["schemas"]["BookAccount"][];
            truncated: boolean;
        };
        /** @description The VAT or the payroll month of the same company and period */
        BookSourceMonth: {
            /** Format: uuid */
            id: string;
            status: components["schemas"]["Status"];
        };
        BookDesk: {
            /** Format: uuid */
            entityId: string;
            period: components["schemas"]["VatMonthKey"];
            /** @description Null: nobody opened the month */
            month: components["schemas"]["BookPeriod"] | null;
            /** @description Null without a month and while it is closed */
            checklist: components["schemas"]["BookChecklistItem"][] | null;
            /** @description The trial balance of the month balances */
            balanced: boolean | null;
            vat: components["schemas"]["BookSourceMonth"] | null;
            payrollVisible: boolean;
            payroll: components["schemas"]["BookSourceMonth"] | null;
            drafts: number | null;
            /** @description Bank movements not dealt with in full */
            bankOpen: number | null;
        };
        BookFirmMonthRow: {
            /** Format: uuid */
            entityId: string;
            /** Format: uuid */
            clientId: string;
            /** @description Null when practice-service did not answer */
            entityName: string | null;
            /** @description The company has a chart of accounts */
            started: boolean;
            /**
             * Format: uuid
             * @description Null: nobody opened the month
             */
            monthId: string | null;
            status: components["schemas"]["Status"] | null;
            /** @description Member id of who sent it to review */
            checkedBy: string | null;
            drafts: number | null;
            bankOpen: number | null;
        };
        BookFirmMonth: {
            period: components["schemas"]["VatMonthKey"];
            items: components["schemas"]["BookFirmMonthRow"][];
            truncated: boolean;
        };
        BookAssetCategories: {
            year: number;
            known: boolean;
            packVersion: string | null;
            items: components["schemas"]["CorporateAssetCategoryView"][];
        };
        CorporateYear: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["CorporateYearData"];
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
        /** @description A tax adjustment by the code of the rule pack; `ref` is what the person calls it (never a persons name) */
        CorporateAdjustment: {
            code: string;
            /** @enum {string} */
            direction: "INCREASE" | "DECREASE";
            amount: components["schemas"]["Decimal"];
            ref?: string | null;
        };
        /**
         * @description An amount with two places
         * @example 100.00
         */
        Decimal: string;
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
        CorporateDonation: {
            kind: string;
            amount: components["schemas"]["Decimal"];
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
        /** @description Social expenses in kind; `personMonths` is people times months */
        CorporateSocialExpense: {
            kind: string;
            amount: components["schemas"]["Decimal"];
            personMonths?: number;
            ref?: string | null;
        };
        /** @description Interest that counts for thin capitalisation; the equity can be negative */
        CorporateInterest: {
            expense: components["schemas"]["Decimal"];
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
        /** @description The yearly figures of the statements. The separate ones are exempt or taxed in another way */
        CorporateStatements: {
            income: components["schemas"]["Decimal"];
            expenses: components["schemas"]["Decimal"];
            netSales?: components["schemas"]["Decimal"] | null;
            separateIncome?: components["schemas"]["Decimal"];
            separateExpenses?: components["schemas"]["Decimal"];
        };
        CorporateYearPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["CorporateYear"][];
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
        /** @description Everything the year's screen shows */
        CorporateYearView: {
            year: components["schemas"]["CorporateYear"];
            missing: components["schemas"]["CorporateMissingItem"][];
            result: components["schemas"]["CorporateResult"] | null;
            /** @description The close shown; null: the last computation */
            snapshotRevision: number | null;
        };
        /** @description `previous_year_open`: the year before is here and not closed. `opening_differs`: losses, open differences or assets are not those it was closed with */
        CorporateMissingItem: {
            /** @enum {string} */
            code: "statements" | "previous_year_open" | "opening_differs";
            count: number;
            blocking: boolean;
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
        BgEn: {
            bg: string;
            en: string;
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
        /** @description Something tax-engine wants said: an unconfirmed rule, a check it could not make, a question for a person */
        EngineNote: {
            key: string;
            text: components["schemas"]["BgEn"];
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
        /** @description A temporary difference over the year: opening + added - reversed = closing */
        CorporateDifference: {
            code: string;
            name: components["schemas"]["BgEn"];
            opening: components["schemas"]["Decimal"];
            added: components["schemas"]["Decimal"];
            reversed: components["schemas"]["Decimal"];
            closing: components["schemas"]["Decimal"];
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
        CorporateSnapshotList: {
            items: components["schemas"]["CorporateSnapshot"][];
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
        /** @description A close with what was entered and what it was computed to */
        CorporateSnapshotDetail: {
            snapshot: components["schemas"]["CorporateSnapshot"];
            inputs: components["schemas"]["CorporateInputs"];
            result: components["schemas"]["CorporateResult"];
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
        /** @description The lists the forms of company tax are drawn from (`GET .../corporate/layout`) */
        CorporateLayout: {
            basis: components["schemas"]["CorporateBasis"];
            fileAvailable: boolean;
            fileNote: components["schemas"]["BgEn"];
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
        /** @description An adjustment; `enter` is empty when the engine computes it */
        CorporateAdjustmentOption: {
            code: string;
            name: components["schemas"]["BgEn"];
            /** @enum {string} */
            kind: "PERMANENT" | "TEMPORARY" | "RECALCULATED" | "LOSS";
            enter: ("INCREASE" | "DECREASE")[];
            rowIncrease: string | null;
            rowDecrease: string | null;
            explanation: components["schemas"]["BgEn"];
            legalRef: string;
            verify: boolean;
        };
        /** @description An asset category: `percent`, or `minYears` when the rate follows the years of use */
        CorporateAssetCategoryView: {
            code: string;
            name: components["schemas"]["BgEn"];
            percent: string | null;
            minYears: number | null;
            options: components["schemas"]["CorporateAssetOptionView"][];
        };
        /** @description A higher rate of an asset category; `acquiredFrom` when only later assets have it */
        CorporateAssetOptionView: {
            code: string;
            name: components["schemas"]["BgEn"];
            percent: string;
            /** Format: date */
            acquiredFrom: string | null;
        };
        /** @description When a kind of instalments is owed: net sales of two years ago above `netSalesAbove` */
        CorporateInstalmentView: {
            /** @enum {string} */
            kind: "NONE" | "QUARTERLY" | "MONTHLY";
            name: components["schemas"]["BgEn"];
            netSalesAbove: string;
            legalRef: string;
        };
        /** @description Something a person picks in a form; `percent` is its rate, limit or flat share */
        CorporateOption: {
            code: string;
            name: components["schemas"]["BgEn"];
            percent: string | null;
            explanation: components["schemas"]["BgEn"] | null;
            legalRef: string | null;
        };
        /** @description What decides the advance instalments. `netSalesTwoYearsBefore`: of the year before the previous one. `foundedYear` and `reorganised`: a new company makes none unless it chose to (`voluntary`) or came from a reorganisation. `expectedProfit`: what the year now looks like, compared with `forecastProfit` */
        CorporateAdvancesInput: {
            entityKind: string;
            forecastProfit: components["schemas"]["Decimal"];
            netSalesTwoYearsBefore?: components["schemas"]["Decimal"] | null;
            foundedYear?: number | null;
            reorganised?: boolean;
            voluntary?: boolean;
            expectedProfit?: components["schemas"]["Decimal"] | null;
        };
        /** @description Advance instalments with their basis */
        CorporateAdvancesResult: {
            basis: components["schemas"]["CorporateBasis"];
            result: components["schemas"]["CorporateAdvancesComputed"];
        };
        /** @description The advance instalments of a year; `kind` is null when a fact is missing */
        CorporateAdvancesComputed: {
            kind: ("NONE" | "QUARTERLY" | "MONTHLY") | null;
            reason: components["schemas"]["BgEn"] | null;
            legalRef: string | null;
            taxPercent: string;
            forecastTax: components["schemas"]["Decimal"];
            total: components["schemas"]["Decimal"];
            declaration: components["schemas"]["CorporateDue"] | null;
            instalments: components["schemas"]["CorporateInstalment"][];
            review: components["schemas"]["CorporateForecastReview"] | null;
            findings: components["schemas"]["RuleFinding"][];
        };
        /** @description The forecast against the year as it now looks; `changeAdvised`: interest would be owed, so file the change until `changeBy` */
        CorporateForecastReview: {
            expectedProfit: components["schemas"]["Decimal"];
            expectedTax: components["schemas"]["Decimal"];
            declared: components["schemas"]["Decimal"];
            interestBase: components["schemas"]["Decimal"];
            changeAdvised: boolean;
            changeBy: components["schemas"]["CorporateDue"] | null;
        };
        /** @description One instalment */
        CorporateInstalment: {
            period: string;
            amount: components["schemas"]["Decimal"];
            due: components["schemas"]["CorporateDue"];
        };
        /** @description One broken rule of the company tax or the advance tax (TX13, TX23). Says where, never what: `ref` is the caller's id of an entry (or a period), `field` a field of the request. No amount and no name */
        RuleFinding: {
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            ref: string | null;
            field: string | null;
            text: components["schemas"]["BgEn"];
            legalRef: string | null;
        };
        /** @description Dividends and income of foreign persons (TX13) */
        CorporateWithholdingInput: {
            payments: components["schemas"]["CorporatePayment"][];
            distribution?: components["schemas"]["CorporateDistribution"] | null;
        };
        /** @description The facts a dividend depends on */
        CorporateDistribution: {
            distributableProfit: components["schemas"]["Decimal"];
            statementsAdopted: boolean;
            decisionMinuted: boolean;
        };
        /** @description One payment under the withholding tax. `date`: of the decision for a dividend, of the accrual for other income. `treatyPercent`: the rate of a tax treaty as the caller read it; `residenceProof`: the certificate is there. `yearTotal`: all income of the person from this payer in the year */
        CorporatePayment: {
            ref: string;
            kind: string;
            /** Format: date */
            date: string;
            amount: components["schemas"]["Decimal"];
            /** @description Percent as decimal text */
            treatyPercent?: string | null;
            residenceProof?: boolean;
            yearTotal?: components["schemas"]["Decimal"] | null;
        };
        /** @description Withholding tax with its basis */
        CorporateWithholdingResult: {
            basis: components["schemas"]["CorporateBasis"];
            result: components["schemas"]["CorporateWithholdingComputed"];
        };
        /** @description The withholding tax of the payments */
        CorporateWithholdingComputed: {
            payments: components["schemas"]["CorporatePaymentTax"][];
            periods: components["schemas"]["CorporateWithholdingPeriod"][];
            amount: components["schemas"]["Decimal"];
            tax: components["schemas"]["Decimal"];
            net: components["schemas"]["Decimal"];
            findings: components["schemas"]["RuleFinding"][];
            blocked: boolean;
        };
        /** @description One payment with its tax */
        CorporatePaymentTax: {
            ref: string;
            kind: string;
            name: components["schemas"]["BgEn"];
            period: string;
            amount: components["schemas"]["Decimal"];
            percent: string;
            treatyApplied: boolean;
            tax: components["schemas"]["Decimal"];
            net: components["schemas"]["Decimal"];
            explanation: components["schemas"]["BgEn"];
            legalRef: string;
        };
        /** @description What one quarter brings to declare and pay */
        CorporateWithholdingPeriod: {
            period: string;
            tax: components["schemas"]["Decimal"];
            due: components["schemas"]["CorporateDue"][];
        };
        /** @description Year ends for the size category and the audit test. `category`: the one of the first year when it is known */
        CorporateSizeInput: {
            entityKind: string;
            years: components["schemas"]["CorporateYearEnd"][];
            category?: string | null;
            publicInterest?: boolean;
            publicBenefit?: boolean;
            financingReceived?: components["schemas"]["Decimal"] | null;
        };
        /** @description The three figures of a year end */
        CorporateYearEnd: {
            year: number;
            assets: components["schemas"]["Decimal"];
            netSales: components["schemas"]["Decimal"];
            staff: number;
        };
        /** @description Size category and audit test with their basis */
        CorporateSizeResult: {
            basis: components["schemas"]["CorporateBasis"];
            result: components["schemas"]["CorporateSizeComputed"];
        };
        /** @description The size category and the audit test of an entity */
        CorporateSizeComputed: {
            category: string;
            name: components["schemas"]["BgEn"];
            nextYearCategory: string;
            prepares: components["schemas"]["BgEn"];
            publishes: components["schemas"]["BgEn"];
            years: components["schemas"]["CorporateSizeYear"][];
            audit: components["schemas"]["CorporateAudit"];
            legalRef: string;
            findings: components["schemas"]["RuleFinding"][];
        };
        /** @description Whether an audit is due for the tax year and which limits were passed */
        CorporateAudit: {
            required: boolean;
            passed: string[];
            explanation: components["schemas"]["BgEn"];
            legalRef: string;
        };
        /** @description A year end against the limits: `ownCategory` by its own figures, `category` after the rule of two years in a row */
        CorporateSizeYear: {
            year: number;
            ownCategory: string;
            category: string;
        };
    };
    responses: {
        /** @description Try again shortly: `audit_unavailable`, `practice_unavailable` or `engine_unavailable` (accounting-service, TX15) */
        AccountingUnavailable: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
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
         * @description TX21, files only: asks by name for what is in a paper with special data (`data.special`: health, offences). It takes
         *     the permission `client.special.read` and each opening is recorded; the content without it is 428
         *     `special_data_confirmation_required`. Ignored for any other record.
         */
        ShowSpecial: "special";
        /**
         * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
         *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
         */
        CsrfToken: string;
        /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
        AcceptLanguage: "bg" | "en";
        /** @description The record type (see the list in the API description) */
        Records: components["schemas"]["RecordType"];
        /** @description AF27: the entity chosen in the portal header (an `id` from `GET /api/portal/v1/entities`); narrows the answer, the services decide access */
        PortalEntityFilter: string;
        /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
        PortalClient: string;
        /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
        QuestionnaireYear: number;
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
        ImportId: string;
        /** @description The client group */
        JournalClient: string;
        /** @description One entity of the client group; without it, the client group's own mapping and imports */
        JournalEntity: string;
        /** @description The mapping `version` the caller last read, quoted (`"7"`); checked when given (stale 409 `record_changed`). */
        IfMatchOptional: string;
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmTriage: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
                /** @description Report name (insights-service owns the list; `satisfaction-by-member` and `satisfaction-by-client` are behind the flag `firm.feedback`) */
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmReportExport: {
        parameters: {
            query?: {
                from?: string;
                to?: string;
                client?: string;
                member?: string;
                delimiter?: "semicolon" | "comma";
                /** @description comma needs the semicolon delimiter */
                decimal?: "point" | "comma";
            };
            header?: never;
            path: {
                name: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The CSV */
            200: {
                headers: {
                    /** @description attachment; filename="report-<name>-<from>_<to>.csv" */
                    "Content-Disposition"?: string;
                    /** @description no-store */
                    "Cache-Control"?: string;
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
    firmBranding: {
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
                    "application/json": components["schemas"]["FirmBranding"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmSetBranding: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmBrandingUpdate"];
            };
        };
        responses: {
            /** @description The branding after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmBranding"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmSetBrandingLogo: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmBrandingLogoUpload"];
            };
        };
        responses: {
            /** @description The branding with the logo */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmBranding"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmDeleteBrandingLogo: {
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
                    "application/json": components["schemas"]["FirmBranding"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmCapacitySettings: {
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
                    "application/json": components["schemas"]["FirmCapacitySettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmSetDefaultCapacity: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmWeeklyHours"];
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
    firmSetMemberCapacity: {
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
                "application/json": components["schemas"]["FirmWeeklyHours"];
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
    firmPlannerWeek: {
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
                    "application/json": components["schemas"]["FirmPlannerWeek"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmPlannerMove: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmPlannerMove"];
            };
        };
        responses: {
            /** @description Moved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmPlannerMoveResult"];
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
    firmGenerateRecurringJobs: {
        parameters: {
            query?: {
                asOf?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description What was made */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmRecurringGenerateResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmServiceCatalogue: {
        parameters: {
            query?: {
                /** @description Only this group */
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
                    "application/json": components["schemas"]["FirmServiceCatalogue"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmCatalogueService: {
        parameters: {
            query?: {
                /** @description The country of the rule pack */
                country?: string;
            };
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
                    "application/json": components["schemas"]["FirmCatalogueServiceDetail"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmAddCatalogueServices: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmAddServicesRequest"];
            };
        };
        responses: {
            /** @description What each step made */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmAddServicesResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmServiceSuggestions: {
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
                    "application/json": components["schemas"]["FirmServiceSuggestions"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmStartWork: {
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
                "application/json": components["schemas"]["FirmStartWorkRequest"];
            };
        };
        responses: {
            /** @description The job made */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmStartedWork"];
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
    firmSendJobDocumentList: {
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
                "application/json": {
                    /**
                     * Format: date
                     * @description The day the documents are wanted by
                     */
                    due?: string;
                };
            };
        };
        responses: {
            /** @description The request sent */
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
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmGenerateDeadlines: {
        parameters: {
            query: {
                year: number;
                /** @description The country of the rule pack the titles come from */
                country?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description What was made and what is left to decide */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmDeadlineGeneration"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmDecideDeadline: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: uuid */
                    entityId: string;
                    ruleKey: string;
                    year: number;
                    notApplicable: boolean;
                };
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
    firmRegistrationTypes: {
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
                    "application/json": components["schemas"]["FirmRegistrationTypes"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmRegistrationFollowUps: {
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
                "application/json": {
                    keys?: string[];
                };
            };
        };
        responses: {
            /** @description The registration with `followUps` */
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
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmGetBooking: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmSetBooking: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    slotMinutes: number;
                    bufferMinutes: number;
                    horizonWeeks: number;
                    noticeHours: number;
                    cancelHours: number;
                };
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
    firmSetBookingHours: {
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
                "application/json": {
                    intervals: {
                        weekday: number;
                        startMinute: number;
                        endMinute: number;
                    }[];
                };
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
    firmTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmDiscardTimer: {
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
    firmStartTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": Record<string, unknown>;
            };
        };
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmPauseTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmResumeTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmStopTimer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": Record<string, unknown>;
            };
        };
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmTimeSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmSetTimeRounding: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": Record<string, unknown>;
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
    firmSetMemberRates: {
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
                "application/json": Record<string, unknown>;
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
    firmSetServiceRates: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                serviceKey: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": Record<string, unknown>;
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
    firmCalendar: {
        parameters: {
            query: {
                from: string;
                to: string;
                scope?: "firm" | "me";
                layers?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmCreateMeeting: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmMeetingBody"];
            };
        };
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmGetMeeting: {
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
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmChangeMeeting: {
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
                "application/json": components["schemas"]["FirmMeetingBody"];
            };
        };
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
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
    firmCancelMeeting: {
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
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmAnswerMeeting: {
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
                "application/json": components["schemas"]["FirmMeetingResponse"];
            };
        };
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmOnboarding: {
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
            404: components["responses"]["NotFound"];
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
    firmChatState: {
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
            /** @description The member's view of the chat */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatState"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmMarkChatRead: {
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
            /** @description The member's view of the chat after the marker moved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatState"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmFilingAuthority: {
        parameters: {
            query?: {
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
            /** @description The members who may file today */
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmClientRail: {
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
            /** @description The rail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientRail"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmClientQuestionnaire: {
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
            /** @description Progress and answers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestionnaireReview"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmPublicPageSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The page settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmPublicPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmUpdatePublicPageSettings: {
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
            /** @description `record_changed` (another version) or `slug_taken` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            428: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmIndividualProposal: {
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
                "application/json": {
                    /** @description The tax year the proposal is for */
                    year: number;
                };
            };
        };
        responses: {
            /** @description The draft proposal (a record envelope of type `proposal`) */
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
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmRequestItemAccept: {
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
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request (a record envelope of type `request`) */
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
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmRequestItemReject: {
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
                itemId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    code: "unreadable" | "wrong_document" | "wrong_year" | "incomplete" | "other";
                    note?: string;
                };
            };
        };
        responses: {
            /** @description The request (a record envelope of type `request`) */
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
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmRequestItemReopen: {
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
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request (a record envelope of type `request`) */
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
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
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
             *     same firm who may see the record's client (asked of practice-service). AF15: a client's chat that changed (a
             *     message from either side, a read marker that moved) is `chat.changed` with the thread id. AF56: a sign-up from the
             *     public page is `lead.changed` (the lead id); AF57: a saved answer of a firm's client is `questionnaire.changed`
             *     with the case id, or `client.changed` of the client when the event names it (`firmClientId`); AF58: a document
             *     line that changed state is `request.changed` (the request id). A comment line `:hb` is sent as a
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFirmRoles: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Roles, permission groups and which role holds which */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmRoleMatrix"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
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
    listFirmTemplates: {
        parameters: {
            query?: {
                /** @description task_list, checklist, message or request_list */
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
            /** @description The templates */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmTemplateList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createFirmTemplate: {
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
                "application/json": components["schemas"]["FirmTemplateInput"];
            };
        };
        responses: {
            /** @description The template at version 1 */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmTemplate"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listFirmTemplateFields: {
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
                    "application/json": components["schemas"]["FirmTemplateFields"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listFirmTemplateUses: {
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
            /** @description The uses */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmTemplateUses"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    seedFirmTemplates: {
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
        requestBody?: never;
        responses: {
            /** @description The templates made (none when the firm has them all) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmTemplateList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    previewFirmTemplate: {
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
                "application/json": components["schemas"]["FirmTemplatePreviewInput"];
            };
        };
        responses: {
            /** @description The filled draft, with `unknown` fields and `missing` values */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmRenderedTemplate"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFirmTemplate: {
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
            /** @description The template */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmTemplate"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    editFirmTemplate: {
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
                "application/json": components["schemas"]["FirmTemplateEdit"];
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
                    "application/json": components["schemas"]["FirmTemplate"];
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
    getFirmTemplateVersion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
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
                    "application/json": components["schemas"]["FirmTemplateVersion"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    archiveFirmTemplate: {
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
            /** @description The archived template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmTemplate"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    restoreFirmTemplate: {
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
            /** @description The active template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmTemplate"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    renderFirmTemplate: {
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
                "application/json": components["schemas"]["FirmTemplateUseInput"];
            };
        };
        responses: {
            /** @description The filled template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmRenderedTemplate"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    renderFirmTemplateForJob: {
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
                jobId: string;
                templateId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmTemplateUseInput"];
            };
        };
        responses: {
            /** @description The filled template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmRenderedTemplate"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    draftFirmTemplateMail: {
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
                jobId: string;
                templateId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmDraftMailInput"];
            };
        };
        responses: {
            /** @description The draft e-mail (the conversation-service record envelope) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: unknown;
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    applyFirmTemplateToJob: {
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
                jobId: string;
                templateId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmTemplateUseInput"];
            };
        };
        responses: {
            /** @description What was made */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmAppliedTemplate"];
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
    runTriageCommand: {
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
                command: "assign" | "wait" | "snooze" | "done" | "file" | "priority" | "to-task";
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    [key: string]: unknown;
                };
            };
        };
        responses: {
            /** @description The triage item after the command */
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
    runThreadCommand: {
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
                command: "read" | "unread";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The thread after the command */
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
        };
    };
    getInboxSettings: {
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
                    "application/json": components["schemas"]["InboxSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    putInboxSettings: {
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
                "application/json": components["schemas"]["InboxSettings"];
            };
        };
        responses: {
            /** @description The settings after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InboxSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFirmMailSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The settings and the DNS records of the custom domain */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmMailSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    putFirmMailSettings: {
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
                "application/json": components["schemas"]["FirmMailSettingsInput"];
            };
        };
        responses: {
            /** @description The settings after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmMailSettings"];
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
    verifyFirmMailDomain: {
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
        requestBody?: never;
        responses: {
            /** @description The settings with the check's result (`verified` or `failed`) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmMailSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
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
                /** @description Files: the folder kind (sales_invoices, bank_statements, ...); registrations: a key of `/registration-types` */
                kind?: string;
                /** @description Files: the bin instead of the folders */
                deleted?: "true" | "false";
                /** @description Triage items: only those past the firm's first-reply time (AF37); threads: only open threads the client has waited on past it (AF13, flag firm.thread_states) */
                overdue?: "true";
                /** @description Threads (AF13, flag firm.thread_states): us = the client wrote last, client = the firm did */
                waiting?: "us" | "client";
                /** @description Messages: only those of this conversation thread (AF13) */
                thread?: string;
                /** @description Threads (AF13, flag firm.thread_states): only those with a message the caller has not read */
                unread?: "true";
                /** @description Time entries and timesheets: the ISO week */
                week?: string;
                /** @description Time entries and timesheets: the member */
                member?: string;
                /** @description Invoices: the period (YYYY-MM); files: a month (YYYY-MM) or a year (YYYY) */
                period?: string;
                /** @description Files (AF11): new, processed or archived; without it the archive is left out */
                docStatus?: "new" | "processed" | "archived";
                /** @description Files (AF11): where the file came from */
                source?: "upload" | "portal" | "email" | "scan" | "nra" | "bank";
                /** @description Files (AF11): only those new since the member's last visit of the client (needs `client`) */
                new?: "true";
                /** @description Jobs, tasks and triage items (AF05): what the system gave to the cover of this away member (account id, `data.coveredFor`) */
                coveredFor?: string;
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getRecord: {
        parameters: {
            query?: {
                /**
                 * @description TX21, files only: asks by name for what is in a paper with special data (`data.special`: health, offences). It takes
                 *     the permission `client.special.read` and each opening is recorded; the content without it is 428
                 *     `special_data_confirmation_required`. Ignored for any other record.
                 */
                show?: components["parameters"]["ShowSpecial"];
            };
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
    listFirmDocumentTypes: {
        parameters: {
            query?: never;
            header?: {
                "If-None-Match"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The registry */
            200: {
                headers: {
                    /** @description Country and version of the registry */
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentTypesPage"];
                };
            };
            /** @description Not changed since the `If-None-Match` version */
            304: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    listFirmSortQueue: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                year?: number;
                limit?: number;
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of files to sort */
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
    sortFirmFile: {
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
                "application/json": {
                    /** @enum {string} */
                    kind: "sales_invoices" | "purchase_invoices" | "bank_statements" | "payroll" | "contracts" | "nra_letters" | "filings" | "other";
                    /** @description TX21: also what the document is, a key of `GET /document-types`; 422 `unknown_doc_type` */
                    docType?: string;
                    learn?: {
                        text: string;
                        weight?: number;
                    };
                };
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
                    "application/json": components["schemas"]["RecordEnvelope"];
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
    markFirmFilesVisited: {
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
                "application/json": {
                    /** Format: uuid */
                    clientId: string;
                    /** Format: uuid */
                    entityId?: string;
                };
            };
        };
        responses: {
            /** @description The new marker */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    restoreFirmFile: {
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    markFirmFileConfidential: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The record `version` the caller last read, quoted (`"7"`); passed on to the service */
                "If-Match"?: components["parameters"]["OptionalIfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FileConfidentialInput"];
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
    unmarkFirmFileConfidential: {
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
            /** @description The file, no longer confidential */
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
    listFirmFileVersions: {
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
            /** @description The versions */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createFirmFileVersion: {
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
                "application/json": {
                    name?: string;
                    contentType: string;
                    size: number;
                };
            };
        };
        responses: {
            /** @description The version number and where to PUT the bytes */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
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
    completeFirmFileVersion: {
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
                number: number;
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
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    downloadFirmFile: {
        parameters: {
            query?: {
                /**
                 * @description TX21, files only: asks by name for what is in a paper with special data (`data.special`: health, offences). It takes
                 *     the permission `client.special.read` and each opening is recorded; the content without it is 428
                 *     `special_data_confirmation_required`. Ignored for any other record.
                 */
                show?: components["parameters"]["ShowSpecial"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The original */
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
    downloadFirmFileVersion: {
        parameters: {
            query?: {
                /**
                 * @description TX21, files only: asks by name for what is in a paper with special data (`data.special`: health, offences). It takes
                 *     the permission `client.special.read` and each opening is recorded; the content without it is 428
                 *     `special_data_confirmation_required`. Ignored for any other record.
                 */
                show?: components["parameters"]["ShowSpecial"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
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
    getFirmFileStatement: {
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
    exportFirmFileStatement: {
        parameters: {
            query?: {
                delimiter?: "comma" | "semicolon";
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The CSV file (attachment) */
            200: {
                headers: {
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
    exportFirmFilesIndex: {
        parameters: {
            query: {
                client: string;
                entity?: string;
                year?: number;
                delimiter?: "comma" | "semicolon";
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
    checkFirmSaftReadiness: {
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
    getFirmAccountMapping: {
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
    putFirmAccountMapping: {
        parameters: {
            query: {
                /** @description The client group */
                client: components["parameters"]["JournalClient"];
                /** @description One entity of the client group; without it, the client group's own mapping and imports */
                entity?: components["parameters"]["JournalEntity"];
            };
            header?: {
                /** @description The mapping `version` the caller last read, quoted (`"7"`); checked when given (stale 409 `record_changed`). */
                "If-Match"?: components["parameters"]["IfMatchOptional"];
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
    listFirmJournalImports: {
        parameters: {
            query: {
                /** @description The client group */
                client: components["parameters"]["JournalClient"];
                /** @description One entity of the client group; without it, the client group's own mapping and imports */
                entity?: components["parameters"]["JournalEntity"];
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
    previewFirmJournalImport: {
        parameters: {
            query: {
                /** @description The client group */
                client: components["parameters"]["JournalClient"];
                /** @description One entity of the client group; without it, the client group's own mapping and imports */
                entity?: components["parameters"]["JournalEntity"];
            };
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
    getFirmJournalImport: {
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
    deleteFirmJournalImport: {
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
    listFirmJournalImportLines: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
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
    confirmFirmJournalImport: {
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
    addAmlDocument: {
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
                "application/json": components["schemas"]["AmlDocumentInput"];
            };
        };
        responses: {
            /** @description The AML file with the reference added */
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
    removeAmlDocument: {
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
                documentId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The AML file without the reference */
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
            /**
             * @description `reminder_rate_limited`: the client was reminded too recently (`reason: interval`) or too often
             *     (`reason: cap`). Passed on from billing-service unchanged; the limits are its configuration, so a client
             *     never prints them. `nextAllowedAt` says when a reminder may go out again.
             */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ReminderRateLimitedProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    remindRequest: {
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
    getFirmBillingSettings: {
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
                    "application/json": components["schemas"]["BillingSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setFirmBillingSettings: {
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
                "application/json": components["schemas"]["BillingSettings"];
            };
        };
        responses: {
            /** @description The settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BillingSettings"];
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
    getFirmStatementMatchingSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatchingSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setFirmStatementMatchingSettings: {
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
                "application/json": components["schemas"]["StatementMatchingSettings"];
            };
        };
        responses: {
            /** @description The answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatchingSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listFirmStatementImports: {
        parameters: {
            query?: {
                status?: "pending" | "proposed";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementImportList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    proposeFirmStatementMatches: {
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
            /** @description The answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatchList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listFirmStatementMatches: {
        parameters: {
            query: {
                /** @description The statement file */
                document: string;
                status?: "proposed" | "ambiguous" | "confirmed" | "rejected";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatchList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    confirmFirmStatementMatch: {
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
        requestBody?: {
            content: {
                "application/json": components["schemas"]["StatementMatchConfirm"];
            };
        };
        responses: {
            /** @description The answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatch"];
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
    rejectFirmStatementMatch: {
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
            /** @description The answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatch"];
                };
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
    getNotificationControls: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The controls */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationControls"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setNotificationUrgentOnly: {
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
                "application/json": {
                    enabled: boolean;
                };
            };
        };
        responses: {
            /** @description The controls after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationControls"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    muteNotificationSource: {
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
                "application/json": components["schemas"]["NotificationMuteRequest"];
            };
        };
        responses: {
            /** @description The controls after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationControls"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    unmuteNotificationSource: {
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
                kind: "client" | "thread";
                sourceId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Ended */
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
    getNotificationFirmDefaults: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The firm's defaults, one row per catalogue key and channel */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationFirmDefaults"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateNotificationFirmDefaults: {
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
                "application/json": components["schemas"]["NotificationFirmDefaultsUpdate"];
            };
        };
        responses: {
            /** @description The defaults after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationFirmDefaults"];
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
                /** @description AF28: only the records about this client group (who opened which client) */
                clientId?: string;
                /** @description AF04: only this acting party (a member's account id) */
                actorId?: string;
                /** @description AF04: only this permission (catalogue key) */
                permission?: string;
                /** @description AF04: only allows or only refusals */
                result?: "allow" | "deny";
                /** @description AF04: decided at or after this instant */
                from?: string;
                /** @description AF04: decided before this instant */
                to?: string;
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
    firmClientExports: {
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
            /** @description The exports */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["ClientExport"][];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmClientExportStart: {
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
        requestBody?: {
            content: {
                "application/json": {
                    /**
                     * @default export
                     * @enum {string}
                     */
                    purpose?: "export" | "handover";
                };
            };
        };
        responses: {
            /** @description Collected; the zip is being built */
            202: {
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
            422: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmClientExportLink: {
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
            /** @description The signed link */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uri */
                        url: string;
                        expiresInSeconds: number;
                        /** Format: date-time */
                        expiresAt: string;
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmExports: {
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
                    "application/json": {
                        items: components["schemas"]["FirmExport"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmExportStart: {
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
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmExport: {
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
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmExportLink: {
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
            /** @description The signed link */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uri */
                        url: string;
                        expiresInSeconds: number;
                        /** Format: date-time */
                        expiresAt: string;
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmClientOffboarding: {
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
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientOffboarding"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmClientRetention: {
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
            /** @description The entities and their settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientRetention"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmPutEntityRetention: {
        parameters: {
            query?: never;
            header?: {
                /** @description The setting `version` last read, quoted */
                "If-Match"?: string;
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["RecordId"];
                entityId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EntityRetentionPut"];
            };
        };
        responses: {
            /** @description The setting */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EntityRetentionSetting"];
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
    firmEntityErasures: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
                entityId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The runs */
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
    firmEntityErasure: {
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
                entityId: string;
            };
            cookie?: never;
        };
        requestBody?: {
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
    firmHandBack: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The summary, or null */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmHandBack"];
                };
            };
            401: components["responses"]["Problem"];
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
    firmWorkflows: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The kinds and the rules */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkflowsView"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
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
    firmGetProposalFeeLetter: {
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
                    "application/json": components["schemas"]["FirmFeeLetter"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmChangeProposalFees: {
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
                "application/json": components["schemas"]["FirmFeeChangeRequest"];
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
                    "application/json": components["schemas"]["RecordEnvelope"];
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalHome: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF27: the entity chosen in the portal header (an `id` from `GET /api/portal/v1/entities`); narrows the answer, the services decide access */
                entity?: components["parameters"]["PortalEntityFilter"];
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalQuestionnaireStart: {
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
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    year: number;
                    country?: string;
                };
            };
        };
        responses: {
            /** @description The case she already has for the firm and year */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnCase"];
                };
            };
            /** @description The new case */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnCase"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description `grant_required` or `jurisdiction_not_open` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            /** @description `keys_unavailable`, `grants_unavailable`, `engine_unavailable` or `audit_unavailable` */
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
    portalQuestionnaireProgress: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
            };
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["QuestionnaireProgress"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalQuestionnaireInterview: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
                /** @description Question key to revisit; a value that is not a plausible key is dropped */
                at?: string;
            };
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["PortalInterview"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalQuestionnaireAnswer: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
            };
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
                key: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The answer; its JSON type follows the question type (money as a decimal string) */
                    value: unknown;
                };
            };
        };
        responses: {
            /** @description Case with its new version, the next step and stored answers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalInterview"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description `answers_locked` (with `reason`) or `case_changed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["AnswersLockedProblem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalQuestionnaireReview: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The review */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestionnaireReview"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalQuestionnaireSubmit: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
            };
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
        requestBody?: never;
        responses: {
            /** @description Sent to the firm */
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
            /** @description `case_not_complete` or `answers_locked` (with `reason`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["AnswersLockedProblem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalJourney: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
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
            /** @description The journey */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalJourney"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    portalListPoas: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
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
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalNewsConsent: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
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
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalDecideNewsConsent: {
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
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    decision: "given" | "withdrawn";
                };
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
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalSentNotifications: {
        parameters: {
            query?: {
                limit?: number;
                before?: string;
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
            /** @description The sent notices */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalSentNotices"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
        };
    };
    portalMarkNoticeRead: {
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
            502: components["responses"]["Problem"];
        };
    };
    portalNoticeCatalogue: {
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
            /** @description The keys */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalNoticeCatalogue"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
        };
    };
    portalReturnDocuments: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The return's requests */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnDocuments"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
        };
    };
    portalRequestItemDontHave: {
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
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    note?: string;
                };
            };
        };
        responses: {
            /** @description The request after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRequestItemLater: {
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
                itemId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: date */
                    until: string;
                };
            };
        };
        responses: {
            /** @description The request after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRequestItemReopen: {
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
                itemId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRequestItemAsk: {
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
                itemId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    body: string;
                };
            };
        };
        responses: {
            /** @description The chat message (a record envelope of type `message`) */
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
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalReturn: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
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
            /** @description The return */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnView"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalApproveReturn: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
            };
            header?: {
                /** @description The record `version` the caller last read, quoted (`"7"`); passed on to the service */
                "If-Match"?: components["parameters"]["OptionalIfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The case, approved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalReturnCase"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description `case_changed` or `illegal_transition` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalReturnQuestion: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
            };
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
                "application/json": {
                    body: string;
                };
            };
        };
        responses: {
            /** @description The chat message (a record envelope of type `message`) */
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
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalReturnPaid: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF57: the tax year of her questionnaire; absent, her newest one for this firm and client group */
                year?: components["parameters"]["QuestionnaireYear"];
            };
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
                "application/json": {
                    /** Format: date */
                    paidOn: string;
                };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalBranding: {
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
                    "application/json": components["schemas"]["PortalBranding"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            502: components["responses"]["Problem"];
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRequests: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
            };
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
                    "application/json": {
                        items: {
                            [key: string]: unknown;
                        }[];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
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
    portalListProposals: {
        parameters: {
            query?: {
                client?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The proposals, newest first (never drafts) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalProposalPage"];
                };
            };
            400: components["responses"]["Problem"];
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
            /** @description The proposal with its letter, lines, content hash and whether it can still be answered */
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
                    "application/json": components["schemas"]["FirmFeeLetter"];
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
            query?: {
                client?: string;
            };
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["FirmFeeLetterPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalAcceptProposal: {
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
                "application/json": {
                    consent: boolean;
                    signerName: string;
                    contentHash: string;
                };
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
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalDeclineProposal: {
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
                "application/json": {
                    reason: string;
                };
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
            409: components["responses"]["Conflict"];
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
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description She ticked that she gives the power of attorney
                     * @constant
                     */
                    consent: true;
                    /** @description The name typed as the signature */
                    signerName: string;
                    /** @description The `contentHash` she read */
                    contentHash: string;
                };
            };
        };
        responses: {
            /** @description The signed power of attorney */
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
            /** @description `content_changed` (the text changed since she read it) or `transition_not_allowed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalBookingSlots: {
        parameters: {
            query?: {
                /** @description The client group; optional for a contact with one */
                client?: string;
                from?: string;
                to?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListBookings: {
        parameters: {
            query?: {
                /** @description The client group; optional for a contact with one */
                client?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalBook: {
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
                "application/json": {
                    /** Format: uuid */
                    client?: string;
                    memberId: string;
                    /** Format: date-time */
                    start: string;
                    topic?: string;
                };
            };
        };
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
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
    portalRescheduleBooking: {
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
                "application/json": {
                    memberId: string;
                    /** Format: date-time */
                    start: string;
                };
            };
        };
        responses: {
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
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
    portalCancelBooking: {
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
            /** @description As work-service answers (contracts/openapi/work.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF27: the entity chosen in the portal header (an `id` from `GET /api/portal/v1/entities`); narrows the answer, the services decide access */
                entity?: components["parameters"]["PortalEntityFilter"];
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
            404: components["responses"]["NotFound"];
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
    portalChargeInvoice: {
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
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChargeInput"];
            };
        };
        responses: {
            /** @description The attempt, waiting for the provider's outcome or the customer's step */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentAttempt"];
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
    portalListPaymentAttempts: {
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
            /** @description The attempts, newest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentAttemptList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListPaymentMethods: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The methods */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SavedMethodList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalSavePaymentMethod: {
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
                "application/json": components["schemas"]["SavedMethodInput"];
            };
        };
        responses: {
            /** @description The pending method and the provider's page */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SavedMethodSetup"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRemovePaymentMethod: {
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalChatState: {
        parameters: {
            query?: {
                /** @description Client group (required when the contact has several) */
                client?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The contact's view of the chat */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatState"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalMarkChatRead: {
        parameters: {
            query?: {
                /** @description Client group (required when the contact has several) */
                client?: string;
            };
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
        requestBody?: never;
        responses: {
            /** @description The contact's view of the chat after the marker moved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatState"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalEvents: {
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
             * @description `text/event-stream`. Each event is `id: <id>` and `data: {"type":"chat.changed","id":"<thread id>"}`: the chat of
             *     one of the contact's client groups changed (a message from either side, or the firm read it); the app re-reads the
             *     chat and its state. Never content. A comment line `:hb` every 25 s; the stream ends when the access token expires
             *     and the app reconnects with `Last-Event-ID`.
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
            404: components["responses"]["NotFound"];
        };
    };
    portalAway: {
        parameters: {
            query?: {
                /** @description Client group (required when the contact has several) */
                client?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The notice */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalAway"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalFeedbackPrompt: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The prompt */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalFeedbackPrompt"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRateFeedback: {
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
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PortalFeedbackRequest"];
            };
        };
        responses: {
            /** @description The request with its answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortalFeedback"];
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
    portalListDocuments: {
        parameters: {
            query?: {
                /** @description The client group (`clientId` of an entity from `GET /api/portal/v1/entities`); needed only when the contact has more than one in this firm */
                client?: components["parameters"]["PortalClient"];
                /** @description AF27: the entity chosen in the portal header (an `id` from `GET /api/portal/v1/entities`); narrows the answer, the services decide access */
                entity?: components["parameters"]["PortalEntityFilter"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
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
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    firmListAccountingProfiles: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreateAccountingProfile: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetAccountingProfile: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdateAccountingProfile: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionAccountingProfile: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListAccountingProfileHistory: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetAccountingProfileOnDay: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetAccountingSettings: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmChangeAccountingSettings: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListVatPeriods: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmOpenVatPeriod: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetVatPeriod: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteVatPeriod: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdateVatPeriod: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionVatPeriod: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListVatPeriodHistory: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetVatMonthView: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmBulkVatEntries: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmPostVatDocument: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmImportVatFiles: {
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
            413: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListVatSnapshots: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetVatSnapshotFile: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListVatEntries: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreateVatEntry: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetVatEntry: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteVatEntry: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdateVatEntry: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionVatEntry: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListVatEntryHistory: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetVatDue: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                period: components["schemas"]["VatMonthKey"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The day */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatMonthDue"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    firmGetVatLayout: {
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
            /** @description The layout */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatLayout"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
        };
    };
    firmListVatMonths: {
        parameters: {
            query: {
                /** @description Entity id of practice-service */
                entity: string;
                limit?: number;
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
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
            /** @description One page of months */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatMonthList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetVatFirmMonth: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                period: components["schemas"]["VatMonthKey"];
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
                    "application/json": components["schemas"]["VatFirmMonth"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmPreviewVatImport: {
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
                "application/json": components["schemas"]["VatImportRequest"];
            };
        };
        responses: {
            /** @description The preview */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatImportPreview"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            413: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollLayout: {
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
            /** @description The layout */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollLayout"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
        };
    };
    firmGetPayrollDue: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                period: components["schemas"]["VatMonthKey"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The days */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollMonthDue"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    firmListPayrollMonths: {
        parameters: {
            query: {
                /** @description Entity id of practice-service */
                entity: string;
                limit?: number;
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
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
            /** @description One page of months */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollMonthList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollFirmMonth: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                period: components["schemas"]["VatMonthKey"];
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
                    "application/json": components["schemas"]["PayrollFirmMonth"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmComparePayrollRun: {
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
            /** @description The two months */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PayrollComparison"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollPeople: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreatePayrollPerson: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollPerson: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeletePayrollPerson: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdatePayrollPerson: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionPayrollPerson: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollPersonHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollContracts: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                /** @description Person id */
                person?: string;
                /** @description Only what touches this month, `YYYY-MM` */
                month?: components["schemas"]["VatMonthKey"];
                status?: "recorded";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreatePayrollContract: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollContract: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeletePayrollContract: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdatePayrollContract: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmAmendPayrollContract: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollContractHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollAbsences: {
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
                month?: components["schemas"]["VatMonthKey"];
                status?: "recorded";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreatePayrollAbsence: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollAbsence: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeletePayrollAbsence: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdatePayrollAbsence: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollAbsenceHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollCivilPayments: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                /** @description Entity id of practice-service */
                entity?: string;
                /** @description Person id */
                person?: string;
                /** @description Only what touches this month, `YYYY-MM` */
                month?: components["schemas"]["VatMonthKey"];
                status?: "recorded";
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreatePayrollCivilPayment: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollCivilPayment: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeletePayrollCivilPayment: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdatePayrollCivilPayment: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollCivilPaymentHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollRuns: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmOpenPayrollRun: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollRun: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeletePayrollRun: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdatePayrollRun: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionPayrollRun: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollRunHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollRunView: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmComputePayrollRun: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollInputs: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmPutPayrollInput: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayslips: {
        parameters: {
            query?: {
                /** @description The close to read; without it a closed month's last close, else the last computation */
                revision?: number;
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayslip: {
        parameters: {
            query?: {
                /** @description The close to read; without it a closed month's last close, else the last computation */
                revision?: number;
            };
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetPayrollDeclarations: {
        parameters: {
            query?: {
                /** @description The close to read; without it a closed month's last close, else the last computation */
                revision?: number;
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPayrollSnapshots: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListCorporateYears: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmOpenCorporateYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetCorporateYear: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteCorporateYear: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdateCorporateYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionCorporateYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListCorporateYearHistory: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetCorporateYearView: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmComputeCorporateYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCarryCorporateYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListCorporateSnapshots: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetCorporateSnapshot: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetCorporateLayout: {
        parameters: {
            query: {
                /** @description The tax year */
                year: number;
            };
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["CorporateLayout"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
        };
    };
    firmComputeCorporateAdvances: {
        parameters: {
            query: {
                /** @description The tax year */
                year: number;
            };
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
                "application/json": components["schemas"]["CorporateAdvancesInput"];
            };
        };
        responses: {
            /** @description The answer */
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
            404: components["responses"]["NotFound"];
        };
    };
    firmComputeCorporateWithholding: {
        parameters: {
            query: {
                /** @description The tax year */
                year: number;
            };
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
                "application/json": components["schemas"]["CorporateWithholdingInput"];
            };
        };
        responses: {
            /** @description The answer */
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
            404: components["responses"]["NotFound"];
        };
    };
    firmComputeCorporateSize: {
        parameters: {
            query: {
                /** @description The tax year */
                year: number;
            };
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
                "application/json": components["schemas"]["CorporateSizeInput"];
            };
        };
        responses: {
            /** @description The answer */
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
            404: components["responses"]["NotFound"];
        };
    };
    firmListBookAccounts: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreateBookAccount: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            409: components["responses"]["Conflict"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmStartBookAccounts: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookAccount: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteBookAccount: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdateBookAccount: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionBookAccount: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBookAccountHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListJournalEntries: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreateJournalEntry: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetJournalEntry: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteJournalEntry: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdateJournalEntry: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionJournalEntry: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListJournalEntryHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmReverseJournalEntry: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListPostingRules: {
        parameters: {
            query: {
                /** @description The company: an entity id of practice-service */
                entityId: string;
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmChangePostingRule: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmProposeJournalEntries: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBankMovements: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBankMovement: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteBankMovement: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionBankMovement: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBankMovementHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListMatchSuggestions: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmAcceptBankMatch: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUndoBankMatch: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListFixedAssets: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmCreateFixedAsset: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetFixedAsset: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteFixedAsset: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdateFixedAsset: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionFixedAsset: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListFixedAssetHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetFixedAssetPlan: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBookMonths: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmOpenBookMonth: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookMonth: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteBookMonth: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionBookMonth: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBookMonthHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookMonthView: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBookMonthSnapshots: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBookYears: {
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
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmOpenBookYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookYear: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmDeleteBookYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmUpdateBookYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTransitionBookYear: {
        parameters: {
            query?: never;
            header: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/firm/v1/me`, field `csrfToken`);
                 *     else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBookYearHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookYearView: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmListBookYearSnapshots: {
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetTrialBalance: {
        parameters: {
            query: {
                /** @description The company: an entity id of practice-service */
                entityId: string;
                /** @description First month; the last one when left out */
                from?: components["schemas"]["VatMonthKey"];
                /** @description Last month; the first one when left out */
                to?: components["schemas"]["VatMonthKey"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetAccountLedger: {
        parameters: {
            query: {
                accountId: string;
                /** @description First month; the last one when left out */
                from?: components["schemas"]["VatMonthKey"];
                /** @description Last month; the first one when left out */
                to?: components["schemas"]["VatMonthKey"];
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetOpenItems: {
        parameters: {
            query: {
                /** @description The company: an entity id of practice-service */
                entityId: string;
                asOf?: string;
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetYearFigures: {
        parameters: {
            query: {
                /** @description The company: an entity id of practice-service */
                entityId: string;
                year: number;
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
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmTakeBankStatement: {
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
                "application/json": components["schemas"]["BookStatementTake"];
            };
        };
        responses: {
            /** @description How many movements were stored */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookStatementTaken"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookChart: {
        parameters: {
            query: {
                /** @description The company: an entity id */
                entity: string;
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
            /** @description The accounts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookChart"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookDesk: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                /** @description The company: an entity id */
                entityId: string;
                period: components["schemas"]["VatMonthKey"];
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
                    "application/json": components["schemas"]["BookDesk"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookFirmMonth: {
        parameters: {
            query?: never;
            header?: {
                /** @description `bg` or `en`; picks the language of the `label` fields the BFF adds (default `bg`) */
                "Accept-Language"?: components["parameters"]["AcceptLanguage"];
            };
            path: {
                period: components["schemas"]["VatMonthKey"];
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
                    "application/json": components["schemas"]["BookFirmMonth"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AccountingUnavailable"];
        };
    };
    firmGetBookAssetCategories: {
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
            /** @description The categories */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BookAssetCategories"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
        };
    };
}
