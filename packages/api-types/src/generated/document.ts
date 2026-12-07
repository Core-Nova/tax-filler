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
         *     The bytes are never inline, and no extracted value or OCR text is returned (confirmed values are in
         *     filing-service's export). `Cache-Control: no-store`: the links are secrets until they expire.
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
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ";
        /** @description A 403 from the permission check */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
        };
        DocumentExport: {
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
            }[];
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /** @description Stable. Includes unauthenticated, invalid_token, permission_missing and grant_year_mismatch (deny reasons: a delegate outside its grant asks to upload; see DenyReason), document_not_found, page_not_found, validation_failed, unsupported_content_type, file_too_large, upload_missing, size_mismatch, unsupported_file_type, unreadable_file, too_many_pages, queue_unavailable, not_found, method_not_allowed, http_error, internal_error. */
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
        /** @enum {string} */
        Status: "awaiting_upload" | "uploaded" | "queued" | "reading" | "done" | "needs_review" | "unknown" | "failed" | "rejected";
        CreateDocument: {
            caseId: string;
            taxYear: number;
            typeHint?: string;
            /**
             * @description One of `application/pdf`, `image/jpeg`, `image/png`. The schema accepts any string (1-100
             *     characters) and the service answers 400 `unsupported_content_type` for anything else.
             */
            contentType: string;
            /** @description Bytes. Must be between 1 and 20971520 (20 MB), else 400 `file_too_large`. */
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
        Document: {
            /** Format: uuid */
            documentId: string;
            caseId: string;
            taxYear: number;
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
            checks?: Record<string, unknown>[];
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
            checks?: Record<string, unknown>[];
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
    };
    parameters: {
        DocumentId: string;
    };
    requestBodies: never;
    headers: never;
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
            /** @description `validation_failed` (field list in `errors`), `unsupported_content_type` or `file_too_large` */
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
             * @description The object is not acceptable and was deleted (the document becomes `rejected`). Codes:
             *     `size_mismatch`, `unsupported_file_type`, `unreadable_file`, `too_many_pages`. Calling
             *     `complete` again on a rejected document repeats the stored reason (or `rejected`).
             */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `queue_unavailable`: call complete again; or `audit_unavailable` (see AuditUnavailable) */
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
