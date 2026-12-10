/**
 * GENERATED from contracts/openapi/notification.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/notifications/preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's language, quiet hours and channel settings for every catalogue key
         * @description Every catalogue key is listed (member and portal keys alike: one account can be both), with the channels it
         *     allows, whether each is on for the caller and the catalogue default. An account that never changed anything
         *     has the defaults, language `bg` and no quiet hours. `label` is in the caller's language.
         */
        get: operations["getNotificationPreferences"];
        /**
         * Change language, quiet hours or channel settings
         * @description What is left out stays as it is: `locale` when absent, quiet hours when `quietHours` is absent
         *     (`{"enabled": false}` removes them), and every key and channel not in `settings`. A key not in the catalogue,
         *     a channel the key does not allow, a locked key, an unknown channel or language, or quiet hours that are not
         *     two different `HH:mm` times answer 400 `validation_failed` with the field in `errors` (codes
         *     `unknown_event_key`, `channel_not_allowed`, `setting_locked`, `unknown_channel`, `unsupported_locale`,
         *     `invalid_quiet_hours`). Returns the preferences after the change.
         */
        put: operations["updateNotificationPreferences"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/devices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The caller's registered push devices (never the tokens) */
        get: operations["listNotificationDevices"];
        put?: never;
        /**
         * Register or refresh this app install's Expo push token
         * @description The app calls it after sign-in and whenever Expo hands out a token. A token not seen before is stored sealed
         *     (AES-256-GCM) and answers 201; a known token answers 200 with the same `id`, records that it was seen and moves
         *     the device to the caller (a device belongs to whoever signed in last). Keep the `id` to remove the device on
         *     sign-out. A token that is not `ExponentPushToken[...]` or `ExpoPushToken[...]` is 400 `invalid_device_token`, an
         *     unknown platform 400 `invalid_platform`. 503 `push_unavailable` when no token key is configured behind https.
         */
        post: operations["registerNotificationDevice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/devices/{id}": {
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
         * Remove a push device (sign-out)
         * @description 404 when the id is not one of the caller's devices.
         */
        delete: operations["removeNotificationDevice"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/inbox": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's in-app notices, newest first
         * @description Sent in-app notices with their catalogue text in the caller's current language and the app path to open
         *     (filled from the command's ids; the audience's home when one is missing). `limit` 1 to 100, default 50.
         */
        get: operations["listNotificationInbox"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/inbox/{id}/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark one in-app notice read
         * @description Idempotent (the first read time is kept). 404 when the id is not one of the caller's in-app notices.
         */
        post: operations["markNotificationRead"];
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
         * The caller's e-mail log for "download my data" (M14)
         * @description Template, language, status, reason and times of every e-mail sent to the caller; never an address, a body, a
         *     provider id or failure text. Owner in person only. `Cache-Control: no-store`. Flow: events/export.md.
         */
        get: operations["exportMyMessages"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/dev/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** E-mail template list for previews (profiles `dev` and `local` only) */
        get: operations["listDevTemplates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/dev/templates/{name}/{locale}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One e-mail template rendered with its sample parameters (profiles `dev` and `local` only) */
        get: operations["previewDevTemplate"];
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
        /** @enum {string} */
        Channel: "email" | "push" | "sms" | "viber" | "in_app";
        /** @description Quiet hours in Europe/Sofia. `start` after `end` spans midnight (22:00 to 07:00). */
        QuietHours: {
            /** @description false: none (start and end are ignored) */
            enabled: boolean;
            /** @example 22:00 */
            start?: string;
            /** @example 07:00 */
            end?: string;
        };
        ChannelState: {
            channel: components["schemas"]["Channel"];
            /** @description On for the caller */
            enabled: boolean;
            /** @description The catalogue default */
            default: boolean;
        };
        NotificationSetting: {
            /** @example conversation.mention */
            eventKey: string;
            /** @enum {string} */
            audience: "member" | "contact";
            /** @description Name for the settings screen in the caller's language */
            label: string;
            /** @description true: the channels cannot be switched (security notices) */
            locked: boolean;
            /** @description The channels this key may use; others are never used for it */
            channels: components["schemas"]["ChannelState"][];
        };
        Preferences: {
            /** @enum {string} */
            locale: "bg" | "en";
            /** @example Europe/Sofia */
            timeZone: string;
            quietHours: components["schemas"]["QuietHours"];
            notifications: components["schemas"]["NotificationSetting"][];
        };
        SettingChange: {
            eventKey: string;
            /** @description A channel code (`Channel`); anything else is 400 `unknown_channel` */
            channel: string;
            enabled: boolean;
        };
        PreferencesUpdate: {
            /** @enum {string} */
            locale?: "bg" | "en";
            quietHours?: components["schemas"]["QuietHours"];
            settings?: components["schemas"]["SettingChange"][];
        };
        DeviceRegistration: {
            /**
             * @description The Expo push token of this install. Stored sealed; never returned or logged.
             * @example ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]
             */
            token: string;
            /** @enum {string} */
            platform: "ios" | "android" | "web";
        };
        Device: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            platform: "ios" | "android" | "web";
            /** Format: date-time */
            registeredAt: string;
            /** Format: date-time */
            lastSeenAt: string;
        };
        DeviceList: {
            devices: components["schemas"]["Device"][];
        };
        InboxItem: {
            /** Format: uuid */
            id: string;
            eventKey: string;
            /** @description Catalogue text in the caller's language */
            title: string;
            /** @description Catalogue text in the caller's language */
            body: string;
            /** @description App path to open (`/firm/jobs/{id}`, `/portal/requests/{id}`) */
            path: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            readAt?: string | null;
        };
        Inbox: {
            items: components["schemas"]["InboxItem"][];
        };
        MessageExport: {
            messages: {
                template: string;
                locale: string;
                /** @enum {string} */
                status: "pending" | "sent" | "failed" | "refused" | "dead";
                reason?: string | null;
                /** Format: date-time */
                requestedAt: string;
                /** Format: date-time */
                updatedAt: string;
            }[];
        };
        TemplateSummary: {
            name: string;
            locales: string[];
            params: {
                name: string;
                /** @enum {string} */
                kind: "link" | "first_name" | "date";
            }[];
        };
        VersionInfo: {
            /** @example notification-service */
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
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ";
        /** @description A 403 from the permission check */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /**
             * @description Stable: unauthenticated, invalid_token, validation_failed, invalid_device_token, invalid_platform,
             *     push_unavailable, not_found, a deny reason, internal_error.
             */
            code: string;
            detail?: string;
            requestId?: string;
            errors?: {
                field: string;
                code: string;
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
    getNotificationPreferences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The preferences */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Preferences"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    updateNotificationPreferences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PreferencesUpdate"];
            };
        };
        responses: {
            /** @description The preferences after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Preferences"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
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
                    "application/json": components["schemas"]["DeviceList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    registerNotificationDevice: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeviceRegistration"];
            };
        };
        responses: {
            /** @description A known device, refreshed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Device"];
                };
            };
            /** @description A new device */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Device"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    removeNotificationDevice: {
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
            /** @description Removed */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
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
                    "application/json": components["schemas"]["Inbox"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    markNotificationRead: {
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
            /** @description Marked read */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    exportMyMessages: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's messages */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MessageExport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
    listDevTemplates: {
        parameters: {
            query?: never;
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
                    "application/json": components["schemas"]["TemplateSummary"][];
                };
            };
        };
    };
    previewDevTemplate: {
        parameters: {
            query?: {
                format?: "html" | "txt";
            };
            header?: never;
            path: {
                name: string;
                locale: "bg" | "en";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The rendered template */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                    "text/plain": string;
                };
            };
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
