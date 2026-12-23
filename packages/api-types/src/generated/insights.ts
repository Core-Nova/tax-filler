/**
 * GENERATED from contracts/openapi/insights.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/today/{memberId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Today counts for one member
         * @description Counts of the member's open work, jobs waiting for their review, items at risk, and their time this week. A
         *     member reads their own page; another member's page is 403 `permission_missing` unless the caller is a partner
         *     (`firm.manage`), and 404 when the id is not a member of the caller's firm. Counts cover only clients the caller
         *     may see; the invoice, AML and timesheet counts only roles that hold `invoice.read`, `aml.read` and
         *     `time.approve` (else `invoices` is left out and the others are 0).
         */
        get: operations["getToday"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/reports/{name}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One management report
         * @description `wip` (open work and billable time logged in the period on jobs not yet invoiced, per client), `workload` (open
         *     jobs per member; planned and capacity hours over the ISO weeks touching the period, by work-service's capacity
         *     formula), `aging` (open issued invoices by days past due at `to`, per client and currency), `utilisation`
         *     (billable hours logged in the period against the working hours of the period less absences, per member),
         *     `deadlines-at-risk` (deadlines due soon or missed of open jobs; no period), and (AX12, the brief's reports)
         *     `deadlines` (jobs due in the period per preparer: met, late, missed, open), `revenue` (per currency: issued,
         *     paid and still unpaid in the period, credited invoices left out), `aml` (AML files per state; no period), and
         *     (AF26) `overdue-work` (open jobs past their due date, most overdue first; no period), `deadlines-upcoming` (open
         *     jobs due from today to 30 days ahead; no period), `documents-waiting` (per client group: document requests sent
         *     and not completed since, with the oldest sending; no period; from `work.request.sent.v1` and `.completed.v1`),
         *     `response-times` (per assignee: triage items done in the period, average and median hours from arrival to done,
         *     and items still assigned and waiting; from the triage events). `overdue-work`, `workload`, `utilisation`,
         *     `deadlines` and `response-times` name members: a role holding `firm.manage` reads every member, any other role
         *     only its own rows, and asking for another member's is 403 `permission_missing`. (AF43) `satisfaction-by-member` and
         *     `satisfaction-by-client` (what clients rated, 1 to 5, in the period: per member, the job's preparer or the reply's
         *     author, or per client group; the average to two places, how many were good (4 or 5) and poor (1 or 2); from
         *     `conversation.feedback.rated.v1`; never the comment) follow the same member rule and answer 404 while `firm.feedback` is off for the firm.
         *     (AF36, all behind the flag `firm.reports`, 404 while it is off for the firm) `hours-billed` (per client group: hours logged in the
         *     period, the billable part, and the billable part on jobs already invoiced; it names members' time, so it follows the member rule above),
         *     `revenue-by-client` (per client group and currency: invoices issued, credited ones left out, and paid in the period) and `profitability`
         *     (per client group: billable, billed and unbilled hours, that is work in progress, the revenue issued in the period per currency and the revenue per billable hour;
         *     a client with several currencies has a row each with the same hours; with time tracking on, AF24 adds fee values, cost and margin), and (AF26, same flag)
         *     `reply-times` (per member and ISO week of the reply, the firm's days: first replies given in the period, that is a member's chat answer or
         *     thread e-mail after a client's message, with the median and 90th percentile of the hours from the first client message after the thread's
         *     previous reply to that reply; totals `replies`, `medianHours`, `p90Hours` over all the rows; client messages more than 90 days before the period
         *     are not looked at; from `conversation.message.received.v1` and `conversation.reply.sent.v1`; it names members, so it follows the member rule above). `revenue-by-client` and
         *     `profitability` need `invoice.read` and read the totals from billing-service like `revenue`; `profitability` keeps its hours when billing does not answer.
         *     Rows hold ids and numbers; the BFF adds names. Money is summed per currency only, never BGN with EUR. If billing-service does not answer in time (or refuses), `aging` and `revenue` still answer 200 with no rows, the counts they can give and `partial: [amounts]`. An
         *     unknown name is 404. `aml` also needs `aml.read`, `aging` and `revenue` `invoice.read` (else 403
         *     `permission_missing`). 400: `invalid_period` (a bad date, or `to` before `from`), `period_too_long` (more than
         *     366 days), `invalid_client`, `invalid_member`. Rows of clients the caller may not see are left out.
         */
        get: operations["getReport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/reports/{name}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One management report as CSV (AF36)
         * @description The same report, period and filters as `GET /v1/reports/{name}` (same permission and refusals), written as CSV: UTF-8 with a byte
         *     order mark (Excel reads Cyrillic with it), CRLF line ends, a header of the row keys, a money value as two columns (`issued`,
         *     `issuedCurrency`), plain decimal numbers. A text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading
         *     `'` (formula injection); text with the separator, a quote or a line break is quoted. Streamed as it is written. Rows hold ids and numbers,
         *     never names. A report without rows is the byte order mark alone. Behind the flag `firm.reports` (404 while off for the firm). 400:
         *     `invalid_delimiter`, `invalid_decimal` (a comma decimal needs the semicolon), and the report's own.
         */
        get: operations["exportReport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/planner": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What falls on each day of a week
         * @description Job due dates, deadlines, meetings and absences of the week, per member, for the clients the caller may see.
         *     `week` is any date in the wanted week; the week runs Monday to Sunday (default: this week). A bad date is 400
         *     `invalid_week`. Items: open jobs due (`job_due`, the preparer), deadlines of open jobs (`deadline`) and one
         *     `absence` per day a member is away; `meeting` is not fed yet (work-service announces no meeting events).
         *     `capacity`: each member's week by work-service's capacity formula (libs/common `WeekCapacity`): the firm's
         *     active members and everyone with an item, or `member`.
         */
        get: operations["getPlanner"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Search clients, jobs, people and files
         * @description Matches `q` against the search index (names and numbers, Cyrillic and Latin, accents ignored). Results are ids,
         *     types and labels, limited to what the caller may see: clients outside the `client_access` projection and
         *     restricted clients never match. A query shorter than 2 characters is 400 `query_too_short` (longer than 200
         *     `query_too_long`); an unknown `type` is `invalid_type`, a `limit` outside 1..50 `invalid_limit`. Fed by the
         *     search feed (`search.doc.upserted.v1`; no source publishes it yet).
         */
        get: operations["search"];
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
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        VersionInfo: {
            /** @example insights-service */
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
        /** @description Counts only; the BFF adds the lists and labels. */
        Today: {
            /** Format: uuid */
            memberId: string;
            /**
             * Format: date-time
             * @description When the projection was last updated
             */
            asOf: string;
            myWork: {
                open: number;
                dueToday: number;
                overdue: number;
                /** @description AX12: triage items assigned to the member and waiting (`triage.manage` holders only; else 0) */
                triage: number;
            };
            waitingForMyReview: {
                jobs: number;
                /** @description Client approvals the member asked for and is waiting on */
                approvals: number;
                /** @description Submitted timesheets to approve (`time.approve` holders only) */
                timesheets: number;
            };
            risk: {
                /** @description The member's jobs due within 7 days (a product default) with work left (not yet ready to file) */
                atRisk: number;
                /** @description The member's open jobs with a missed deadline */
                missed: number;
                /** @description AML files submitted for approval or due for re-review (`aml.read` holders only) */
                amlDue: number;
                /** @description Powers of attorney and КЕП expiring within 30 days (a product default) */
                expiring: number;
            };
            myTimeThisWeek: {
                /** Format: date */
                weekStart: string;
                /**
                 * @description The member's time entries this week (work.time_entry.changed.v1); for a week insights knows no entry of, the submitted timesheet's minutes; 0.00 when neither
                 * @example 23.50
                 */
                hours: string;
                /** @example 40.00 */
                targetHours: string;
                submitted: boolean;
            };
            /**
             * @description Added in AX12: the firm's unpaid invoices (issued, partly paid or overdue) and the overdue ones, for clients
             *     the caller may see. Only for callers whose role holds `invoice.read`; left out otherwise.
             */
            invoices?: {
                unpaid: number;
                overdue: number;
            };
            /**
             * @description Added in AX12: the member's meetings that start today (the firm's time zone), in time order, from
             *     `work.meeting.changed.v1`; none cancelled or deleted. Ids, times and the status key only, never a title,
             *     place or notes. Only for clients the caller may see; the event names the host only, so a meeting is the
             *     host's. Absent from an older release (read as empty).
             */
            meetings?: components["schemas"]["TodayMeeting"][];
        };
        TodayMeeting: {
            /** Format: uuid */
            meetingId: string;
            /** Format: uuid */
            clientId?: string;
            /** Format: date-time */
            start: string;
            /** Format: date-time */
            end?: string;
            /**
             * @description Status key (scheduled, accepted, done)
             * @example scheduled
             */
            status: string;
        };
        /** @enum {string} */
        ReportName: "wip" | "workload" | "aging" | "utilisation" | "deadlines-at-risk" | "deadlines" | "revenue" | "aml" | "overdue-work" | "deadlines-upcoming" | "documents-waiting" | "response-times" | "satisfaction-by-member" | "satisfaction-by-client" | "hours-billed" | "revenue-by-client" | "profitability" | "reply-times";
        /** @description One report. `columns` names the keys of every row; the shape of `rows` follows `name`. */
        Report: {
            name: components["schemas"]["ReportName"];
            /** Format: date-time */
            asOf: string;
            /** Format: date */
            from?: string;
            /** Format: date */
            to?: string;
            rows: (components["schemas"]["WipRow"] | components["schemas"]["WorkloadRow"] | components["schemas"]["AgingRow"] | components["schemas"]["UtilisationRow"] | components["schemas"]["DeadlineRiskRow"] | components["schemas"]["DeadlineOutcomeRow"] | components["schemas"]["RevenueRow"] | components["schemas"]["AmlRow"] | components["schemas"]["JobDueRow"] | components["schemas"]["DocumentWaitRow"] | components["schemas"]["ResponseTimeRow"] | components["schemas"]["SatisfactionRow"] | components["schemas"]["HoursBilledRow"] | components["schemas"]["RevenueGroupRow"] | components["schemas"]["ProfitabilityRow"] | components["schemas"]["ReplyTimeRow"])[];
            /** @description Sections that could not be filled, as the BFF names them in `partial`. `amounts` (aging, revenue) means billing-service did not answer in time; the report then has no rows and no amounts. `values` (profitability, AF24) means work-service did not answer in time, so the rows keep their hours and revenue and have no fee values. Absent when the report is whole. */
            partial?: string[];
            /** @description Sums over the rows as decimal strings; amounts are keyed per currency (`amount.BGN`, `amount.EUR`), never added across currencies */
            totals?: {
                [key: string]: string;
            };
        };
        WipRow: {
            /** Format: uuid */
            clientId: string;
            openJobs: number;
            /** @example 12.50 */
            unbilledHours: string;
            unbilledAmount?: components["schemas"]["Money"];
        };
        WorkloadRow: {
            /** Format: uuid */
            memberId: string;
            openJobs: number;
            /** @example 31.00 */
            plannedHours: string;
            /** @example 40.00 */
            capacityHours: string;
            /** @example 8.00 */
            absenceHours?: string;
        };
        AgingRow: {
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            bucket: "current" | "d1_30" | "d31_60" | "d61_90" | "d90_plus";
            invoices: number;
            /** @description What is still open on these invoices: total less paid so far (a part paid invoice counts its rest) */
            amount: components["schemas"]["Money"];
        };
        UtilisationRow: {
            /** Format: uuid */
            memberId: string;
            /** @example 112.00 */
            billableHours: string;
            /** @example 160.00 */
            availableHours: string;
        };
        DeadlineRiskRow: {
            /** Format: uuid */
            deadlineId: string;
            /** Format: uuid */
            jobId?: string;
            /**
             * Format: uuid
             * @description Left out for a deadline of no client group (AX12: not every deadline names one)
             */
            clientId?: string;
            /** Format: uuid */
            assigneeId?: string;
            /** Format: date */
            due: string;
            /** @enum {string} */
            state: "due_soon" | "missed";
            /** @description Negative when missed */
            daysLeft: number;
        };
        /** @description AX12: jobs due in the period by preparer (left out when unassigned): filed by the due date, filed after it, not filed and past due, not filed and not yet due */
        DeadlineOutcomeRow: {
            /** Format: uuid */
            memberId?: string;
            met: number;
            late: number;
            missed: number;
            open: number;
        };
        /** @description AX12: one currency of the period: invoices issued (credited ones left out), paid, and what of the issued is still unpaid */
        RevenueRow: {
            /** @enum {string} */
            currency: "BGN" | "EUR";
            invoicesIssued: number;
            issued: components["schemas"]["Money"];
            invoicesPaid: number;
            paid: components["schemas"]["Money"];
            /** @description What of the issued is still open: total less paid so far for part paid invoices; `issued` and `paid` keep full totals */
            unpaid: components["schemas"]["Money"];
        };
        /** @description AX12: AML files per state (compliance events) */
        AmlRow: {
            /** @enum {string} */
            state: "submitted" | "high_risk" | "approved" | "rereview_due";
            files: number;
        };
        /** @description AF26 (`overdue-work`, `deadlines-upcoming`): an open job with a due date; `daysLeft` is negative when overdue */
        JobDueRow: {
            /** Format: uuid */
            jobId: string;
            /** Format: uuid */
            clientId?: string;
            /**
             * Format: uuid
             * @description The preparer; left out when none
             */
            assigneeId?: string;
            status: string;
            /** Format: date */
            due: string;
            daysLeft: number;
        };
        /** @description AF26 (`documents-waiting`): a client group with open document requests */
        DocumentWaitRow: {
            /** Format: uuid */
            clientId: string;
            openRequests: number;
            /**
             * Format: date
             * @description The day the oldest open request was sent
             */
            waitingSince: string;
            waitingDays: number;
        };
        /** @description AF26 (`response-times`): one assignee's triage items. Hours run from the item's arrival to its being done (the time to the first reply is `reply-times`) */
        ResponseTimeRow: {
            /** Format: uuid */
            memberId: string;
            handled: number;
            /** @example 4.00 */
            averageHours: string;
            /** @example 3.50 */
            medianHours: string;
            waiting: number;
        };
        /** @description AF26 (`reply-times`): one member's first replies in one week (Monday, the firm's days). Hours run from the first client message after the thread's previous reply to the reply */
        ReplyTimeRow: {
            /** Format: uuid */
            memberId: string;
            /**
             * Format: date
             * @description The Monday of the week the replies were given
             */
            weekStart: string;
            replies: number;
            /** @example 1.50 */
            medianHours: string;
            /**
             * @description The 90th percentile (linear between the ranks)
             * @example 6.25
             */
            p90Hours: string;
        };
        /** @description AF43 (`satisfaction-by-member`: `memberId`; `satisfaction-by-client`: `clientId`): the ratings clients gave in the period */
        SatisfactionRow: {
            /**
             * Format: uuid
             * @description The member the ratings are for (by-member report only)
             */
            memberId?: string;
            /**
             * Format: uuid
             * @description The client group that rated (by-client report only)
             */
            clientId?: string;
            ratings: number;
            /**
             * @description Average score, 1 to 5
             * @example 4.50
             */
            average: string;
            /** @description Ratings of 4 or 5 */
            positive: number;
            /** @description Ratings of 1 or 2 */
            negative: number;
        };
        /** @description AF36 (`hours-billed`): hours of the period for one client group */
        HoursBilledRow: {
            /** Format: uuid */
            clientId: string;
            /**
             * @description All time logged in the period
             * @example 6.00
             */
            loggedHours: string;
            /** @example 5.00 */
            billableHours: string;
            /**
             * @description The billable hours on jobs already invoiced
             * @example 3.00
             */
            billedHours: string;
        };
        /** @description AF36 (`revenue-by-client`): one currency of one client group in the period */
        RevenueGroupRow: {
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            currency: "BGN" | "EUR";
            invoicesIssued: number;
            issued: components["schemas"]["Money"];
            invoicesPaid: number;
            paid: components["schemas"]["Money"];
        };
        /** @description AF36 (`profitability`): work in progress and revenue of one client group, one row per currency of its revenue or fees (one row without when it has none) */
        ProfitabilityRow: {
            /** Format: uuid */
            clientId: string;
            /** @example 5.00 */
            billableHours: string;
            /** @example 3.00 */
            billedHours: string;
            /**
             * @description Work in progress: billable hours not yet on an invoiced job
             * @example 2.00
             */
            unbilledHours: string;
            issued?: components["schemas"]["Money"];
            /** @description Revenue issued over the billable hours; left out when there are no hours */
            ratePerHour?: components["schemas"]["Money"];
            /** @description AF24 (firm.time_tracking on): the period's billable time at the rates of the day it was logged, in this row's currency */
            billableValue?: components["schemas"]["Money"];
            /** @description AF24: the part of it on invoiced jobs */
            billedValue?: components["schemas"]["Money"];
            /** @description AF24: work in progress in fees, the billable value not yet on an invoiced job */
            wipFees?: components["schemas"]["Money"];
            /** @description AF24: billable hours that had no rate */
            unratedHours?: string;
            /** @description AF24: the internal cost of the hours that had a cost rate; only for a caller with firm.manage */
            cost?: components["schemas"]["Money"];
            /** @description AF24: billable value less cost; only for firm.manage */
            margin?: components["schemas"]["Money"];
            /** @description AF24: revenue issued less cost; only for firm.manage */
            realisedMargin?: components["schemas"]["Money"];
        };
        Planner: {
            /** Format: date */
            weekStart: string;
            /** Format: date */
            weekEnd: string;
            items: components["schemas"]["PlannerItem"][];
            /** @description AX12: each member's week by the shared capacity formula */
            capacity: components["schemas"]["PlannerCapacity"][];
        };
        PlannerCapacity: {
            /** Format: uuid */
            memberId: string;
            /** @example 32.00 */
            capacityHours: string;
            /** @example 12.50 */
            plannedHours: string;
            /** @example 8.00 */
            absenceHours: string;
        };
        PlannerItem: {
            /** Format: date */
            date: string;
            /** @enum {string} */
            kind: "job_due" | "deadline" | "meeting" | "absence";
            /**
             * Format: uuid
             * @description Id of the job, deadline, meeting or absence
             */
            refId: string;
            /** Format: uuid */
            memberId?: string;
            /** Format: uuid */
            clientId?: string;
            /**
             * @description State key of the referenced record
             * @example in_progress
             */
            state?: string;
            /**
             * Format: date-time
             * @description Meetings only: when the meeting starts (`date` is that day in the firm's time zone)
             */
            startsAt?: string;
            /**
             * Format: date-time
             * @description Meetings only: when it ends, if the event names an end
             */
            endsAt?: string;
        };
        /** @enum {string} */
        SearchType: "client" | "entity" | "person" | "job" | "file" | "invoice" | "thread";
        SearchResults: {
            items: components["schemas"]["SearchHit"][];
        };
        SearchHit: {
            type: components["schemas"]["SearchType"];
            /** Format: uuid */
            id: string;
            /**
             * @description The matched name or number
             * @example Примерна Фирма ЕООД
             */
            label: string;
            /**
             * Format: uuid
             * @description The client group the hit belongs to
             */
            clientId?: string;
            /** @description State key, when the type has one */
            state?: string;
            rank?: number;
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
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getToday: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The member's account id (token `sub`) */
                memberId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The counts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Today"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getReport: {
        parameters: {
            query?: {
                /** @description Start of the period (default start of the month) */
                from?: string;
                /** @description End of the period (default today) */
                to?: string;
                /** @description Only this client group */
                client?: string;
                /** @description Only this member */
                member?: string;
            };
            header?: never;
            path: {
                name: components["schemas"]["ReportName"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The report */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Report"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    exportReport: {
        parameters: {
            query?: {
                from?: string;
                to?: string;
                client?: string;
                member?: string;
                /** @description Field separator (default `semicolon`) */
                delimiter?: "semicolon" | "comma";
                /** @description Decimal mark (default `point`; `comma` only with the semicolon) */
                decimal?: "point" | "comma";
            };
            header?: never;
            path: {
                name: components["schemas"]["ReportName"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The CSV file */
            200: {
                headers: {
                    /** @description attachment; filename="report-<name>-<from>_<to>.csv" */
                    "Content-Disposition"?: string;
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
    getPlanner: {
        parameters: {
            query?: {
                week?: string;
                /** @description Only this member */
                member?: string;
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
                    "application/json": components["schemas"]["Planner"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    search: {
        parameters: {
            query: {
                /** @description The text to find */
                q: string;
                /** @description Only these result types (repeat the parameter) */
                type?: components["schemas"]["SearchType"][];
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The best matches */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SearchResults"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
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
}
