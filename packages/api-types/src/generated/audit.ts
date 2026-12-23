/**
 * GENERATED from contracts/openapi/audit.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/audit/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who saw or changed my data (records of others acting on the caller's data)
         * @description Records where the caller's token `sub` is the record's `subject` or its `owner` (the resource's owner,
         *     added to `audit.decision.v1`), and the acting person (`actor`, else `subject`) is not the caller, newest
         *     first (by decision time, then decision id). So a delegate acting for the caller, a staff member or a service
         *     touching the caller's data are listed; the caller acting in person is not. Allows and refusals are both
         *     listed (`result`). The owner in person only: a delegated token is refused. Pages of `limit` entries (default
         *     20, 1 to 100); `nextCursor` is null on the last page. Bad paging is 400 `invalid_limit` or `invalid_cursor`.
         *     Records stored before `owner` existed match on `subject` only.
         */
        get: operations["listMyDataAccess"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/audit/firm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who reached the active firm's records (partners)
         * @description AX11. Records whose `firmId` (added to `audit.decision.v1`) is the caller's active firm (token `ws`), by
         *     anyone: members, portal contacts, staff and services, the partner's own reads included; allows and refusals
         *     (`result`), newest first (by decision time, then decision id). Checked on the active firm with
         *     `audit.read.firm`, which only the `partner` firm role holds: another firm role is 403 `permission_missing`, a
         *     caller without an active firm 404 `not_found`. Records stored before `firmId` existed have no firm and are not
         *     listed. Codes and opaque ids only, never a name. Paging as in `GET /v1/audit/me` (400 `invalid_limit` or
         *     `invalid_cursor`). AF28: `clientId` keeps only the records about that client group (`clientId` of
         *     `audit.decision.v1`, "who opened which client"); not a UUID is 400 `invalid_client`. Records stored before
         *     `clientId` existed have no client and are left out of a filtered list. AF04: `actorId` keeps one acting party's
         *     records (token `act.sub`, else `sub`, matched as typed), `permission` one catalogue key, `result` `allow` or `deny`,
         *     and `from` (included) and `to` (not included) a range of decision times; every filter reaches back through the
         *     whole log, not only the loaded page. 400: `invalid_filter` (an id or key over 100 characters), `invalid_result`,
         *     `invalid_period` (not an ISO-8601 instant, or `to` not after `from`).
         */
        get: operations["listFirmAccess"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/audit/admin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What staff did (admins)
         * @description X18. Every record whose `relationship` is `staff` (an allow to a staff bundle: ADMIN, SUPPORT, ANALYST) by
         *     anyone on the platform, newest first (by decision time, then decision id). Refusals have no relationship and
         *     are not listed here. `staffId` keeps one staff member's records (the acting id: token `act.sub`, else `sub`),
         *     `permission` one catalogue key (`admin.flags.write`). Codes and opaque ids only, never a name or an address.
         *     Paging as in `GET /v1/audit/me` (400 `invalid_limit` or `invalid_cursor`). The caller's own read is recorded
         *     too (and refused with 503 `audit_unavailable` when that cannot be written).
         */
        get: operations["listStaffActions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/audit/chain/{day}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Recompute one day's hash chain (staff)
         * @description Reads the day's rows in `seq` order and checks that `seq` runs from 1 without gaps, that each `prev_hash` is the
         *     previous row's hash (64 zeros for the first) and that each hash is sha256(prev_hash + canonical JSON of the
         *     record). The same check runs nightly for the previous day. A day with no rows is `ok` with 0 records.
         *     `day` is the UTC day of receipt, `yyyy-MM-dd` (else 400 `invalid_day`).
         */
        get: operations["verifyAuditChain"];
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
            /** @example audit-service */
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
         *     (`pnpm contracts:check` keeps this enum equal to it). `not_found` is answered 404; every other reason is a
         *     403 with the reason as `code`.
         * @enum {string}
         */
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch" | "filer_not_authorised";
        /** @description A 403 from the permission check */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
        };
        AccessPage: {
            items: components["schemas"]["AccessEntry"][];
            nextCursor: string | null;
        };
        AccessEntry: {
            /** Format: uuid */
            decisionId: string;
            /**
             * Format: date-time
             * @description When it was decided (UTC, milliseconds)
             */
            time: string;
            actor: components["schemas"]["AccessActor"];
            /** @description The deciding service (`filing-service`) */
            service: string;
            /** @description Catalogue key (`case.read`) */
            permission: string;
            /** @description What was asked about (`case`, `document`) */
            resourceType: string;
            /** @enum {string} */
            result: "allow" | "deny";
            /**
             * Format: uuid
             * @description The client group the record was about (AF28; null outside a client and for older records). An opaque id, never a name.
             */
            clientId?: string | null;
        };
        /** @description Who acted. The client shows a label from `relationship` and `bundle` ("your accountant"); names come later. */
        AccessActor: {
            /**
             * @description Why it was allowed (`member` and `contact` in a firm's log); null on a refusal
             * @enum {string|null}
             */
            relationship: "owner" | "delegate" | "staff" | "service" | "member" | "contact" | null;
            /** @description `delegate`, a staff role (`SUPPORT`), a firm role (`accountant`) or a service name; null on a refusal */
            bundle: string | null;
            /** @description The acting party: token `act.sub`, else the token `sub` (staff id or service client id) */
            id: string;
        };
        ChainReport: {
            /** Format: date */
            day: string;
            /** @description Rows checked before the first problem (all of them when ok) */
            records: number;
            ok: boolean;
            /** @description The last row's hash when ok and the day has rows */
            lastHash: string | null;
            brokenAtSeq: number | null;
            /** @enum {string|null} */
            problem: "seq_gap" | "prev_mismatch" | "hash_mismatch" | null;
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /**
             * @description Stable: unauthenticated, invalid_token, invalid_limit, invalid_cursor, invalid_client, invalid_day, audit_unavailable,
             *     a deny reason, internal_error.
             */
            code: string;
            detail?: string;
            requestId?: string;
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
        /** @description `not_found`: the caller has no active firm */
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
    listMyDataAccess: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: string;
                limit?: number;
            };
            header?: never;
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
                    "application/json": components["schemas"]["AccessPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listFirmAccess: {
        parameters: {
            query?: {
                /** @description Only the records about this client group (AF28) */
                clientId?: string;
                /** @description AF04: only this acting party's records (opaque id, at most 100 characters) */
                actorId?: string;
                /** @description AF04: only this permission's records (catalogue key) */
                permission?: string;
                /** @description AF04: only allows or only refusals */
                result?: "allow" | "deny";
                /** @description AF04: decided at or after this instant */
                from?: string;
                /** @description AF04: decided before this instant */
                to?: string;
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: string;
                limit?: number;
            };
            header?: never;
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
                    "application/json": components["schemas"]["AccessPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listStaffActions: {
        parameters: {
            query?: {
                /** @description Only this staff member's records (opaque id, at most 100 characters) */
                staffId?: string;
                /** @description Only this permission's records (catalogue key, at most 100 characters) */
                permission?: string;
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: string;
                limit?: number;
            };
            header?: never;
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
                    "application/json": components["schemas"]["AccessPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    verifyAuditChain: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                day: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The outcome */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChainReport"];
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
