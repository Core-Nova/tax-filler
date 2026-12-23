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
         *     allows, whether each is on for the caller, what it would be without the caller's own choice (`default`: the
         *     active firm's default, else the catalogue's) and where the value comes from (`source`: `own`, `firm` or
         *     `catalogue`). An account that never changed anything has the defaults, language `bg`, no quiet hours and no
         *     digest. `label` is in the caller's language. `digest.available` is false while the flag `notifications.digest` is off.
         */
        get: operations["getNotificationPreferences"];
        /**
         * Change language, quiet hours or channel settings
         * @description What is left out stays as it is: `locale` when absent, quiet hours when `quietHours` is absent
         *     (`{"enabled": false}` removes them), and every key and channel not in `settings`. A key not in the catalogue,
         *     a channel the key does not allow, a locked key, an unknown channel or language, or quiet hours that are not
         *     two different `HH:mm` times answer 400 `validation_failed` with the field in `errors` (codes
         *     `unknown_event_key`, `channel_not_allowed`, `setting_locked`, `unknown_channel`, `unsupported_locale`,
         *     `invalid_quiet_hours`). A setting has `enabled`, or `reset: true` to drop the caller's own choice so the firm's
         *     or the catalogue's default applies again (`enabled_required` when it has neither). `digest` switches the daily
         *     digest on at an `hour` 0 to 23 (Europe/Sofia, `invalid_digest_hour`) or off (what it held goes out on its own);
         *     `digest_unavailable` while the flag `notifications.digest` is off. Returns the preferences after the change.
         */
        put: operations["updateNotificationPreferences"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/preferences/texts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's own text settings (AF21)
         * @description `viberOptIn`: the explicit Viber opt-in (off unless switched on); with it and the flag `notifications.viber`,
         *     texts go by Viber first and by SMS when Viber cannot deliver; without it, by SMS. `stopped`: the caller's verified
         *     number asked to stop texts (STOP keyword or this setting); a stopped number gets no notice by SMS or Viber.
         *     `hasPhone`: identity-service has a verified number for the account. The number itself is never returned.
         *     503 `address_unavailable` when identity-service cannot be asked.
         */
        get: operations["getMyTextSettings"];
        /**
         * Change the caller's own text settings (AF21)
         * @description Either or both fields. `stopped: true` puts the verified number on the stop list, `stopped: false` takes it off:
         *     the only way to opt in again after a STOP. 409 `no_phone` to change `stopped` without a verified number, 503
         *     `text_settings_unavailable` without a hash key, 503 `address_unavailable` when identity-service cannot be asked.
         */
        put: operations["updateMyTextSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/controls": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's "urgent only" switch and mutes in their active firm (AF20)
         * @description Mutes that have ended are not listed. 404 without an active firm.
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
    "/v1/notifications/controls/urgent-only": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Switch "urgent only" on or off in the caller's active firm (AF20)
         * @description On: only notices the catalogue marks urgent (or security) are sent by push, SMS, Viber and e-mail. The in-app
         *     list is not affected: it shows every notice the grid allowed. Other firms are not affected.
         */
        put: operations["setNotificationUrgentOnly"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/controls/mutes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Mute a client or a conversation thread in the caller's active firm (AF20)
         * @description Adds the mute or changes its end time. `kind` is `client` (matches the `clientId` ref of a command) or `thread`
         *     (`threadId`); `until` is optional (absent: until switched off) and must be in the future and less than a year
         *     ahead. Up to 200 mutes per account and firm. 400 `validation_failed` with the field and a code
         *     (`unknown_mute_kind`, `invalid_id`, `invalid_until`, `too_many_mutes`).
         */
        put: operations["muteNotificationSource"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/controls/mutes/{kind}/{sourceId}": {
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
         * End a mute (AF20)
         * @description 404 when the caller has no such mute in their active firm.
         */
        delete: operations["unmuteNotificationSource"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/firm-defaults": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The active firm's defaults for the notification grid (AF20)
         * @description Every catalogue key with its channels: the value the firm's members get when they have not chosen
         *     (`enabled`), the catalogue default and whether the firm changed it (`overridden`). A locked key has no firm
         *     default. `label` is in the caller's language. 404 without an active firm.
         */
        get: operations["getNotificationFirmDefaults"];
        /**
         * Change the active firm's defaults for the notification grid (AF20)
         * @description Each setting has `enabled`, or `reset: true` to go back to the catalogue default. The same checks as the
         *     caller's own settings (400 `validation_failed`: `unknown_event_key`, `channel_not_allowed`, `setting_locked`,
         *     `unknown_channel`, `enabled_required`). It writes the firm's rows only: no member's own choice changes, so those
         *     who chose keep their choice and the others follow the new default.
         */
        put: operations["updateNotificationFirmDefaults"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/text-costs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the active firm's texts cost in one month (AF21)
         * @description Per channel the channel actually used (Viber, or SMS also as Viber's fallback), the messages, the parts billed
         *     (SMS: 160 GSM-7 or 70 other characters, then 153 or 67 per part; Viber: one) and the amount at the configured
         *     price, as a decimal string in the configured currency. `month` is `yyyy-mm` in Europe/Sofia (default: the current
         *     month). No account, number or text is recorded. For the firm's partners; 404 without an active firm or while
         *     `firm.notifications` is off for it; 400 `invalid_month`.
         */
        get: operations["getNotificationTextCosts"];
        put?: never;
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
    "/v1/notifications/sent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What was sent to the caller, newest first, one item per command
         * @description Behind the flag `portal.notices_page`: off, 404. Groups the caller's delivery records by command: `eventId`,
         *     the key, `at` (when the first channel was planned), `readAt` (the in-app copy, null until read: marked with
         *     `POST /v1/notifications/inbox/{id}/read`), `link` (the app path, filled from the command's ids; the audience's
         *     home when one is missing) and every channel with its delivery status and the time of that status. Delivery
         *     records hold no text and no address, so neither does this answer; the text of a key is `GET /v1/notifications/catalogue`.
         *     Paging: pass the `at` of the last item as `before` to get the next page (items first made before it). Keys the
         *     catalogue no longer has are left out. `limit` 1 to 100, default 50 (larger values are cut to 100).
         */
        get: operations["listSentNotifications"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/catalogue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The catalogue keys of one portal audience with their texts and channel defaults
         * @description Behind the flag `portal.notices_page`: off, 404. For any signed-in account (the owner in person). `audience` is
         *     `contact` (a client's portal contact) or `account` (a person's own account); `member` or anything else answers
         *     400 `validation_failed` (`unsupported_audience`), so a contact or an account never receives member-only keys.
         *     `locale` is `bg` (default) or `en` (`unsupported_locale`). `title` and `body` are the notice text, `label` the
         *     name on the settings screen, `smsText` the one line SMS and Viber carry with a link to the audience's home (null
         *     for a key that allows neither), `channels.defaults` the channels the key allows with their default. Fixed text:
         *     no names, no amounts.
         */
        get: operations["listNotificationCatalogue"];
        put?: never;
        post?: never;
        delete?: never;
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
         * @description Template, language, status, reason and times of every e-mail sent to the caller (`messages`), and the caller's
         *     preference records (`preferences`: language, quiet hours, own channel choices, e-mail categories, Viber opt-in,
         *     digest, "urgent only" and mutes per firm); never an address, a phone number, a device token, a body, a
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
    "/v1/email-preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's e-mail preferences per category (U11)
         * @description Every category of e-mail: `security` and `transactional` are never optional (`optional: false`, always on),
         *     `reminders` and `digest` can be switched off. A category the caller never changed is on. 404 while the flag
         *     `notifications.email_unsubscribe` is off.
         */
        get: operations["getEmailPreferences"];
        /**
         * Switch optional e-mail categories on or off
         * @description Categories left out stay as they are. An unknown category answers 400 `validation_failed` with `unknown_category`,
         *     a category that is not optional `setting_locked`. Returns the categories after the change. An unsubscribed
         *     category is not sent: the message log records `unsubscribed`.
         */
        put: operations["updateEmailPreferences"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/email/unsubscribe/{token}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What an unsubscribe link is for (changes nothing)
         * @description For a confirmation page or a mail scanner that opens the link: names the category and whether the account still
         *     gets it, and changes nothing. The token is the one in the `List-Unsubscribe` header of the mail: signed with an
         *     HMAC, naming account and category, valid for 90 days by default (`taxfiller.notification.email.unsubscribe-days`);
         *     a damaged, forged or expired token, or one for a category that cannot be unsubscribed, answers 400
         *     `invalid_token`. 404 while the flag `notifications.email_unsubscribe` is off.
         */
        get: operations["viewUnsubscribe"];
        put?: never;
        /**
         * One-click unsubscribe (RFC 8058, `List-Unsubscribe-Post`)
         * @description Switches the category of the token off for its account; no sign-in. The body (`List-Unsubscribe=One-Click` from a
         *     mail app) is not read. Idempotent: every repeat answers the same 200 and changes nothing more. Nothing is written
         *     for an account that was erased. Messages of that category are then recorded as `unsubscribed` and not sent;
         *     security mail is never affected. Errors as for the GET.
         */
        post: operations["unsubscribe"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/webhooks/email-events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Bounces and complaints from the mail provider (provider-neutral webhook)
         * @description One event per call, `{eventId, type, email, providerMessageId?}`; `type` is `hard_bounce`, `soft_bounce` or
         *     `complaint` (anything else, such as `delivered`, is acknowledged and ignored). A provider or its relay maps its
         *     own format to this one. Before anything of the body is read: its size (413 above 64 KiB), the signature (hex
         *     HMAC-SHA256 of `X-Timestamp`, a dot and the exact body bytes under the secret of
         *     `NOTIFICATION_EMAIL_EVENTS_SECRET`) and the time (more than five minutes off is refused), both 401
         *     `invalid_signature`; with no secret configured every call is refused the same way. 503 `suppression_unavailable`
         *     when no address hash key is configured. A malformed body is 400 `invalid_event`. A repeat of an `eventId` answers
         *     202 and does nothing. A hard bounce or a complaint puts the address on the suppression list: only an HMAC of the
         *     lower-cased address under `NOTIFICATION_ADDRESS_HASH_KEY` is stored, tied to the account of `providerMessageId`
         *     when the message log knows it; a hard bounce is never downgraded to a complaint. A soft bounce changes nothing.
         *     The list is applied by the senders while the flag `notifications.email_suppression` is on: a hard bounce stops
         *     every e-mail, a complaint every e-mail but security mail (address check, password reset, password changed, new
         *     sign-in, second factor changed); the message log records `suppressed`. The address is never logged.
         */
        post: operations["receiveEmailEvent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/webhooks/text-events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * STOP and other inbound texts from the SMS or Viber provider (provider-neutral webhook, AF21)
         * @description One event per call, `{eventId, type, phone}`; `type` `stop` (the STOP keyword or the vendor's own unsubscribe)
         *     puts the number on the stop list; any other type is acknowledged and ignored. No vendor is chosen: a relay maps
         *     the vendor's format to this one. Checked as the e-mail events: size (413 above 64 KiB), the signature (hex
         *     HMAC-SHA256 of `X-Timestamp`, a dot and the exact body under `NOTIFICATION_TEXT_EVENTS_SECRET`) and the time
         *     (more than five minutes off), both 401 `invalid_signature` (every call while no secret is configured); 503
         *     `text_events_unavailable` without `NOTIFICATION_ADDRESS_HASH_KEY`; 400 `invalid_event` for a malformed body. A
         *     repeat of an `eventId` (kept 30 days) answers 202 and does nothing. Only an HMAC of the number is stored; the
         *     number is never logged. A stopped number gets no notice by SMS or Viber until the person switches texts on again
         *     in their settings.
         */
        post: operations["receiveTextEvent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The e-mail templates with their languages, category and sample values (X18)
         * @description Admin panel. Every template of the service with its languages, category (`security`, `transactional`,
         *     `reminders`, `digest`) and parameters; `sample` is the synthetic value the preview uses, never a person's data.
         *     ADMIN in person with a second factor (`admin.templates.read`). 404 while the flag `admin.email_templates` is off.
         */
        get: operations["adminListTemplates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/templates/{name}/{locale}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One template rendered with its sample values (X18)
         * @description Subject, HTML and plain text, rendered like a real mail but with the sample values of `params.yaml`. 404
         *     `template_not_found` or `locale_not_found`; 404 while the flag `admin.email_templates` is off.
         */
        get: operations["adminPreviewTemplate"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/templates/{name}/{locale}/test-send": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send one template's sample mail to the caller's own verified address (X18)
         * @description The address is the caller's own (token `sub`), looked up through identity-service for this one send; it is not
         *     a request field and is never returned or logged. The subject starts with `[TEST] ` and the mail carries the header
         *     `X-Taxfiller-Test: 1`. At most 5 an hour per admin (429 `rate_limited`). 409 `no_verified_address`; 503
         *     `address_unavailable` (identity away); 502 `send_failed` (provider). `admin.templates.send`, ADMIN in person with
         *     a second factor. 404 while the flag `admin.email_templates` is off.
         */
        post: operations["adminTestSendTemplate"];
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
            /** @description What it would be without the caller's own choice: the active firm's default, else the catalogue default */
            default: boolean;
            /**
             * @description Where `enabled` comes from
             * @enum {string}
             */
            source: "own" | "firm" | "catalogue";
        };
        NotificationSetting: {
            /** @example conversation.mention */
            eventKey: string;
            /** @enum {string} */
            audience: "member" | "contact" | "account";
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
            digest: components["schemas"]["Digest"];
            notifications: components["schemas"]["NotificationSetting"][];
            /** @description How the newest delivery on each channel (not in-app) ended for the caller (AF22); a channel never used is absent */
            deliveries?: components["schemas"]["ChannelDelivery"][];
        };
        /** @description The newest delivery of the caller on one channel. `dead`: every attempt failed (dead letter); `failed`: the provider refused for good. Codes only. */
        ChannelDelivery: {
            /** @enum {string} */
            channel: "email" | "push" | "sms" | "viber";
            /** @enum {string} */
            status: "sent" | "retrying" | "failed" | "dead";
            /** @description A code (`http_503`, `provider_unreachable`, ...); never a provider text, an address or a number */
            failure?: string;
            /** Format: date-time */
            at: string;
        };
        /** @description The daily e-mail digest of non-urgent notices (AF20; flag `notifications.digest`) */
        Digest: {
            /** @description false while the flag is off: the digest cannot be chosen */
            available: boolean;
            enabled: boolean;
            /** @description When `enabled`: the hour (Europe/Sofia) from which the day's digest is sent */
            hour?: number;
        };
        DigestChange: {
            enabled: boolean;
            /** @description Required when `enabled` is true */
            hour?: number;
        };
        /** @description One switch: `enabled`, or `reset: true` (drops the own choice or, in firm defaults, the firm's default). Neither: 400 `enabled_required`. */
        SettingChange: {
            eventKey: string;
            /** @description A channel code (`Channel`); anything else is 400 `unknown_channel` */
            channel: string;
            enabled?: boolean;
            /** @default false */
            reset: boolean;
        };
        Mute: {
            /** @enum {string} */
            kind: "client" | "thread";
            /** Format: uuid */
            sourceId: string;
            /**
             * Format: date-time
             * @description null: until switched off
             */
            until?: string | null;
        };
        Controls: {
            urgentOnly: boolean;
            mutes: components["schemas"]["Mute"][];
        };
        UrgentOnly: {
            enabled: boolean;
        };
        MuteRequest: {
            /** @description `client` or `thread`; anything else is 400 `unknown_mute_kind` */
            kind: string;
            /** @description The client group or thread id; not an id is 400 `invalid_id` */
            sourceId: string;
            /**
             * Format: date-time
             * @description In the future and less than a year ahead
             */
            until?: string;
        };
        FirmDefaultChannel: {
            channel: components["schemas"]["Channel"];
            /** @description What members get who have not chosen */
            enabled: boolean;
            catalogueDefault: boolean;
            /** @description Whether the firm changed the catalogue default */
            overridden: boolean;
        };
        FirmDefaultSetting: {
            eventKey: string;
            /** @enum {string} */
            audience: "member" | "contact" | "account";
            label: string;
            locked: boolean;
            channels: components["schemas"]["FirmDefaultChannel"][];
        };
        FirmDefaults: {
            notifications: components["schemas"]["FirmDefaultSetting"][];
        };
        FirmDefaultsUpdate: {
            settings?: components["schemas"]["SettingChange"][];
        };
        PreferencesUpdate: {
            /** @enum {string} */
            locale?: "bg" | "en";
            quietHours?: components["schemas"]["QuietHours"];
            digest?: components["schemas"]["DigestChange"];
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
            /**
             * @description The Updates tab of the firm workspace the notice is listed under besides All (AF45), from the catalogue
             *     (`updates:`); `all` for a notice listed under All only (a contact's or an account's own notice). A server
             *     older than AF45 leaves the field out: the client then guesses the tab from the event key.
             * @enum {string}
             */
            audience?: "team" | "clients" | "all";
        };
        Inbox: {
            items: components["schemas"]["InboxItem"][];
        };
        SentChannel: {
            /** @enum {string} */
            channel: "email" | "push" | "sms" | "viber" | "in_app";
            /** @enum {string} */
            status: "scheduled" | "sending" | "retrying" | "sent" | "failed" | "dead" | "skipped" | "held";
            /**
             * Format: date-time
             * @description When the delivery last changed
             */
            at: string;
        };
        SentItem: {
            /** Format: uuid */
            eventId: string;
            eventKey: string;
            /** Format: date-time */
            at: string;
            /**
             * Format: date-time
             * @description When the in-app copy was read; null if unread or no in-app copy
             */
            readAt?: string | null;
            /**
             * Format: uuid
             * @description The in-app copy's id in the inbox (the id `POST /v1/notifications/inbox/{id}/read` takes); null when the notice has no in-app delivery
             */
            inboxItemId?: string | null;
            /** @description App path to open */
            link: string;
            channels: components["schemas"]["SentChannel"][];
        };
        SentList: {
            items: components["schemas"]["SentItem"][];
        };
        NoticeCatalogueKey: {
            key: string;
            label: string;
            title: string;
            body: string;
            smsText?: string | null;
            channels: {
                /** @description Each channel the key allows with its default (`email`, `push`, `sms`, `viber`, `in_app`) */
                defaults: {
                    [key: string]: boolean;
                };
            };
        };
        NoticeCatalogue: {
            keys: components["schemas"]["NoticeCatalogueKey"][];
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
            preferences?: components["schemas"]["PreferenceExport"];
        };
        /**
         * @description Every preference record of the caller (AX11). The firm's own defaults are not listed (they belong to the firm).
         *     No device token, number or address; a mute names a client or thread by id only.
         */
        PreferenceExport: {
            /** @description The chosen language; null when none was chosen */
            locale: string | null;
            /** @description Start and end as HH:mm (Europe/Sofia); null when there are none */
            quietHours: {
                /** @example 22:00 */
                start: string;
                /** @example 07:00 */
                end: string;
            } | null;
            /** @description The caller's own choices per key and channel (defaults are not listed) */
            channels: {
                eventKey: string;
                /** @enum {string} */
                channel: "email" | "push" | "sms" | "viber" | "in_app";
                enabled: boolean;
            }[];
            /** @description Every e-mail category; a category never changed is on */
            email: {
                /** @enum {string} */
                category: "security" | "transactional" | "reminders" | "digest";
                enabled: boolean;
            }[];
            texts: {
                viberOptIn: boolean;
            };
            /** @description The daily digest; null when it is off */
            digest: {
                hour: number;
            } | null;
            urgentOnly: {
                /** Format: uuid */
                firmId: string;
                urgentOnly: boolean;
            }[];
            mutes: {
                /** Format: uuid */
                firmId: string;
                /** @enum {string} */
                kind: "client" | "thread";
                /**
                 * Format: uuid
                 * @description The client or thread id; nothing else about it
                 */
                id: string;
                /** Format: date-time */
                until: string | null;
            }[];
        };
        AdminTemplateList: {
            items: components["schemas"]["AdminTemplate"][];
        };
        AdminTemplate: {
            /** @example verify_email */
            name: string;
            /** @enum {string} */
            category: "security" | "transactional" | "reminders" | "digest";
            locales: ("bg" | "en")[];
            params: components["schemas"]["AdminTemplateParam"][];
        };
        AdminTemplateParam: {
            name: string;
            /** @enum {string} */
            kind: "link" | "first_name" | "date" | "counts" | "code";
            /** @description The synthetic value the preview uses */
            sample: string;
        };
        AdminTemplatePreview: {
            name: string;
            /** @enum {string} */
            locale: "bg" | "en";
            subject: string;
            /** @description The HTML mail; the admin app shows it in a sandboxed frame */
            html: string;
            text: string;
        };
        AdminTestSend: {
            name: string;
            /** @enum {string} */
            locale: "bg" | "en";
            /** @enum {string} */
            status: "sent";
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
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch" | "filer_not_authorised";
        /** @description A 403 from the permission check */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
        };
        EmailCategoryState: {
            /** @enum {string} */
            category: "security" | "transactional" | "reminders" | "digest";
            /** @description false: always sent, cannot be switched off */
            optional: boolean;
            enabled: boolean;
        };
        EmailPreferences: {
            categories: components["schemas"]["EmailCategoryState"][];
        };
        EmailPreferencesUpdate: {
            settings?: {
                category: string;
                enabled: boolean;
            }[];
        };
        /** @description Names the category only, never the account or an address. */
        Unsubscribe: {
            /** @enum {string} */
            category: "reminders" | "digest";
            /** @description Whether the account still gets this category */
            subscribed: boolean;
        };
        TextEvent: {
            /** @description The provider's id of the event; a repeat does nothing */
            eventId: string;
            /** @description `stop`; other values are ignored */
            type: string;
            /** @description The number in E.164; hashed for the stop list and never stored or logged */
            phone: string;
        };
        TextSettings: {
            viberOptIn: boolean;
            stopped: boolean;
            hasPhone: boolean;
        };
        TextSettingsUpdate: {
            viberOptIn?: boolean;
            stopped?: boolean;
        };
        TextCosts: {
            /** @description yyyy-mm */
            month: string;
            /** Format: date-time */
            from: string;
            /** Format: date-time */
            until: string;
            lines: {
                /** @enum {string} */
                channel: "sms" | "viber";
                messages: number;
                segments: number;
                /** @description Decimal */
                amount: string;
                currency: string;
            }[];
        };
        EmailEvent: {
            /** @description The provider's id of the event; a repeat does nothing */
            eventId: string;
            /** @description hard_bounce, soft_bounce or complaint; other values are ignored */
            type: string;
            /** @description The address; used for the lookup and never stored or logged */
            email: string;
            /** @description The provider id the message log holds, to find the account */
            providerMessageId?: string;
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /**
             * @description Stable: unauthenticated, invalid_token, validation_failed, invalid_device_token, invalid_platform,
             *     push_unavailable, invalid_signature, payload_too_large, invalid_event, suppression_unavailable, not_found, a deny reason, internal_error.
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
    parameters: {
        /** @description The signed token of the `List-Unsubscribe` link */
        UnsubscribeToken: string;
    };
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
    getMyTextSettings: {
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
                    "application/json": components["schemas"]["TextSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    updateMyTextSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TextSettingsUpdate"];
            };
        };
        responses: {
            /** @description The settings after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TextSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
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
                    "application/json": components["schemas"]["Controls"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    setNotificationUrgentOnly: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UrgentOnly"];
            };
        };
        responses: {
            /** @description The controls after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Controls"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    muteNotificationSource: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MuteRequest"];
            };
        };
        responses: {
            /** @description The controls after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Controls"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    unmuteNotificationSource: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                kind: "client" | "thread";
                sourceId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unmuted */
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
    getNotificationFirmDefaults: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The firm's defaults */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmDefaults"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    updateNotificationFirmDefaults: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmDefaultsUpdate"];
            };
        };
        responses: {
            /** @description The firm's defaults after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmDefaults"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    getNotificationTextCosts: {
        parameters: {
            query?: {
                month?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The month's sums */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TextCosts"];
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
    listSentNotifications: {
        parameters: {
            query?: {
                limit?: number;
                /** @description An instant (ISO 8601, UTC); a value that is not one answers 400 `validation_failed` (`invalid_before`) */
                before?: string;
            };
            header?: never;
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
                    "application/json": components["schemas"]["SentList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    listNotificationCatalogue: {
        parameters: {
            query: {
                audience: "contact" | "account";
                locale?: "bg" | "en";
            };
            header?: never;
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
                    "application/json": components["schemas"]["NoticeCatalogue"];
                };
            };
            400: components["responses"]["Problem"];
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
    getEmailPreferences: {
        parameters: {
            query?: never;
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
                    "application/json": components["schemas"]["EmailPreferences"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    updateEmailPreferences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EmailPreferencesUpdate"];
            };
        };
        responses: {
            /** @description The categories after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailPreferences"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
        };
    };
    viewUnsubscribe: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The signed token of the `List-Unsubscribe` link */
                token: components["parameters"]["UnsubscribeToken"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The category of the link */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Unsubscribe"];
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
        };
    };
    unsubscribe: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The signed token of the `List-Unsubscribe` link */
                token: components["parameters"]["UnsubscribeToken"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unsubscribed (also when it already was) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Unsubscribe"];
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
        };
    };
    receiveEmailEvent: {
        parameters: {
            query?: never;
            header: {
                /** @description HMAC-SHA256 of `X-Timestamp`, a dot and the raw body under the provider secret, hex */
                "X-Signature": string;
                /** @description When the provider sent it (ISO 8601 with offset); signed together with the body */
                "X-Timestamp": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EmailEvent"];
            };
        };
        responses: {
            /** @description Taken in, or a repeat, or a type that is ignored */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            413: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    receiveTextEvent: {
        parameters: {
            query?: never;
            header: {
                /** @description HMAC-SHA256 of `X-Timestamp`, a dot and the raw body under the provider secret, hex */
                "X-Signature": string;
                /** @description When the provider sent it (ISO 8601 with offset); signed together with the body */
                "X-Timestamp": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TextEvent"];
            };
        };
        responses: {
            /** @description Taken in, or a repeat, or a type that is ignored */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            413: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    adminListTemplates: {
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
                    "application/json": components["schemas"]["AdminTemplateList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    adminPreviewTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                name: string;
                locale: "bg" | "en";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The rendered mail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminTemplatePreview"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    adminTestSendTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                name: string;
                locale: "bg" | "en";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Handed to the mail provider */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminTestSend"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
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
