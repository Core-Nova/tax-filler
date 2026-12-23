/**
 * GENERATED from contracts/openapi/submission.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/preparations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Preparations of a case, newest first */
        get: operations["listPreparations"];
        put?: never;
        /**
         * Prepare a return from a complete case
         * @description Stores the immutable snapshot and renders the PDF. Preconditions are in the API description.
         */
        post: operations["prepareReturn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/preparations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One preparation */
        get: operations["getPreparation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/preparations/{id}/form.pdf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The rendered form 2001 for this preparation
         * @description Always rendered from the stored snapshot, so the same preparation gives the same values. Every page
         *     carries the footer "prepared, not filed" (bg and en). Rows of the statement form 2004 print as their own
         *     section. For each declaration Part III lists (form 2005, row 15; form 2006, row 16) the PDF ends with one marked
         *     helper sheet, not the official form: the relief the return claims, blank lines for the child's data (the
         *     snapshot holds none), the statement that the other parent does not claim the relief, and what to sign and attach.
         *     When the return claims the young-family or the home repair relief, the Appendix 10 rows are followed by the
         *     spouse (Part V т. 3 and т. 6) and the repaired home's address (Part VIII т. 3) from "Your details", read from
         *     filing-service at each download with the caller's token (never stored in the snapshot); a number masked for a
         *     delegate, data of another case version or filing not answering give blank lines, and the PDF is still served.
         */
        get: operations["downloadFormPdf"];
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
    "/v1/users/me/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's prepared returns, for "export my data" (M14)
         * @description Every preparation of the caller (newest first) without the stored snapshot: id, case, year,
         *     currency, version, rule pack, status, time, channels and `pdfPath` (the PDF's path in this
         *     service; the BFF replaces it with its own `pdfLink`). `Cache-Control: no-store`. Only a count is logged.
         */
        get: operations["exportMyPreparations"];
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
        VersionInfo: {
            /** @example submission-service */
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
        SubmissionExport: {
            preparations: {
                /** Format: uuid */
                id: string;
                /** Format: uuid */
                caseId: string;
                taxYear: number;
                currency: string;
                caseVersion: number;
                rulePackVersion: string;
                status: string;
                /** Format: date-time */
                createdAt: string;
                channels: string[];
                electronicOnly: boolean;
                pdfPath: string;
            }[];
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /**
             * @description Stable. Planned: unauthenticated, invalid_token, validation_failed, case_not_found,
             *     preparation_not_found, case_not_complete, case_changed, computation_has_errors,
             *     upstream_unavailable, render_failed, internal_error;
             *     jurisdiction_not_supported (CY01: no rule pack for that country and year; answered like tax_year_not_supported), jurisdiction_not_open (CY01: the pack exists but is closed or switched off; reserved, not returned before the pack registry, CY07, and then a deny reason with the `jurisdictionOpen` condition).
             */
            code: string;
            detail?: string;
            requestId?: string;
            errors?: {
                field?: string;
                code?: string;
            }[];
        };
        /**
         * @description ISO 3166-1 alpha-2 country of the tax return (CY01). Optional while Bulgaria is the only country: absent means BG, and every service treats it so.
         * @default BG
         * @example BG
         */
        Country: string;
        /** @description The jurisdiction a return is pinned to (CY01): country, tax year and rule pack version, with the pack's currency and languages from its header (rulepacks/<country>/<year>/pack.yaml). Optional while only BG is served: absent means country BG with the record's own taxYear, currency and rulePackVersion. Filled once cases are pinned (CY09). */
        Jurisdiction: {
            country: components["schemas"]["Country"];
            taxYear: number;
            /** @description The rule pack version (such as 2026.0.15); null before the first computation */
            packVersion?: string | null;
            /** @description ISO 4217 code from the pack header */
            currency?: string;
            /** @description ISO 639-1 codes the pack's texts are written in; the first is the pack's own language */
            languages?: string[];
        };
        PrepareRequest: {
            /** Format: uuid */
            caseId: string;
            /** @description The case `version` the person reviewed. A different stored version is 409 `case_changed`. */
            caseVersion: number;
        };
        Preparation: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            caseId: string;
            taxYear: number;
            country?: components["schemas"]["Country"];
            jurisdiction?: components["schemas"]["Jurisdiction"];
            /** @enum {string} */
            currency: "BGN" | "EUR";
            caseVersion: number;
            /** @description Rule pack that computed the snapshot */
            rulePackVersion?: string;
            /** @description SHA-256 of the rule pack files that produced the computation (PV17); null for a preparation made before it was kept */
            rulePackChecksum?: string | null;
            /**
             * @description The only state in this slice. Filing and outcomes extend it later.
             * @enum {string}
             */
            status: "prepared";
            /** Format: date-time */
            createdAt: string;
            /**
             * Format: uuid
             * @description Audit actor (`act.sub`, else `sub`)
             */
            createdBy: string;
            /** @description The ways this return may be filed; a client offers exactly these and no other */
            channels: ("electronic" | "paper" | "post")[];
            /** @description True when the law allows electronic filing only */
            electronicOnly: boolean;
            /**
             * @description A self-insured person (Part I item 9 of the computation) files electronically only (form 2001 instructions, чл. 53, ал. 7 ЗДДФЛ); `channels` is then [electronic]
             * @enum {string|null}
             */
            electronicOnlyReason?: "self_insured_electronic_only" | null;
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
    };
    parameters: {
        PreparationId: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listPreparations: {
        parameters: {
            query: {
                caseId: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Preparations (without the snapshot) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        preparations: components["schemas"]["Preparation"][];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    prepareReturn: {
        parameters: {
            query?: never;
            header?: {
                "Idempotency-Key"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PrepareRequest"];
            };
        };
        responses: {
            /** @description A preparation for this case and version already existed; returned unchanged */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Preparation"];
                };
            };
            /** @description Prepared; the snapshot is stored and the PDF can be downloaded */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Preparation"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_not_complete` or `case_changed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `computation_has_errors`: tax-engine reported errors; they are listed in `errors` */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `upstream_unavailable`: filing-service or tax-engine did not answer; nothing was stored */
            502: {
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
    getPreparation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["PreparationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The preparation */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Preparation"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    downloadFormPdf: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["PreparationId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description PDF */
            200: {
                headers: {
                    "Cache-Control"?: "private, no-store";
                    "Content-Disposition"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/pdf": string;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `render_failed`: the snapshot could not be rendered; nothing is changed, try again or report it */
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
    exportMyPreparations: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's preparations (an empty list when there are none) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubmissionExport"];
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
}
