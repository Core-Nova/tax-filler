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
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch";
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
