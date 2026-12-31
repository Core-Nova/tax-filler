/**
 * GENERATED from contracts/openapi/admin.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/flags/snapshot": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every flag with its targeting for one environment (services only)
         * @description What other services read to evaluate flags. Only a client-credentials token with the scope `flags:read` (aud
         *     admin-service) is answered; a person's token gets 403. `revision` rises with every change.
         */
        get: operations["getFlagSnapshot"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/flags": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every flag with its targeting for one environment
         * @description `effective` is the value an anonymous caller gets now. 400 `unknown_environment`.
         */
        get: operations["listAdminFlags"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/flags/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Replace the rule of one flag in one environment
         * @description The whole rule replaces the previous one. An unknown key is 404 `flag_not_found`; 400 `unknown_environment`.
         */
        put: operations["updateAdminFlag"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/flags/{key}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Who changed a flag, when, from what to what */
        get: operations["listAdminFlagHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/flags/{key}/evaluate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Dry run, the value a subject would get now */
        get: operations["evaluateAdminFlag"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/usage/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Totals per metric for today, 7 days and 30 days */
        get: operations["getUsageSummary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/usage/daily": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Counters per day, every day of the range present
         * @description 400: `missing_from`, `missing_to`, `invalid_date`, `invalid_range`, `range_too_long`, `invalid_tax_year`.
         */
        get: operations["getUsageDaily"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/usage/funnel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The six funnel steps in order
         * @description Same range rules and 400 codes as `GET /v1/usage/daily`.
         */
        get: operations["getUsageFunnel"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/help/articles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Published help articles in one language, optionally filtered by title (OP08)
         * @description For any signed-in person: published articles only, newest change first, without the body. `q` matches the
         *     title, case ignored. 404 `not_found` while the flag `support.help_center` is off.
         */
        get: operations["listHelpArticles"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/help/articles/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One published help article in one language (OP08)
         * @description 404 `article_not_found` when there is no published article with this slug in the language.
         */
        get: operations["getHelpArticle"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/support/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The caller's own support requests, newest first, with the replies (OP08) */
        get: operations["listOwnSupportRequests"];
        put?: never;
        /**
         * Send a support request (category and message, no attachments)
         * @description 400 `invalid_category`, `invalid_message` (1 to 4000 characters); 409 `too_many_open_requests` when the caller
         *     already has 5 requests that are not closed. The message is personal data: never logged.
         */
        post: operations["createSupportRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/support/requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One of the caller's own support requests with the replies
         * @description Another person's request is 404 `request_not_found`, exactly like one that does not exist.
         */
        get: operations["getOwnSupportRequest"];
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
         * The caller's support requests and the answers sent to them, for "export my data" (M14, V49)
         * @description The same shape as `GET /v1/support/requests`, newest first: the person's messages and the answers they got, as from
         *     Support (never which staff member answered or closed a request). The caller's token `sub` is the only filter. Not
         *     behind the flag `support.help_center`: stored messages belong in the export also while the help screens are off.
         *     `Cache-Control: no-store`. Only the count is logged.
         */
        get: operations["exportMySupportRequests"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/help/articles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Every help article, drafts included, both languages (staff) */
        get: operations["listAdminHelpArticles"];
        put?: never;
        /**
         * Create a help article as a draft
         * @description 400 `invalid_slug`, `invalid_language`, `invalid_category`, `invalid_title` (1 to 200 characters),
         *     `invalid_body` (1 to 20000 characters); 409 `article_exists` for the same slug and language.
         */
        post: operations["createHelpArticle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/help/articles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One help article, draft or published (staff) */
        get: operations["getAdminHelpArticle"];
        /**
         * Change the category, title and body of an article (slug and language stay)
         * @description The status does not change; a published article shows the new text at once. Same 400 codes as create.
         */
        put: operations["updateHelpArticle"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/help/articles/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Show the article in the app (idempotent) */
        post: operations["publishHelpArticle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/help/articles/{id}/unpublish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Take the article back to draft (idempotent) */
        post: operations["unpublishHelpArticle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/support/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The support inbox, oldest waiting first, without message text (staff)
         * @description `status` filters (default `open`). 400 `invalid_status`.
         */
        get: operations["listAdminSupportRequests"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/support/requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One support request with the message and the replies (staff) */
        get: operations["getAdminSupportRequest"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/support/requests/{id}/replies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Answer a request; it becomes `answered` (staff)
         * @description 400 `invalid_message`; 409 `request_closed`. The reply is personal data, never logged.
         */
        post: operations["replyToSupportRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/support/requests/{id}/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Close a request (idempotent; staff) */
        post: operations["closeSupportRequest"];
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
            /** @example admin-service */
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
         *     403 with the reason as `code`.
         * @enum {string}
         */
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch" | "filer_not_authorised";
        /** @description A 403 from the permission check */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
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
        FlagValue: boolean | string;
        FlagRule: {
            everyone?: boolean;
            percentage?: number | null;
            allowList?: string[];
            roles?: string[];
            variant?: string | null;
        };
        FlagState: {
            key: string;
            description: string;
            owner: string;
            type: string;
            default: components["schemas"]["FlagValue"];
            client: boolean;
            removeBy: string;
            variants: string[];
            rule?: components["schemas"]["FlagRule"] | null;
        };
        FlagSnapshot: {
            environment: string;
            /** Format: int64 */
            revision: number;
            flags: components["schemas"]["FlagState"][];
        };
        AdminFlag: {
            flag: components["schemas"]["FlagState"];
            effective: components["schemas"]["FlagValue"];
            updatedBy?: string | null;
            /** Format: date-time */
            updatedAt?: string | null;
        };
        AdminFlagList: {
            environment: string;
            flags: components["schemas"]["AdminFlag"][];
        };
        FlagChange: {
            /** Format: int64 */
            id: number;
            changedBy: string;
            /** Format: date-time */
            changedAt: string;
            oldRule?: components["schemas"]["FlagRule"] | null;
            newRule?: components["schemas"]["FlagRule"] | null;
        };
        Evaluation: {
            key: string;
            environment: string;
            value: components["schemas"]["FlagValue"];
        };
        UsageSummary: {
            /** @description Keys today, 7d, 30d; each maps metric name to count */
            periods: {
                [key: string]: {
                    [key: string]: number;
                };
            };
            analytics: components["schemas"]["UsageAnalytics"];
        };
        /** @description OP03: cookieless product analytics read from the self-hosted Umami for the same periods. `off` while Umami is not configured or the flag `ops.product_analytics` is off (Umami is never called), `unavailable` when it did not answer; `periods` is empty unless `available`. Aggregates only: no person, session, address or query string. */
        UsageAnalytics: {
            /** @enum {string} */
            status: "available" | "off" | "unavailable";
            /** @description Keys today, 7d, 30d */
            periods: {
                [key: string]: components["schemas"]["PeriodAnalytics"];
            };
        };
        PeriodAnalytics: {
            /** Format: int64 */
            pageviews: number;
            /** Format: int64 */
            visitors: number;
            /** @description At most 10, most viewed first. Route templates only (`/cases/[id]`); a path that is not a clean template is counted under `(other)`. */
            topRoutes: components["schemas"]["RouteViews"][];
        };
        RouteViews: {
            route: string;
            /** Format: int64 */
            views: number;
        };
        UsageDaily: {
            days: {
                /** Format: date */
                day: string;
                metrics: {
                    [key: string]: number;
                };
            }[];
        };
        UsageFunnel: {
            steps: {
                /** @enum {string} */
                step: "signups" | "verified" | "first_answers" | "documents_started" | "review_opened" | "prepared";
                /** Format: int64 */
                count: number;
            }[];
        };
        HelpArticleSummary: {
            /** Format: uuid */
            id: string;
            slug: string;
            /** @enum {string} */
            language: "bg" | "en";
            /** @description Lower case words joined by `-`, such as `documents` */
            category: string;
            title: string;
            /** @enum {string} */
            status: "draft" | "published";
            /** Format: date-time */
            updatedAt: string;
        };
        HelpArticle: {
            /** Format: uuid */
            id: string;
            slug: string;
            /** @enum {string} */
            language: "bg" | "en";
            category: string;
            title: string;
            /** @description Plain text; blank lines separate paragraphs */
            body: string;
            /** @enum {string} */
            status: "draft" | "published";
            /** Format: date-time */
            updatedAt: string;
            /** Format: date-time */
            publishedAt?: string | null;
        };
        HelpArticleList: {
            articles: components["schemas"]["HelpArticleSummary"][];
        };
        AdminHelpArticleList: {
            articles: components["schemas"]["HelpArticleSummary"][];
        };
        NewHelpArticle: {
            slug: string;
            /** @enum {string} */
            language: "bg" | "en";
            category: string;
            title: string;
            body: string;
        };
        HelpArticleChange: {
            category: string;
            title: string;
            body: string;
        };
        /**
         * @description `open` until staff answer, then `answered`; `closed` by staff
         * @enum {string}
         */
        SupportStatus: "open" | "answered" | "closed";
        /** @enum {string} */
        SupportCategory: "account" | "documents" | "filing" | "payments" | "other";
        NewSupportRequest: {
            category: components["schemas"]["SupportCategory"];
            message: string;
        };
        SupportReplyBody: {
            message: string;
        };
        /** @description A staff answer; the person sees it as from Support, never who wrote it */
        SupportReply: {
            /** Format: uuid */
            id: string;
            message: string;
            /** Format: date-time */
            createdAt: string;
        };
        SupportRequest: {
            /** Format: uuid */
            id: string;
            category: components["schemas"]["SupportCategory"];
            message: string;
            status: components["schemas"]["SupportStatus"];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            replies: components["schemas"]["SupportReply"][];
        };
        SupportRequestList: {
            requests: components["schemas"]["SupportRequest"][];
        };
        AdminSupportRequestSummary: {
            /** Format: uuid */
            id: string;
            /** @description Opaque account id (token `sub`) */
            userId: string;
            category: components["schemas"]["SupportCategory"];
            status: components["schemas"]["SupportStatus"];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            replyCount: number;
        };
        AdminSupportRequestList: {
            requests: components["schemas"]["AdminSupportRequestSummary"][];
        };
        AdminSupportReply: {
            /** Format: uuid */
            id: string;
            message: string;
            /** Format: date-time */
            createdAt: string;
            /** @description Opaque staff id (token `act`, else `sub`) */
            authorId: string;
        };
        AdminSupportRequest: {
            /** Format: uuid */
            id: string;
            userId: string;
            category: components["schemas"]["SupportCategory"];
            message: string;
            status: components["schemas"]["SupportStatus"];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            /** Format: date-time */
            closedAt?: string | null;
            replies: components["schemas"]["AdminSupportReply"][];
        };
    };
    responses: {
        /** @description Refused by the permission check; `code` is a deny reason (`DenyReason`) */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["DenyProblem"];
            };
        };
        /** @description `flag_not_found`, or `not_found` from the permission check */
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
    parameters: {
        Environment: "dev" | "staging" | "prod";
        /** @description Flag key, `area.name` */
        FlagKey: string;
        /** @description First day (Europe/Sofia) */
        From: string;
        /** @description Last day; at most 366 days after `from` */
        To: string;
        TaxYear: number;
        /** @description Language of the articles; `bg` when absent. 400 `invalid_language` for any other value. */
        HelpLanguage: "bg" | "en";
        ArticleSlug: string;
        RecordId: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getFlagSnapshot: {
        parameters: {
            query?: {
                environment?: components["parameters"]["Environment"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The snapshot */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FlagSnapshot"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
        };
    };
    listAdminFlags: {
        parameters: {
            query?: {
                environment?: components["parameters"]["Environment"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Flags */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminFlagList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
    updateAdminFlag: {
        parameters: {
            query?: {
                environment?: components["parameters"]["Environment"];
            };
            header?: never;
            path: {
                /** @description Flag key, `area.name` */
                key: components["parameters"]["FlagKey"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FlagRule"];
            };
        };
        responses: {
            /** @description Updated */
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
    listAdminFlagHistory: {
        parameters: {
            query?: {
                environment?: components["parameters"]["Environment"];
            };
            header?: never;
            path: {
                /** @description Flag key, `area.name` */
                key: components["parameters"]["FlagKey"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FlagChange"][];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    evaluateAdminFlag: {
        parameters: {
            query?: {
                environment?: components["parameters"]["Environment"];
                subject?: string;
                /** @description Comma-separated role names */
                roles?: string;
            };
            header?: never;
            path: {
                /** @description Flag key, `area.name` */
                key: components["parameters"]["FlagKey"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The value */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Evaluation"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    getUsageSummary: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Totals */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsageSummary"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
    getUsageDaily: {
        parameters: {
            query: {
                /** @description First day (Europe/Sofia) */
                from: components["parameters"]["From"];
                /** @description Last day; at most 366 days after `from` */
                to: components["parameters"]["To"];
                taxYear?: components["parameters"]["TaxYear"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Days */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsageDaily"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
    getUsageFunnel: {
        parameters: {
            query: {
                /** @description First day (Europe/Sofia) */
                from: components["parameters"]["From"];
                /** @description Last day; at most 366 days after `from` */
                to: components["parameters"]["To"];
                taxYear?: components["parameters"]["TaxYear"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Steps */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsageFunnel"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
    listHelpArticles: {
        parameters: {
            query?: {
                /** @description Language of the articles; `bg` when absent. 400 `invalid_language` for any other value. */
                lang?: components["parameters"]["HelpLanguage"];
                /** @description Words of the title */
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Articles */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpArticleList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
        };
    };
    getHelpArticle: {
        parameters: {
            query?: {
                /** @description Language of the articles; `bg` when absent. 400 `invalid_language` for any other value. */
                lang?: components["parameters"]["HelpLanguage"];
            };
            header?: never;
            path: {
                slug: components["parameters"]["ArticleSlug"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The article */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpArticle"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
        };
    };
    listOwnSupportRequests: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Requests */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupportRequestList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    createSupportRequest: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NewSupportRequest"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupportRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
        };
    };
    getOwnSupportRequest: {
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
            /** @description The request */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupportRequest"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    exportMySupportRequests: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Requests (an empty list when there are none) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupportRequestList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
    listAdminHelpArticles: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Articles */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminHelpArticleList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    createHelpArticle: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NewHelpArticle"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpArticle"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
        };
    };
    getAdminHelpArticle: {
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
            /** @description The article */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpArticle"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    updateHelpArticle: {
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
                "application/json": components["schemas"]["HelpArticleChange"];
            };
        };
        responses: {
            /** @description The article */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpArticle"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    publishHelpArticle: {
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
            /** @description The article */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpArticle"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    unpublishHelpArticle: {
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
            /** @description The article */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HelpArticle"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    listAdminSupportRequests: {
        parameters: {
            query?: {
                status?: components["schemas"]["SupportStatus"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Requests */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminSupportRequestList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    getAdminSupportRequest: {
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
            /** @description The request */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminSupportRequest"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    replyToSupportRequest: {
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
                "application/json": components["schemas"]["SupportReplyBody"];
            };
        };
        responses: {
            /** @description The request with the reply */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminSupportRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
        };
    };
    closeSupportRequest: {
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
            /** @description The closed request */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminSupportRequest"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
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
