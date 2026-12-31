/**
 * GENERATED from contracts/openapi/identity.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Register an account
         * @description Always answers 202 with the same body, whether or not the address was already registered,
         *     so the endpoint cannot be used to find out who has an account. A verification e-mail is
         *     requested through notification-service (`notify.email.requested`). Publishes `user.registered`.
         *     Public: no token, exempt from CSRF. `acceptTerms: true` records the consents `terms` and `privacy` at the
         *     versions in force with `channel` (D15); `false` is refused (400 `terms_not_accepted`); left out (an older
         *     client) the account has no consents and is asked after sign-in (`requiresAcceptance`).
         *
         *     AF56, flag `portal.self_signup` (off: `origin`, `displayName` and `newsConsent` are ignored as unknown fields are):
         *     `origin` names the firm's public page the sign-up came from. A new or unverified address keeps it until the address
         *     is verified (a repeated sign-up replaces it and sends the link again within the resend limits); a verified address
         *     is not changed, and is mailed `firm_join_existing` (link `<web app>/firms/by-id/<firmId>/join`, at most one a minute
         *     and five a day; the mail never carries `origin.slug`, which identity cannot tie to the firm). An origin naming a firm
         *     identity does not know is dropped. The answer and
         *     its timing are the same in every case (a known address pays one password hash too). A malformed origin is 400
         *     `invalid_origin` (the field named in `detail`, never the value). With the flag on, sign-ups are rate limited per
         *     typed address (3 an hour) and per client address (`X-Client-Ip` from the BFF, else the caller's; 20 an hour); over
         *     a limit the answer is the same 202 and nothing is made or sent.
         */
        post: operations["registerUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm an e-mail address with the token from the link
         * @description Public. Publishes `user.verified` the first time a link is used. AF56 (flag `portal.self_signup`): when the account
         *     signed up from a firm's public page, also writes `identity.firm.self_signup_verified.v1` (ids only) through the
         *     outbox in the same transaction; practice-service then reads the sign-up at `GET /v1/internal/self-signups/{signupId}`.
         */
        post: operations["verifyEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/password-reset/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask for a password-reset link by e-mail
         * @description Public, called by the BFF; exempt from CSRF. Always answers 202 with the same body, whether or not the
         *     address has an account, whether or not the account is verified and whether or not a rate limit was hit,
         *     so it cannot be used to find out who has an account. For an existing, verified, not deleted account within
         *     the limits a single-use token is created (32 random bytes, only its SHA-256 stored, valid 30 minutes; older
         *     open tokens of the account are ended) and `notify.email.requested` is published with the template
         *     `password_reset` and the param `link` (`<public base URL>/reset-password?token=...`). Limits (window of
         *     60 minutes, counted in the database): 3 requests per address and 10 per client address; over a limit
         *     nothing is sent and the answer is unchanged. The client address is taken from the `X-Client-Ip` header
         *     (set by the BFF), else the caller's own address. Publishes no user event.
         */
        post: operations["requestPasswordReset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/password-reset/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Set a new password with the token from the reset link
         * @description Public, called by the BFF; exempt from CSRF. The token must exist, be unused and not expired
         *     (otherwise `invalid_token`, checked before the password). The new password follows the registration
         *     rules (10 to 128 characters, not the address, not an obvious choice, at least 5 different characters);
         *     a weak password is refused with `weak_password` and the token is NOT spent, so the person can try again.
         *     On success: the new Argon2id hash is stored, the token is marked used (it works once) and every other
         *     open reset token of the account is ended, the failed-login counter and its lock are cleared, and every
         *     session of the account is revoked (refresh tokens; access tokens already issued live out their
         *     10 minutes). An account with a second factor still needs it at the next sign-in. Publishes no user event.
         */
        post: operations["confirmPasswordReset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The account the token belongs to */
        get: operations["getMe"];
        put?: never;
        post?: never;
        /**
         * Delete the account and erase its data everywhere (M14)
         * @description The account owner in person only, with the current password typed again (there is no
         *     `auth_time` claim in the access tokens, so a recent sign-in cannot be checked instead). Wrong
         *     passwords count like failed sign-ins: five lock the confirmation for 15 minutes (429).
         *
         *     An account without a password (made through Google) leaves `password` out and proves the person with
         *     a fresh sign-in of its linked Google account instead (`POST /v1/users/me/reauthentication`): the proof
         *     is taken once, must come from the same session as this token (`sid`) and lives 5 minutes; without
         *     one the answer is 403 `reauthentication_required`. An account with a password that leaves it out
         *     gets 400 `validation_failed`.
         *
         *     In one transaction the account becomes a tombstone: only the id and the deletion time stay;
         *     the e-mail is replaced by `deleted:<id>`, the password hash by an unusable value; one-time
         *     links, consents, second factor, recovery codes and roles are deleted; `user.deleted
         *     {eventId, occurredAt, userId}` is written to the outbox. Then every session (refresh token)
         *     of the account is ended. Access tokens already issued stay valid until they expire (at most
         *     10 minutes) but no longer find the account here. Services erase their data on `user.deleted`
         *     and confirm with `user.erasure_completed`; `GET /v1/users/{id}/erasure` shows the progress.
         *     Signing in afterwards fails like an unknown account; the address can be registered again.
         */
        delete: operations["deleteMe"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/reauthentication": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Prove the person again before deleting an account without a password (ADR 0002 follow-up)
         * @description Answers the identity page the browser opens (`/login/google/confirm?ticket=...`, `Cache-Control: no-store`). The
         *     ticket is 32 random bytes, single use, 10 minutes, only its SHA-256 stored, and bound to this token's session
         *     (`sid`); a new start replaces an open one. The page needs no identity session: a form post uses the ticket up, the
         *     browser signs in at Google (`prompt=select_account`) and comes back to `<web app>/account/security?deletion=reauthenticated`,
         *     or `?deletion=<reason>` (`google_other_account`: not the linked Google account; `google_unverified`, `google_cancelled`,
         *     `google_unavailable`, `google_failed`). The browser's own identity sign-in is left as it was. The proof then lets
         *     `DELETE /v1/users/me` without a password from the same session within 5 minutes, once.
         *
         *     The phone app sends an `AppReturn` body: the page address then carries `return_to` and `state`, and the system
         *     browser comes back to `<returnTo>?deletion=<value>&state=<state>` instead of the web app (the page's "cancel" too,
         *     with `google_cancelled`). Without a body the way back is the web app, as before.
         */
        post: operations["startReauthentication"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/reauthentication/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Type the password again so this session counts as signed in recently (G17)
         * @description The owner in person confirms the current password; the token's session (`sid`) then counts as signed in recently
         *     for 5 minutes, which starting a Google link, unlinking Google, starting a second-factor enrolment and replacing the
         *     recovery codes need (else 403 `reauthentication_required`). A sign-in counts from the moment the browser signed
         *     in (single sign-on keeps that time), so a session that rode on an older browser sign-in needs this first. A
         *     confirmation with Google (`POST /v1/users/me/reauthentication`) counts the same. Wrong passwords count like
         *     failed sign-ins (five lock the account for 15 minutes). `Cache-Control: no-store`.
         */
        post: operations["reauthenticateWithPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Change the password while signed in (G17a)
         * @description The owner in person sets a new password. The current password is not asked: the token's session (`sid`) must have
         *     signed in or re-authenticated within the last 5 minutes (else 403 `reauthentication_required`; the client asks for
         *     the password through `POST /v1/users/me/reauthentication/password` and tries again). The new password follows the
         *     registration rules (length 10 to 128, not the address, not a common choice). Afterwards every other session of the
         *     account ends (their ids are answered so the BFF ends its sessions of them), this one stays, open password-reset
         *     links end and the `password_changed` notice goes to the account's address. `Cache-Control: no-store`.
         */
        post: operations["changeMyPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/email-change": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask to change the account's e-mail (G17a)
         * @description The owner in person names a new address; needs a recent sign-in of the token's session as the password change does.
         *     A single-use link (`<web app>/account?emailChange=<token>`, 24 hours, template `email_change_confirm`) goes to the
         *     NEW address; nothing changes until it is confirmed. A new request ends the older open one. Like registration, the
         *     answer is the same whether or not another account has the address: a taken address, or one asked for 3 times in
         *     the last hour by any account, simply gets no link. An account may ask 3 times an hour (429 after that). The
         *     address is never logged. `Cache-Control: no-store`.
         */
        post: operations["requestMyEmailChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/email-change/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm an e-mail change with the link sent to the new address (G17a)
         * @description The owner in person, signed in to the same account, sends the token of the link. The address switches (verified),
         *     every other session ends (their ids are answered), open password-reset links end and the `email_changed_notice`
         *     goes to the OLD address. Recorded in the audit trail as the owner's `account.manage` decision (ids only).
         *     `Cache-Control: no-store`.
         */
        post: operations["confirmMyEmailChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/phone": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The account's phone number and whether it is verified (AF21)
         * @description The owner in person. `number` is null when the account has none; `verified` is true once its code was confirmed;
         *     `codeExpiresAt` is set while a code for an unverified number still works. Behind the flag `identity.phone_number`
         *     (off: 404 `not_found`). `Cache-Control: no-store`.
         */
        get: operations["getMyPhone"];
        /**
         * Set the account's phone number and text it a code (AF21)
         * @description The owner in person names a number in E.164 (`+` and 7 to 15 digits, nothing else); needs a recent sign-in of the
         *     token's session, as the e-mail change does. The number is stored unverified (a change of number un-verifies it at
         *     once) and a 6-digit code (10 minutes, single use, 5 tries, only a keyed hash stored) is texted through
         *     notification-service (`notify.sms.requested`, template `verify_phone`, the code only). Limits: one code a minute
         *     and 5 a day per account (429), 5 a day per number by any account (past that nothing is texted and the answer is
         *     the same). The number is never logged. Behind the flag `identity.phone_number` (off: 404). `Cache-Control: no-store`.
         */
        put: operations["setMyPhone"];
        post?: never;
        /**
         * Remove the account's phone number (AF21)
         * @description The owner in person, at any time and without a recent sign-in; any open code ends. The same answer when there was
         *     no number. Behind the flag `identity.phone_number` (off: 404).
         */
        delete: operations["removeMyPhone"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/phone/code": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Text a new code for the unverified number (AF21)
         * @description Ends the open code and texts a new one, under the same limits as setting the number. Behind the flag
         *     `identity.phone_number` (off: 404). `Cache-Control: no-store`.
         */
        post: operations["resendMyPhoneCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/phone/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm the number with the texted code (AF21)
         * @description The owner in person sends the code; the number becomes verified and from then on is given to notification-service
         *     for SMS and Viber notices. Attempts are counted before the code is compared; the fifth wrong one ends the code
         *     (429 `too_many_attempts`, ask for a new one). A code works once. Behind the flag `identity.phone_number`
         *     (off: 404). `Cache-Control: no-store`.
         */
        post: operations["confirmMyPhone"];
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
         * The account's own data for "export my data" (M14, GDPR art. 15 and 20)
         * @description The BFF joins this with the exports of the other services into one file
         *     (`contracts/events/export.md`). Holds the account, its consents, a summary of the signed-in devices
         *     (device label and times, no session id, no address), whether a second factor is set up as yes or
         *     no, and the phone number with the time it was verified (AF21; null without one). V49: also the linked Google account
         *     (its id and the time), the accountant profile, the access the person gave (also ended) and the accountant documents
         *     they accepted. Never the password hash, the second-factor secret, recovery codes or any token. `no-store`.
         */
        get: operations["exportMyAccount"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/consents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My consents (D15)
         * @description Every configured purpose (`taxfiller.identity.consents.purposes`: today `terms` and `privacy`, both required and
         *     not withdrawable, and V13 `health_data`, the explicit consent to health data under Art. 9(2)(a) GDPR, optional,
         *     withdrawable, with a version of its own and no document) with the version of the document in force and the account's newest decision on it, and the
         *     whole append-only history, newest first. `requiresAcceptance` is true when a required purpose has no consent that
         *     counts for the version in force (never decided, withdrawn, or an older version): the client then asks for the new
         *     version. V07: a consent to an earlier version still counts when the version in force is not material and lists it
         *     as still accepted; and until the version's `effectiveDate` an account that consented to an earlier version is not
         *     asked yet (it gets the `terms_changed` e-mail 14 days before, for the terms also when the version is not material; V16: an account told later is asked no sooner than
         *     14 days after its e-mail). An account that accepted earlier terms is asked for new ones only after one calendar month
         *     from its e-mail, or from the day they apply if that is later (without an e-mail on record the month counts from
         *     `effectiveDate`; ЗЗП чл. 147б, ал. 2 and 3). Each purpose names its `document`, the
         *     `effectiveDate`, the day it applies to this account (`appliesOn`), whether the version is `material` and what changed (`changes`, per language).
         */
        get: operations["listMyConsents"];
        put?: never;
        /**
         * Give or withdraw one consent (D15)
         * @description Appends one decision; the same decision on the same version as the newest one adds nothing. A consent is given
         *     only to the version in force (409 `outdated_version`); a required purpose cannot be withdrawn (409
         *     `withdrawal_not_allowed`: the way out is deleting the account). `channel` (`web` or `app`, default `web`) is
         *     set by the BFF from the client platform. Answers the new state. V13: every recorded decision is announced as
         *     `user.consent_decided` (contracts/asyncapi/events.yaml) in the same transaction; withdrawing `health_data` makes
         *     filing-service delete the health answers of the account's own returns. The client asks for `health_data` on its
         *     own screen before any disability question or upload, never bundled with the terms.
         */
        post: operations["decideMyConsent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/legal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The legal documents in force (V05, public)
         * @description Every legal document identity serves, in the order of docs/legal/versions.yaml (the one place a version is
         *     written), with the version in force, the date it is in force from (null while a draft) and its languages. No token.
         *     `Cache-Control: public, max-age=300, must-revalidate`.
         */
        get: operations["listLegalDocuments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/legal/{document}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One legal document in force, as Markdown (V05, public)
         * @description The Markdown of the document in force, packaged at build time from docs/legal (`<file>.<lang>.md`). The language
         *     is `lang` when given; else the best supported match of `Accept-Language`; else `bg`. The body is Markdown, not a
         *     JSON envelope: the version and date travel in headers. `Legal-Version` is the version a consent to the matching
         *     purpose records (`terms`, `privacy`; GET /v1/users/me/consents `currentVersion`), so a client accepts exactly what
         *     it showed. The ETag is `"<document>-<lang>-<version>"`; a matching `If-None-Match` answers 304. Unknown document
         *     404 `legal_document_not_found`; an unsupported `lang` 404 `legal_language_not_found` (an unmatched
         *     `Accept-Language` falls back to `bg` instead). No token.
         */
        get: operations["getLegalDocument"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/mfa": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Whether a second factor is active and how many recovery codes are left */
        get: operations["getMfaStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/mfa/enrol": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start enrolling an authenticator app
         * @description Returns the same pending secret until it is confirmed. The client draws the QR code from `otpauthUri`.
         */
        post: operations["beginMfaEnrolment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/mfa/activate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm the first code and receive the recovery codes
         * @description The ten recovery codes are shown only in this response.
         */
        post: operations["activateMfa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/mfa/recovery-codes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Replace the recovery codes (needs a current code) */
        post: operations["regenerateRecoveryCodes"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My signed-in clients (D11)
         * @description One entry per refresh-token session of the token's account: when it began, when it was last
         *     used (each refresh counts) and a coarse device label ("Chrome on Windows") taken from the
         *     User-Agent when the sign-in began. No IP address and no raw User-Agent are kept or returned.
         *     `current` marks the session the presented access token belongs to (its `sid` claim).
         *     Sessions live in memory: a restart of identity-service ends them all.
         */
        get: operations["listMySessions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/sessions/{sessionId}": {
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
         * Sign one of my sessions out
         * @description Revokes the session's refresh tokens. Access tokens already issued stay valid until they expire
         *     (at most 10 minutes). A session id of another account is "not found" like an unknown one.
         */
        delete: operations["signOutMySession"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/sessions/sign-out-everywhere": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Sign out everywhere, the current session included */
        post: operations["signOutMyEverywhere"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/sessions/sign-out-others": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign out every other session and keep this one (G17)
         * @description Ends every session of the token's account except the token's own (`sid`), with their refresh tokens; identity
         *     browser sessions that handed out codes for them end too. Answers the ids that ended (the BFF ends its own sessions
         *     of them). Access tokens already issued stay valid until they expire (at most 10 minutes).
         */
        post: operations["signOutMyOtherSessions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/sign-in-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My sign-in methods (GS07)
         * @description `password` when the account has one (an account made through Google has none until it sets one through the
         *     password reset), `google` with the time it was linked. Never Google's subject id or address. `googleAvailable`:
         *     whether a Google link can be started now (flag `identity.google_sign_in` on and a client configured).
         */
        get: operations["listMySignInMethods"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/sign-in-methods/google": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start linking Google (GS07)
         * @description Answers the identity page the browser opens (`/login/google/link?ticket=...`, `Cache-Control: no-store`). The ticket
         *     is 32 random bytes, single use, 10 minutes; only its SHA-256 is stored. The page also needs an identity session of
         *     the same account in that browser (else it asks for a sign-in first, and a session of another account is refused),
         *     then a form post, then the round trip through Google; the browser comes back to
         *     `<web app>/account/security?google=linked` or `?google=<reason>` (`google_in_use`, `google_unverified`,
         *     `google_not_allowed`, `google_already_linked`, `google_cancelled`, `google_unavailable`, `google_failed`). A link sends
         *     the `sign_in_method_changed` security e-mail. The phone app sends an `AppReturn` body and comes back to
         *     `<returnTo>?google=<value>&state=<state>` (see `POST /v1/users/me/reauthentication`).
         */
        post: operations["startGoogleLink"];
        /**
         * Unlink Google (GS07)
         * @description Refused while the account has no password (Google would be its only way in): set one through the password reset
         *     first. Works with the flag off too. Sends the `sign_in_method_changed` security e-mail. Needs a recent sign-in of
         *     this session (G17).
         */
        delete: operations["unlinkGoogle"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/accountant-profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My accountant profile and where its verification stands (N01)
         * @description The owner in person only. 404 `accountant_profile_not_found` before the first submission.
         */
        get: operations["getMyAccountantProfile"];
        put?: never;
        /**
         * Ask to be verified as an accountant, or change a waiting or rejected request (N01)
         * @description Creates the profile, or replaces the name and registration number while it is `pending` or `rejected`; every
         *     submission puts it back in the staff queue as `pending` and clears the last decision. A `verified` or `suspended`
         *     profile is changed by staff only (409 `accountant_profile_locked`). Values are trimmed; an empty registration
         *     number counts as none. Gives no role: the ACCOUNTANT role comes with a staff approval.
         *     V46: the first submission needs `acceptances` with the accountant terms (`accountant-terms`) at the version in force
         *     (400 `terms_not_accepted`, `unknown_document`; 409 `outdated_version`). Sent again it may be left out while the
         *     acceptance on record counts.
         */
        post: operations["submitMyAccountantProfile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/accountant-profile/acceptances": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Whether I accepted the accountant terms (V46)
         * @description The accountant terms with the version in force and the person's newest acceptance for themselves (one made for a firm
         *     does not count here). A profile made before V46 has none: `requiresAcceptance` is true, and nothing is blocked.
         */
        get: operations["listMyAccountantAcceptances"];
        put?: never;
        /**
         * Accept the accountant terms for myself (V46)
         * @description As `POST /v1/firms/current/acceptances`, for the individual accountant and the accountant terms only. The owner in
         *     person only.
         */
        post: operations["acceptAsAccountant"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/tier": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My account tier and the state of my upgrade request (AC02)
         * @description The owner in person only. `tier` is `personal` (every new account) or `accountant` (exactly while the
         *     accountant profile is verified and the account holds ACCOUNTANT). `canDowngrade` says whether going back to
         *     personal is possible now; `downgradeBlockedBy` names why not for an accountant.
         */
        get: operations["getMyAccountTier"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/tier/upgrade": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask to become an accountant (AC02)
         * @description The upgrade request is the accountant profile submission (same rules as `POST /v1/users/me/accountant-profile`):
         *     the profile becomes `pending` and the tier stays `personal` until staff approve it. A profile the person
         *     suspended by going back to personal (`downgraded_by_user`) may be sent again; any other `verified` or
         *     `suspended` profile is 409 `accountant_profile_locked`. V46: `acceptances` as there.
         */
        post: operations["requestAccountantTier"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/tier/downgrade": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Go back to a personal account (AC02)
         * @description Allowed only when no client grant held as accountant is still running (409 `downgrade_blocked_active_grants`;
         *     the grants are not ended here: the accountant or the client ends them first) and the person is no active
         *     partner of a firm (409 `downgrade_blocked_firm_partner`); a personal account is 409 `already_personal`. The
         *     profile becomes `suspended` with reason `downgraded_by_user`, the ACCOUNTANT role goes and the tier becomes
         *     `personal`; tokens show it from the next refresh. Staff downgrade with a reason through
         *     `POST /v1/admin/accountants/{userId}/suspend`.
         */
        post: operations["downgradeToPersonal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Find an account by exact e-mail address
         * @description Exact match only (no listing, no prefix search). The e-mail is a query parameter here because
         *     this is service-to-service; the BFF keeps it out of the browser URL history on its side.
         *     Audited (`user.search`) whether allowed or not.
         */
        get: operations["findUser"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/lock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Lock an account and end its sessions
         * @description SUPPORT may not act on an ADMIN account (`admin_account_protected`). Cannot lock yourself.
         */
        post: operations["lockUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/unlock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Unlock an account */
        post: operations["unlockUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/resend-verification": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Send a new verification link */
        post: operations["resendVerification"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/sign-out-everywhere": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Revoke every refresh token of the account */
        post: operations["signOutEverywhere"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/break-glass": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Requests waiting for approval (within 24 hours of being filed) */
        get: operations["listPendingBreakGlass"];
        put?: never;
        /**
         * Ask to read one user's data for a support ticket (PV13)
         * @description SUPPORT files a request with an opaque ticket reference, a reason code and the user's account id. It waits for a second staff member with `breakglass.approve`. Never on oneself (400 `self_target_not_allowed`) or on a staff account (403 `staff_target_not_allowed`).
         */
        post: operations["requestBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/break-glass/mine": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The caller's own break-glass requests, newest first, at most 50 (PV13b) */
        get: operations["listMyBreakGlass"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/break-glass/{id}/end": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * End an opened break-glass session before its token runs out (PV13b)
         * @description Only the requester (another caller gets 404). Records `ended` and `endedAt`; the BFF, which holds the token, drops it. 409 `break_glass_not_open` when the session is not open or its token already expired.
         */
        post: operations["endBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/break-glass/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve another staff member's break-glass request
         * @description The approver is never the requester (403 `second_admin_required`). 409 `break_glass_not_pending` once decided, `break_glass_lapsed` after 24 hours.
         */
        post: operations["approveBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/break-glass/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reject another staff member's break-glass request */
        post: operations["rejectBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/break-glass/{id}/token": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Open an approved session once and take its 30-minute read-only token
         * @description Only the requester (another caller gets 404), within 4 hours of the approval, once (409 `break_glass_not_approved`). The token has the SUPPORT role only, no scopes, the caller's `amr`, `azp` `taxfiller-admin` and the claim `bg` `{id, ticket, sub}`; services let it read (`case.read`, `document.read`) only records owned by `bg.sub`. The user gets the e-mail `break_glass_opened`.
         */
        post: operations["openBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Replace the roles of an account
         * @description `TAX_USER` is always added. Removing a role ends the account's sessions. An ADMIN cannot
         *     remove their own `ADMIN` role. `ACCOUNTANT` is given only to an account whose accountant profile is verified
         *     (else 409 `accountant_not_verified`; verification is `POST /v1/admin/accountants/{userId}/approve`); taking
         *     `ACCOUNTANT` away suspends a verified profile (`decisionReason` `role_removed`).
         */
        put: operations["setRoles"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/firm-erasures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Requests to delete a firm or a client group, by status (V48)
         * @description Oldest first, at most 200. Ids, codes, counts and times only. `started` (the default) are the ones not every service has confirmed yet.
         */
        get: operations["listFirmErasuresForStaff"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/firm-erasures/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One request with where every service stands, also after the firm is gone (V48)
         * @description The record of the deletion that the addendum's written confirmation (10.3) is made from.
         */
        get: operations["getFirmErasureForStaff"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/accountants": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The accountant verification queue (N01)
         * @description Profiles in one status (default `pending`), oldest submission first, at most 200. Staff see the name, the
         *     registration number and the account's address to check them against the professional register. Audited
         *     (`accountant.list`).
         */
        get: operations["listAccountants"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/accountants/{userId}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Verify an accountant and give the ACCOUNTANT role (N01)
         * @description From `pending` or `suspended` (a reinstatement). The profile becomes `verified` (`decisionReason`
         *     `documents_ok`, `decidedBy` the staff member) and the ACCOUNTANT role is added in the same transaction. Nobody
         *     decides on their own profile. Audited (`accountant.approve`).
         */
        post: operations["approveAccountant"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/accountants/{userId}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reject a pending accountant request (N01)
         * @description From `pending`. A closed reason code, never free text. The person may change the request and submit it
         *     again. Audited (`accountant.reject`).
         */
        post: operations["rejectAccountant"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/accountants/{userId}/suspend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Suspend a verified accountant (N01)
         * @description From `verified`. Takes the ACCOUNTANT role away and ends the person's sessions; their grants stay (they are
         *     the clients'), but invitations and the token exchange are refused with `accountant_not_verified` until an
         *     approval reinstates them. Audited (`accountant.suspend`).
         */
        post: operations["suspendAccountant"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Signed-in clients of an account (refresh-token sessions) */
        get: operations["listUserSessions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/internal/accounts/{id}/contact-points": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Where one account can be reached (notification-service only)
         * @description The verified e-mail address and phone number (AF21) of one account, asked at the moment a notice is sent. Only a client-credentials token
         *     with the scope `contact-points:read` is answered, and only `taxfiller-notification-service` can get one. A
         *     person's token (firm owner and staff included), a delegated token and any other service's token get 403
         *     `service_scope_required`.
         *
         *     `email` is null when the account cannot be written to. The answer is the same for an unverified, locked, deleted or
         *     unknown account, so it does not say why. `phone` is only a verified number, and null while the flag
         *     `identity.phone_number` is off. There is no list, search or bulk form. The caller must not store, cache or log the
         *     address or the number; the answer is `Cache-Control: no-store`.
         */
        get: operations["getAccountContactPoints"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/internal/self-signups/{signupId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One verified sign-up from a firm's public page (practice-service only)
         * @description AF56, flag `portal.self_signup` (off: 404). The name typed on the firm's page, the verified address and the news tick
         *     of one sign-up whose `identity.firm.self_signup_verified.v1` practice-service received, for 72 hours after the
         *     verification (`self-signup.read-window`); after that 410 `gone`, and the sealed name and the news tick are dropped. Only a client-credentials
         *     token with the scope `signups:read` is answered, and only `taxfiller-practice-service` can get one; a person's token
         *     and any other service's token get 403 (`service_token_required` or `service_scope_required`). Unknown, not yet
         *     verified, or of a deleted account: 404 `not_found`. Once the person is a portal contact of the firm (practice-service's
         *     access is active): 410 `gone`, so the data is given out only while the sign-up is open. The answer is personal data:
         *     the caller must not log or cache it; it is `Cache-Control: no-store`.
         */
        get: operations["getSelfSignup"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/{id}/erasure": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Which services confirmed the erasure of a deleted account
         * @description One entry per expected service (`taxfiller.identity.erasure.expected-services`, by default
         *     filing-service, submission-service, document-service, notification-service, admin-service, billing-service), with the time its
         *     `user.erasure_completed` arrived or null. `complete` is true when every service confirmed. billing-service confirms
         *     only when no refund is owed to the person any more (V42), so an erasure stays incomplete until then.
         *     Audited like the other admin calls (action `user.erasure_status`).
         */
        get: operations["getUserErasure"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/delegations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My grants as a client and as an accountant, and my open invitations (PV10)
         * @description `given`: grants the caller gave (as a client); `held`: grants the caller holds (as an accountant), and the grants
         *     to the caller's active firm while their membership is active (AX04); `invitations`:
         *     invitations the caller sent that are still open. Account ids only, no names or addresses. Newest first.
         *     A delegated token is refused (`grant.read.own` is not in the delegate bundle).
         */
        get: operations["listMyDelegations"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/delegations/{id}": {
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
         * End a grant (client, or the accountant who holds it)
         * @description The client may end it (in person, or as a delegate acting under this very grant: condition `ownGrant`); so may
         *     the accountant who holds it, with their own token (decided as the delegate of that grant), and for a grant to a
         *     firm an active partner of that firm (AX04). Anyone else gets 404
         *     `grant_not_found`. A grant that already ended is left as it is (204). Ending writes `identity.grant.revoked.v1`
         *     (reason `revoked`, `revokedBy` the person) to the outbox; new exchanges under it are refused at once, and
         *     identity's own decisions (`POST /v1/authz/check`) refuse tokens that carry it (`grant_expired`).
         */
        delete: operations["revokeDelegation"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/delegations/invitations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Invite an accountant (client in person)
         * @description Stores an invitation and asks notification-service for the mail (`delegation_invitation`, after commit) with a
         *     link to `<web app>/accountant/invitations/accept?code=...`. The code is single use and works for 7 days; only its
         *     SHA-256 and the SHA-256 of the normalized address are stored. Terms: `scopes` from the delegable scopes
         *     (`case:read`, `case:write`, `documents:read`, `documents:write`, `filing:prepare`), at least one tax year,
         *     `countries` (default `["BG"]`; each one of the countries this environment serves, setting
         *     `taxfiller.identity.delegation.countries`, else `countries_invalid`, AC05; services refuse a record of another
         *     country with `grant_country_mismatch`), `lastDay` (the grant's last day, Europe/Sofia, from
         *     today up to 15 months ahead). The answer is the same whether or not the address has an account.
         */
        post: operations["createDelegationInvitation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/delegations/invitations/{id}": {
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
         * Cancel an invitation I sent
         * @description An open invitation stops working; one already accepted, cancelled or run out is left as it is (204).
         */
        delete: operations["cancelDelegationInvitation"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/delegations/firm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Give the firm one is a portal contact of a grant for one's return (in person)
         * @description AF57, flag `portal.questionnaire` (off: 404 `not_found`). The person's own token, in person (a delegated token is
         *     refused, `grant.create` is in-person). The caller must be an active portal contact of `firmId` (else 403
         *     `not_a_contact`; a member of the firm is not a contact). Makes a grant held by the firm (`granteeKind firm`,
         *     `firmId`) for `taxYear` in `country` with `scopes` (delegable scopes only), ending at the end of `lastDay` (default:
         *     as long as a grant may last, 15 months). The firm's working members use it by token exchange as any firm grant;
         *     filing-service finds it in the person's `GET /v1/delegations` (`given`). `accountantUserId` is the firm's
         *     longest-standing active partner (nobody accepted an invitation). Idempotent: a live grant to that firm that already
         *     covers the year, the country and every asked scope is answered with 200 and nothing is written; otherwise 201 and
         *     `identity.grant.created.v1` through the outbox. The person sees it under `given` and ends it with
         *     `DELETE /v1/delegations/{id}`.
         */
        post: operations["giveFirmClientGrant"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/delegations/invitations/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept an invitation (accountant in person)
         * @description The code travels in the body, never in a URL (paths end up in access logs). Needs a verified accountant profile (else
         *     403 `accountant_not_verified`, N01), the ACCOUNTANT role (else 403 `permission_missing`) and an account whose address is the invited one. With `forFirm: true` (AX04) the grant goes
         *     to the caller's active firm instead: the caller must be an active `partner` or `accountant` there (else 403
         *     `permission_missing`); `accountantUserId` stays the accepting member, for the audit. Any active partner,
         *     accountant or assistant of that firm may then use it at the token exchange (`act.sub` = that member); a
         *     deactivated member is refused like under a revoked grant (`grant_expired`), other roles `permission_missing`. A code that is unknown, used, cancelled,
         *     run out, or sent to another address is 404 `invitation_not_found`, all alike. An invitation naming a country this
         *     environment no longer serves is 409 `countries_invalid` (AC05). Creates the grant and writes
         *     `identity.grant.created.v1` to the outbox.
         */
        post: operations["acceptDelegationInvitation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/authz/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Run the shared decision function for the caller's own token (D18)
         * @description For the admin panel and callers that cannot embed the decision library. The subject is the presented token
         *     (person, delegate or service); the body names the permission and the record. identity-service knows the grants,
         *     so a grant ended before its planned end is refused here at once (`grant_expired`), unlike in a service that only
         *     reads the token. `resource.country` is carried for the multi-country design and not decided on yet. Every answer
         *     is a decision record (`audit.decision.v1`); a lost record of a staff member or a delegate is 503. Always 200 with
         *     the decision, allow or deny.
         */
        post: operations["authzCheck"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Create an accountancy firm and become its partner (AX04)
         * @description Only an account with the ACCOUNTANT role (else 403 `permission_missing`) that has a second factor enrolled (else
         *     403 `second_factor_required`: every firm role needs one). Creates the firm and the caller's membership as
         *     `partner`, and makes it the caller's active firm: the client then refreshes its token to get `ws` and
         *     `ws_roles`. Writes `identity.firm.created.v1` and `identity.member.joined.v1` to the outbox. `ETag` is the version.
         *     V46: the creator accepts the accountant terms and the data processing addendum for the firm in the same call:
         *     `acceptances` names both (`accountant-terms`, `data-processing-addendum`) at the version in force. One left out is 400
         *     `terms_not_accepted`, another version 409 `outdated_version`, both with `documents`; then no firm is created.
         */
        post: operations["createFirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firms/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's active firm (token `ws`)
         * @description A token without an active firm is 404 `not_found`; a member deactivated since the token was issued gets 403 `member_inactive`.
         */
        get: operations["getCurrentFirm"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Change the active firm's settings (partner)
         * @description JSON Merge Patch of `FirmPatch`; an absent or null field stays as it is. `If-Match` carries the version the
         *     caller read (`3`, `"3"` or `W/"3"`); a firm changed since is 409 `record_changed` with `currentVersion`.
         *     Other roles get 403 `partner_only`.
         */
        patch: operations["changeCurrentFirm"];
        trace?: never;
    };
    "/v1/firms/current/erasure-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's requests to delete it or a client group, with where every service stands (V48)
         * @description Newest first, for an active partner. `services` names every service that holds data of a firm; one that did not answer
         *     the present round, or has no part for it yet, is `missing`, never `clear` or `confirmed`. After a firm was deleted
         *     nobody is a member of it any more: only staff can read the request then (`GET /v1/admin/firm-erasures/{id}`).
         *     Behind the flag `firm.data_erasure`.
         */
        get: operations["listFirmErasures"];
        put?: never;
        /**
         * Ask for the deletion of the whole firm or of one client group (V48)
         * @description ADR 0007. Only an active partner in person (a token with `act` is refused) whose session signed in recently (403
         *     `reauthentication_required`: `POST /v1/users/me/reauthentication/password` or the Google one first). `clientId` left
         *     out means the whole firm. `handover`: `received`, the firm has its export, or `declined`, it wants none (addendum
         *     10.1); the clients ask for one of the two before they call. Nothing is deleted on this: a second confirmation, a
         *     waiting time and an answer of every service come first. An unconfirmed request expires after 7 days.
         */
        post: operations["requestFirmErasure"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firms/current/erasure-requests/{id}/confirmation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The second confirmation; the waiting time starts (V48)
         * @description In person and with a recent sign-in, as the request. Another active partner than the one who asked. The person who
         *     asked may confirm only in a firm that had no other partner from one firm waiting time (30 days) before the request
         *     until now, and a day after asking at the earliest: a partner who was removed, left or lost the role within that
         *     time still counts (`second_partner_required`). The waiting time starts (`notBefore`) and every
         *     service is asked whether anything stands against the deletion. It starts by itself when the time is over and every
         *     service answered the last daily round without a reason.
         */
        post: operations["confirmFirmErasure"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firms/current/erasure-requests/{id}/cancellation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Keep the data after all (V48)
         * @description Any active partner in person, until the deletion started. No recent sign-in is needed.
         */
        post: operations["cancelFirmErasure"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firms/current/acceptances": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the active firm accepted of its contract, and what is missing (V46)
         * @description The accountant terms (`accountant-terms`) and the data processing addendum (`data-processing-addendum`, Art. 28 GDPR)
         *     with the version in force and the newest acceptance made for the firm. Every member may read it. A firm made before
         *     V46 has none: `requiresAcceptance` is true, and nothing is blocked. A firm that accepted an earlier version is asked
         *     for a new one only from `appliesOn`: `effectiveDate`, or 30 days after the partners' e-mail when they were told late.
         */
        get: operations["listFirmAcceptances"];
        put?: never;
        /**
         * Accept for the active firm (partner, in person; V46)
         * @description Records the firm, the person, the document, the version and the time; append-only, a version already accepted adds
         *     nothing. One or both documents, each at the version in force (`Legal-Version` of `GET /v1/legal/{document}`), also ahead
         *     of the day it applies. Only a member who is a partner now (else 403 `partner_only`, also when the token is older than
         *     the change of role); a delegated token has no firm (404 `not_found`).
         */
        post: operations["acceptForFirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/firms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My firm memberships, for the firm switcher
         * @description Every membership of the caller (active or deactivated) with the firm's name, then the firms whose client portal
         *     they may use now (`roles` is only `contact`, status `active`); `active` marks the active firm.
         */
        get: operations["listMyFirms"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/active-firm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Choose the active firm
         * @description Only a firm in which the caller is an active member, or whose portal contact they are now (else 404
         *     `firm_not_found`). The token then carries the firm roles, or only `contact`, never both. The current access token keeps
         *     its old `ws`: the client refreshes its token (refresh grant) to get the new `ws` and `ws_roles`.
         */
        post: operations["switchActiveFirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My workspaces
         * @description The caller's own workspace (`kind` `solo`, roles `owner`; every account on the accountant tier has one, kept after a
         *     downgrade) first, then every firm in which they are an active member (`kind` `firm`, the firm's id, firm role keys).
         *     A portal contact's firm is not a workspace of theirs. `active` marks the workspace the next access token names as
         *     `ws`: the active firm (AX04), else, with flag `identity.own_workspace_claim` on and on the accountant tier, the own
         *     workspace. A personal account gets an empty list. No switching here (`POST /v1/users/me/active-firm`).
         */
        get: operations["listMyWorkspaces"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One of my workspaces
         * @description Only for a member of it (the owner of an own workspace, an active member of a firm); anyone else, an unknown id or
         *     one that is not a UUID gets 404 `workspace_not_found`.
         */
        get: operations["getMyWorkspace"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}/clients": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The managed clients of my workspace
         * @description Managed clients (AC06, flag `accountant.workspace_clients`; off: 404 `not_found`). Only for a member of the
         *     solo workspace `{id}` in person (`workspace_member`: `owner` and `preparer` change, `viewer` reads, else 403
         *     `permission_missing`); the accountant tier (403 `tier_required`); anyone else, a firm workspace, an exchanged token
         *     or a malformed id gets 404 `workspace_not_found`; a client of another workspace 404 `client_not_found`. Every decision
         *     is recorded (503 `audit_unavailable` when it cannot be).
         *     Active, archived and claimed clients, oldest first, with their label (decrypted for the member) and whether a claim
         *     link was sent; never the contact address.
         */
        get: operations["listManagedClients"];
        put?: never;
        /**
         * Add a managed client
         * @description Managed clients (AC06, flag `accountant.workspace_clients`; off: 404 `not_found`). Only for a member of the
         *     solo workspace `{id}` in person (`workspace_member`: `owner` and `preparer` change, `viewer` reads, else 403
         *     `permission_missing`); the accountant tier (403 `tier_required`); anyone else, a firm workspace, an exchanged token
         *     or a malformed id gets 404 `workspace_not_found`; a client of another workspace 404 `client_not_found`. Every decision
         *     is recorded (503 `audit_unavailable` when it cannot be).
         *     Creates a `managed` taxpayer held by the workspace (custody) with a label and, optionally, a contact address; both are
         *     stored encrypted, the address also as a hash for the claim. Takes no client slot: slots are counted per case (AC08).
         *     Writes `identity.taxpayer.created.v1` (ids only).
         */
        post: operations["createManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}/clients/{taxpayerId}/archive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Archive a managed client
         * @description Managed clients (AC06, flag `accountant.workspace_clients`; off: 404 `not_found`). Only for a member of the
         *     solo workspace `{id}` in person (`workspace_member`: `owner` and `preparer` change, `viewer` reads, else 403
         *     `permission_missing`); the accountant tier (403 `tier_required`); anyone else, a firm workspace, an exchanged token
         *     or a malformed id gets 404 `workspace_not_found`; a client of another workspace 404 `client_not_found`. Every decision
         *     is recorded (503 `audit_unavailable` when it cannot be).
         *     An archived client keeps their data but no custodian token is issued for them (AC05 exchange: `not_found`). Archiving
         *     an archived client changes nothing. Writes `identity.taxpayer.archived.v1`.
         */
        post: operations["archiveManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}/clients/{taxpayerId}/unarchive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Bring an archived client back
         * @description Managed clients (AC06, flag `accountant.workspace_clients`; off: 404 `not_found`). Only for a member of the
         *     solo workspace `{id}` in person (`workspace_member`: `owner` and `preparer` change, `viewer` reads, else 403
         *     `permission_missing`); the accountant tier (403 `tier_required`); anyone else, a firm workspace, an exchanged token
         *     or a malformed id gets 404 `workspace_not_found`; a client of another workspace 404 `client_not_found`. Every decision
         *     is recorded (503 `audit_unavailable` when it cannot be).
         *     Writes `identity.taxpayer.unarchived.v1`.
         */
        post: operations["unarchiveManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}/clients/{taxpayerId}/invite": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the client a link to claim their data
         * @description Managed clients (AC06, flag `accountant.workspace_clients`; off: 404 `not_found`). Only for a member of the
         *     solo workspace `{id}` in person (`workspace_member`: `owner` and `preparer` change, `viewer` reads, else 403
         *     `permission_missing`); the accountant tier (403 `tier_required`); anyone else, a firm workspace, an exchanged token
         *     or a malformed id gets 404 `workspace_not_found`; a client of another workspace 404 `client_not_found`. Every decision
         *     is recorded (503 `audit_unavailable` when it cannot be).
         *     Stores the contact address (encrypted, and its hash) and mails a single-use claim link (template
         *     `client_claim_invitation`, `<web app>/claim?code=...`, valid 7 days); a new invite replaces the open one. The client
         *     signs up through `POST /v1/client-claims/accept`.
         */
        post: operations["inviteManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/client-claims/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Claim a managed taxpayer by signing up with the contact address (AC06)
         * @description Public (no token, exempt from CSRF), flag `accountant.workspace_clients` (off: 404). The code from the claim link
         *     and the address it was sent to (compared by hash) create an own account whose id is the managed taxpayer's id: the
         *     taxpayer becomes `self`, so the cases and documents already kept for it are the new account's without being moved or
         *     re-keyed. The account starts verified (the code proves the mailbox) with the consents of `acceptTerms` and
         *     `channel`. Unless the client was archived, the workspace owner gets a grant (all delegable scopes, the current and
         *     five past tax years, the longest grant period) that the client can revoke like any other. Writes
         *     `identity.user.registered`, `identity.user.verified`, `identity.taxpayer.claimed.v1` and, with a grant,
         *     `identity.grant.created.v1`. Refusals: unknown, used, replaced or expired code, or another address, 404
         *     `claim_not_found`; an account already registered with the address 409 `account_exists` (adopting an existing
         *     account is not supported yet); a weak password 400 `weak_password`; `acceptTerms` not true 400 `terms_not_accepted`.
         */
        post: operations["acceptClientClaim"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}/clients/{taxpayerId}/approval-links": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The approval links of a managed client, newest first (AC07)
         * @description Status per link (`open`, `used`, `revoked`, `locked`; `expired` true after its end), the binding and the times; never
         *     the token or the address. `workspace.read` for any member of the solo workspace (viewers included). Flag as above.
         */
        get: operations["listApprovalLinks"];
        put?: never;
        /**
         * Mail a managed client a one-time link to approve the prepared return (AC07)
         * @description Flag `accountant.client_approval_link` (with `accountant.workspace_clients`; off: 404 `not_found`). Decided like the
         *     AC06 invitation (`client.invite`: a member of the solo workspace `{id}` in person, `owner` or `preparer`; `viewer` 403
         *     `permission_missing`; the accountant tier; an exchanged token, another workspace or a malformed id 404). The client
         *     must be in custody: archived 409 `client_archived`, claimed 409 `client_claimed` (they approve with their own
         *     account), without a contact address 409 `client_contact_missing`. The body is the preparation the link is bound to
         *     (the BFF reads it from filing-service with the custodian token); filing-service checks it again at the decision.
         *     Mails `client_approval_request` with `<web app>/approve/<token>` (256 random bits, stored as SHA-256, 7 days, single
         *     use) to the contact address; an open link of the same case is revoked.
         */
        post: operations["sendApprovalLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/approval-links/open": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * What the approval link page shows before the code (AC07)
         * @description Public (no token, exempt from CSRF); the link token from the page path, in the body. Changes nothing, so a mail
         *     scanner opening the link spends nothing. Unknown or malformed token 404 `approval_link_not_found`; used, revoked,
         *     locked or expired 410 `approval_link_gone`. Flag off: 404 `not_found`.
         */
        post: operations["openApprovalLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/approval-links/code": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mail the 6-digit code to the link's address (AC07)
         * @description Public, like `open`. Mails `approval_code` (10 minutes) to the managed client's contact address; at most one a minute
         *     (429 `code_rate_limited` with `retryAfterSeconds`) and five per link (429 `code_limit_reached`). 404 and 410 as `open`.
         */
        post: operations["sendApprovalCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/approval-links/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check the code; the right one uses the link and returns the approval token (AC07)
         * @description Public, like `open`. The code is compared in constant time; a wrong one 400 `code_invalid` (`attemptsLeft`), the
         *     fifth wrong one locks the link (410). An expired or missing code 400 `code_expired`. The right one turns the link
         *     `used` in one statement (`open` only), so of racing requests exactly one gets the token and the others 410; a replay
         *     is 410 `approval_link_gone`. The approval token is a JWT for filing-service only: `aud` `taxfiller-approval-link`
         *     (every service, identity included, refuses it as a bearer token), `sub` the managed taxpayer, `act.sub`
         *     `link:<link id>`, `amr` `[link, otp]`, claim `apl` `{id, case, ver, prep, ws}`, 15 minutes. For the BFF only, which
         *     keeps it in an HttpOnly cookie.
         */
        post: operations["verifyApprovalCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/taxpayers/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My own taxpayer (AC01)
         * @description The caller's own (`self`) taxpayer: someone a return is filed for, separate from the login. Its id is the
         *     account's id, so it is the `taxpayer_id` of the caller's cases (filing-service) and documents (document-service).
         *     Every account gets one at sign-up (V21 gave one to every account that existed); one still missing is created on
         *     this call. In person only (`owner_in_person_required` for an exchanged token). A managed taxpayer (`kind`
         *     `managed`, held by a workspace) is never returned here: see `/v1/workspaces/{id}/clients`. A claimed managed
         *     taxpayer (AC06) became the claiming account's `self` taxpayer, with the same id.
         */
        get: operations["getMyTaxpayer"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/members": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Members of the active firm
         * @description Record envelopes of type `member` (status `active` success, `inactive` neutral), active first; at most 500, so
         *     `nextCursor` is null. `actions` lists `edit`, `deactivate` or `reactivate` for a caller holding
         *     `firm.members.manage`. Account ids, roles and dates only: no name or address.
         */
        get: operations["listMembers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/members/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One member of the active firm
         * @description A member of another firm, or an unknown id, is 404 `member_not_found`.
         */
        get: operations["getMember"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Change a member's roles and team (partner)
         * @description Merge patch: `roles` (firm role keys) replaces the roles, `team` sets the team (an empty string clears it); an
         *     absent or null field stays. `If-Match` is optional; a stale version is 409 `record_changed`. Taking the partner
         *     role from the last active partner is 409 `last_partner`. The member's token shows new roles at its next refresh.
         */
        patch: operations["changeMember"];
        trace?: never;
    };
    "/v1/members/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Deactivate or reactivate a member (partner)
         * @description `to: inactive` with optional `input.handoverTo` (another active member's id, else 400 `handover_invalid`): never
         *     the last active partner (409 `last_partner`). Ends every session (refresh token) of that person, clears their
         *     active firm if it was this one, and writes `identity.member.deactivated.v1`. Their access token, still valid for
         *     up to 10 minutes, is refused at once with 403 `member_inactive` here and by every firm service that follows the
         *     event. `to: active` reactivates and writes `identity.member.joined.v1`. Any other move is 409 `transition_not_allowed`.
         */
        post: operations["transitionMember"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invites": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Invitations to the active firm (partner)
         * @description Record envelopes of type `invite` (status `open` info, `expired` warning, `accepted` success, `cancelled`
         *     neutral), newest first, at most 500. Never the address (only its hash is stored) nor the code.
         */
        get: operations["listInvites"];
        put?: never;
        /**
         * Invite someone to join the active firm (partner)
         * @description Stores the invitation with the firm roles the person will hold and asks notification-service for the mail
         *     (`firm_invitation`, after commit, filed under the inviting member's id) with a link to
         *     `<web app>/firm/invitations/accept?code=...`. The code is single use and works for 7 days; only its SHA-256 and the
         *     SHA-256 of the normalized address are stored. The answer is the same whether or not the address has an account.
         */
        post: operations["createInvite"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invites/{id}": {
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
         * Cancel an invitation (partner)
         * @description An open invitation stops working; one already accepted, cancelled or run out is left as it is (204).
         */
        delete: operations["cancelInvite"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invites/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Join a firm with the code from the invitation mail (in person)
         * @description The code travels in the body, never in a URL. The account's address must be the invited one. A code that is
         *     unknown, used, cancelled, run out, or sent to another address is 404 `invitation_not_found`, all alike. Creates the
         *     membership with the invited roles (or reactivates a former one; an active member gets 409 `already_member`),
         *     makes the firm the active firm when the person has none, and writes `identity.member.joined.v1`. The next sign-in
         *     asks for a second factor (every firm role needs one); refresh the token to get `ws`.
         */
        post: operations["acceptInvite"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/contact-invites": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Invite a contact to the active firm's client portal (called by practice-service as the member)
         * @description practice-service calls this with the member's own token for `POST /v1/portal-access/{id}/invite`. Stores the
         *     invitation to that portal access and asks notification-service for the mail (`portal_invitation`, after commit,
         *     filed under the inviting member's id) with a link to `<web app>/portal/invitations/accept?code=...`. The code is
         *     single use and works for 7 days; only its SHA-256 and the SHA-256 of the normalized address are stored. Earlier
         *     open invitations to the same access stop working. The answer is the same whether or not the address has an account.
         */
        post: operations["createContactInvite"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/contact-invites/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Join a firm's client portal with the code from the invitation mail (in person)
         * @description The code travels in the body, never in a URL. The account's address must be verified and the invited one. A code
         *     that is unknown, used, replaced, cancelled, run out, or sent to another address is 404 `invitation_not_found`, all
         *     alike. Someone who is or was a member of the firm gets 409 `already_member`: nobody holds firm roles and `contact`
         *     in one firm. Writes `identity.firm.contact_joined.v1`; practice-service then activates the portal access, and from
         *     its `practice.portal.access_changed.v1` on a refreshed token carries `ws` and `ws_roles: [contact]` (the firm
         *     becomes the active one when the person has none). `GET /v1/users/me/firms` lists the firm once that is so.
         */
        post: operations["acceptContactInvite"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/firm-self-joins": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask to join a firm from its public page (signed in, in person)
         * @description AF56, flag `portal.self_signup` (off: 404). For a person who already has an account (the `firm_join_existing` mail
         *     links here through the web app). The address must be verified (403 `email_not_verified`). A person who is or was a
         *     member of the firm gets 409 `already_member`. An active portal contact of the firm, or a request for the same firm
         *     made in the last day and not taken up yet, changes nothing (202 again). Otherwise writes
         *     `identity.firm.self_signup_verified.v1` (ids only) through the outbox; practice-service then makes the person a
         *     prospect with an active portal access, and from its `practice.portal.access_changed.v1` (`origin: self_signup`) a
         *     refreshed token carries `ws` and `ws_roles: [contact]`. An unknown firm is 404 `firm_not_found`.
         */
        post: operations["joinFirmFromPage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/absences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Absences in the active firm
         * @description Record envelopes of type `absence` (status `set`), latest start first, at most 500. Dates and membership ids only,
         *     never a reason. `actions` has `delete` when the caller may remove it (their own, or with `firm.members.manage`).
         */
        get: operations["listAbsences"];
        put?: never;
        /**
         * Set a member's absence
         * @description `membershipId` must be a member of the active firm (else 404 `member_not_found`); `endsOn` not before `startsOn`
         *     (400 `absence_dates_invalid`); `coverMembershipId` another active member (400 `cover_invalid`; 400 `cover_read_only` when their only role is read-only). Writes
         *     `identity.member.absence_set.v1` (ids and dates only).
         */
        post: operations["createAbsence"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/absences/{id}": {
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
         * Remove an absence
         * @description Another firm's absence, or an unknown id, is 404 `absence_not_found`. Writes
         *     `identity.member.absence_removed.v1` (ids only), so the firm services stop counting it and stop sending work to
         *     its cover.
         */
        delete: operations["deleteAbsence"];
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
         * @description Members, invites and absences with their statuses (the one a record starts in first; `terminal` when no move
         *     leaves it) and their moves as the service enforces them: the partner's moves (`deactivate`, `reactivate`,
         *     `cancel`) and the moves the service makes itself, the latter with `automatic` naming what makes them
         *     (`invitation.accepted`: a former member or an invitation accepted with the code; `invitation.expires_at`: the
         *     time passed, read and never written; `user.deleted`: the person deleted their account). An absence is `set`
         *     until it is removed (a delete, not a move). Read from the code, the same for every firm, not behind a flag; any
         *     member of the active firm may read it (`firm.read`). The BFF's Workflows page reads it instead of keeping its own
         *     list.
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
    "/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Sign-in form (Spring Security default form login, HTML) */
        get: operations["loginPage"];
        put?: never;
        /**
         * Submit e-mail and password
         * @description Form post (`username`, `password`, CSRF field). After a correct password accounts that need a
         *     second factor are held at `/login/otp` or `/login/otp/enrol`; others continue to the
         *     authorize request. Five wrong passwords lock the account for 15 minutes.
         */
        post: operations["submitLogin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/otp": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Enter a second-factor code (HTML)
         * @description Needs the pending sign-in session cookie; otherwise 302 to `/login`.
         */
        get: operations["otpPage"];
        put?: never;
        /** Check a code (6-digit TOTP or a recovery code) */
        post: operations["submitOtp"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/otp/enrol": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Enrol an authenticator during sign-in (HTML; staff accounts must) */
        get: operations["otpEnrolPage"];
        put?: never;
        /** Confirm the first code; shows the recovery codes once */
        post: operations["submitOtpEnrol"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/otp/done": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Finish the sign-in after the recovery codes were saved */
        post: operations["otpDone"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth2/authorization/google": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Sign in with Google, step 1 (GS04, ADR 0002)
         * @description Sends the browser to Google: authorization code with PKCE (S256), `state` and `nonce` kept in the session, scopes
         *     `openid email`, redirect URI `<issuer>/login/oauth2/code/google`. 404 while the flag `identity.google_sign_in` is off
         *     or no client id is set. A sign-in for the admin client, or a session that owes its second factor, does not leave:
         *     302 to `/login?error=google_not_allowed` or the code page. `?error=google_unavailable` when the provider's discovery
         *     document cannot be read.
         */
        get: operations["startGoogleSignIn"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/oauth2/code/google": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Sign in with Google, the way back (GS04, GS05)
         * @description Checks `state` against this session, redeems the code with the PKCE verifier and validates the ID token
         *     (signature by the provider's JWKS, `iss`, `aud`, `azp`, `exp`, `iat`, `nonce`), then requires `email_verified`.
         *     Accounts are found by Google's subject id, never by address. Known: signed in, then the second factor as after a
         *     password. Unknown, address of an existing account: 302 `/login?google=link` (the password of that account in this
         *     session makes the link). Unknown, new address: 302 `/login/google/terms`. Refusals: `/login?error=` `google_cancelled`,
         *     `google_unverified`, `google_unavailable`, `google_failed`, `google_not_allowed`, `google_already_linked`,
         *     `locked`, `unverified`. Google's tokens are not kept. 404 while the flag is off.
         */
        get: operations["googleCallback"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/google/terms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Terms page of a Google sign-up (HTML, GS05)
         * @description Needs the interim sign-up state of this session (10 minutes); otherwise 302 `/login?error=google_failed`.
         */
        get: operations["googleTermsPage"];
        put?: never;
        /**
         * Accept the terms and create the account (GS05)
         * @description The account gets the Google address (counted verified), no password, the consents `terms` and `privacy` with
         *     the configured versions and channel `web` (D15) and the link; `user.registered` and `user.verified` carry `method: google`. Then the sign-in finishes as
         *     after a password.
         */
        post: operations["acceptGoogleTerms"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/google/terms/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancel a Google sign-up (nothing is made) */
        post: operations["cancelGoogleSignUp"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/google/link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Confirm linking Google (HTML, GS07)
         * @description Needs an identity session of the account the ticket was made for; another account's or a used ticket is 400.
         */
        get: operations["googleLinkPage"];
        put?: never;
        /** Use the ticket and go to Google (GS07) */
        post: operations["submitGoogleLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/google/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Confirm it is you with Google before deleting the account (HTML)
         * @description A used, run out or replaced ticket is 400. Needs no identity session.
         */
        get: operations["googleReauthPage"];
        put?: never;
        /** Use the ticket and go to Google to sign in again */
        post: operations["submitGoogleReauth"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Sign-out confirmation page (HTML form that posts to Spring Security's `POST /logout`) */
        get: operations["logoutPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/.well-known/openid-configuration": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** OpenID Connect discovery document (standard) */
        get: operations["oidcDiscovery"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth2/authorize": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Authorization endpoint (standard; code flow with PKCE)
         * @description Clients: `taxfiller-bff` (web app, via BFF), `taxfiller-mobile` (the phone app, G10: public, no secret; redirect
         *     `taxfiller://auth/callback`, plus `http://localhost:8082/auth/callback` only while the issuer is plain http),
         *     `taxfiller-admin` (admin panel; refused with `access_denied` unless the account has a staff role
         *     and used a second factor). Redirect URIs are registered per client and compared exactly (another path, a query
         *     or another case is 400, never redirected to). PKCE is required for every client: `code_challenge` with
         *     `code_challenge_method=S256`; `plain`, another method or no challenge gets no code.
         */
        get: operations["oauthAuthorize"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth2/token": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Token endpoint (standard; authorization_code, refresh_token, client_credentials, token-exchange)
         * @description `client_credentials` is used by `taxfiller-bff-service` for scope `flags:read` and by
         *     `taxfiller-notification-service` for scope `contact-points:read`.
         *
         *     **Token exchange (RFC 8693, PV10)**, only for `taxfiller-bff` (others: `unauthorized_client`):
         *     `grant_type=urn:ietf:params:oauth:grant-type:token-exchange`, `subject_token` = the accountant's own access token
         *     (still in the authorization store, issued to the same client, without `act`),
         *     `subject_token_type=urn:ietf:params:oauth:token-type:access_token`, `delegation_id` = the grant id (it names the
         *     client), optional `scope` (a subset of the grant's scopes; default all). Checks: the grant is the caller's, active
         *     and not past its end, the caller's accountant profile is verified (else `accountant_not_verified`) and they still hold ACCOUNTANT, the scopes are in the grant; decided as `grant.use` by the
         *     grant's delegate and recorded as a decision (`audit.decision.v1`). Answer: `access_token` (5 minutes, never past
         *     the grant's end), `issued_token_type`, `token_type`, `expires_in`; no refresh token. Claims: `sub` = client,
         *     `act.sub` = accountant, `act.tier` = the accountant's tier (no top-level `tier`, AC02), `scope` (list), `delegation_id`, `tax_years`, `countries`, `grant_exp` (epoch seconds),
         *     `azp`, `amr` (the accountant's), `roles` = []. Refusal: 400 `invalid_grant` with the deny reason as
         *     `error_description` (`not_found`, `grant_expired`, `permission_missing`, `accountant_not_verified`) or `subject_token_invalid`; a lost
         *     decision record is 400 `temporarily_unavailable` with `audit_unavailable`.
         *
         *     **Custodian exchange (AC05, flag `identity.custodian_exchange`, off by default; off: 400 `invalid_request`
         *     `taxpayer_id`)**: the same request with `taxpayer_id` (a managed taxpayer) instead of `delegation_id` (both:
         *     `invalid_request`), optional `workspace_id` (default: the caller's own workspace; one they are not the owner of
         *     counts as none) and optional `scope` (a subset of the custodian scopes `case:create`, `case:read`, `case:write`,
         *     `documents:read`, `documents:write`, `filing:prepare`; default all). Decided as `workspace.read` on the taxpayer's
         *     client record (`type` client, `owner` and `workspace` from custody) for the would-be token, recorded as a decision:
         *     no custody, or no workspace of the caller's, `not_found`; custody in another workspace `workspace_mismatch`; the
         *     caller on the personal tier `tier_required`; scopes outside the custodian scopes `permission_missing`. Claims: `sub`
         *     = the taxpayer, `act.sub` = the caller, `act.tier`, `ws` = the workspace (no `ws_roles`), `scope` (list), `azp`,
         *     `amr` (the caller's), `roles` = []; no `delegation_id`, `tax_years`, `countries` or `grant_exp`. 5 minutes, no
         *     refresh token. Managed taxpayers come from `POST /v1/workspaces/{id}/clients` (AC06); an archived or claimed one is
         *     `not_found`.
         *     Client authentication: `client_secret_basic` or `client_secret_post`. The phone app (`taxfiller-mobile`, G10) is
         *     public: it sends `client_id` in the body and no secret; the code redemption is proven by `code_verifier`, a
         *     refresh by the refresh token itself. It gets a 10-minute access token and a refresh token (12 h) that rotates on
         *     every use with reuse detection, as above. Its `client_id` without a secret is accepted for `refresh_token` and
         *     at `/oauth2/revoke` only (no client credentials, no introspection, no token exchange); any other client's id
         *     without its secret is 401 `invalid_client`.
         */
        post: operations["oauthToken"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth2/jwks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Public signing keys (standard). Other services verify tokens against this. */
        get: operations["oauthJwks"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth2/revoke": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Token revocation (standard)
         * @description Confidential clients authenticate as at the token endpoint. The phone app (`taxfiller-mobile`, public, G10)
         *     sends `client_id`, `token` (its refresh token) and `token_type_hint=refresh_token` at sign-out: identity then
         *     removes the whole session (it leaves the person's session list; every token of it stops working). A client can
         *     revoke only its own tokens (another client's token: 4xx `invalid_client`, nothing revoked).
         */
        post: operations["oauthRevoke"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth2/introspect": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Token introspection (standard; client authentication required) */
        post: operations["oauthIntrospect"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/userinfo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** UserInfo endpoint (standard) */
        get: operations["oidcUserinfo"];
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
        RecordKindsPage: {
            kinds: components["schemas"]["RecordKindLifecycle"][];
        };
        /** @description One record type's lifecycle (AF52, the shape of every firm service) */
        RecordKindLifecycle: {
            /**
             * @description The record `type` on the wire
             * @example invite
             */
            type: string;
            /** @example open */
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
            /** @example cancel */
            key: string;
            from: string[];
            to: string;
            /**
             * @description The catalogue key the move needs
             * @example firm.members.manage
             */
            permission: string;
            /** @description The input fields the move asks for */
            input: string[];
            /**
             * @description Set when only the service makes the move, naming what makes it; a member is never offered it
             * @example user.deleted
             */
            automatic?: string;
        };
        /** @description The ids of the other sessions that ended (G17a), so the BFF ends its own sessions of them too. */
        EndedSessions: {
            ended: string[];
        };
        BreakGlassRequest: {
            /** @description Opaque support ticket reference */
            ticket: string;
            /** @enum {string} */
            reason: "user_request" | "incident" | "data_correction" | "legal_request";
            /** @description Account id of the user whose data is needed */
            userId: string;
        };
        BreakGlassSession: {
            id: string;
            ticket: string;
            /** @enum {string} */
            reason: "user_request" | "incident" | "data_correction" | "legal_request";
            requestedBy: string;
            userId: string;
            /** @enum {string} */
            status: "pending" | "approved" | "rejected" | "opened" | "ended";
            decidedBy?: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            decidedAt?: string | null;
            /** Format: date-time */
            openedAt?: string | null;
            /** Format: date-time */
            expiresAt?: string | null;
            /**
             * Format: date-time
             * @description When the requester ended it early (PV13b)
             */
            endedAt?: string | null;
        };
        BreakGlassList: {
            items: components["schemas"]["BreakGlassSession"][];
        };
        BreakGlassToken: {
            accessToken: string;
            /** @enum {string} */
            tokenType: "Bearer";
            /** Format: date-time */
            expiresAt: string;
        };
        VersionInfo: {
            /** @example identity-service */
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
        Problem: {
            type: string;
            title: string;
            status: number;
            /**
             * @description Stable. Seen here: validation_failed, malformed_request, weak_password,
             *     invalid_or_expired_link, user_not_found, email_required, unknown_role,
             *     owner_in_person_required, forbidden, staff_role_required, second_factor_required (admin API, PV06),
             *     staff_client_required (admin API through a client other than taxfiller-admin, PV12),
             *     admin_account_protected, cannot_lock_self, cannot_remove_own_admin, already_verified,
             *     mfa_already_enabled, session_not_found, invalid_code, too_many_attempts, not_found, method_not_allowed,
             *     internal_error, scope_not_delegable, tax_years_invalid, countries_invalid, grant_end_out_of_range,
             *     cannot_invite_self, invitation_not_found, grant_not_found, unknown_permission, permission_missing,
             *     firm_not_found, member_not_found, absence_not_found, timezone_invalid, role_unknown, if_match_invalid,
             *     handover_invalid, absence_dates_invalid, cover_invalid, cover_read_only, last_partner, already_member, record_changed,
             *     transition_not_allowed (AX04), service_scope_required (internal endpoints), terms_not_accepted,
             *     outdated_version, unknown_document (V46, with `documents`).
             */
            code: string;
            detail?: string;
            requestId?: string;
            errors?: {
                field?: string;
                code?: string;
            }[];
        };
        Grant: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientUserId: string;
            /**
             * Format: uuid
             * @description The accountant; for a firm grant the member who accepted it
             */
            accountantUserId: string;
            /**
             * @description Who holds it: the accountant, or the whole firm (AX04)
             * @enum {string}
             */
            granteeKind: "accountant" | "firm";
            /**
             * Format: uuid
             * @description The firm of a firm grant; null for an accountant grant
             */
            firmId: string | null;
            scopes: string[];
            taxYears: number[];
            countries: string[];
            /**
             * Format: date-time
             * @description The grant's end (start of the day after `lastDay`, Europe/Sofia)
             */
            expiresAt: string;
            /** @enum {string} */
            status: "active" | "revoked" | "expired";
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            revokedAt: string | null;
        };
        InvitationCreate: {
            /** Format: email */
            email: string;
            scopes: ("case:read" | "case:write" | "documents:read" | "documents:write" | "filing:prepare")[];
            taxYears: number[];
            /** @description Default ["BG"] */
            countries?: string[];
            /**
             * Format: date
             * @description Last day the grant works, at most 15 months ahead
             */
            lastDay: string;
        };
        Invitation: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            status: "open" | "accepted" | "cancelled";
            scopes: string[];
            taxYears: number[];
            countries: string[];
            /** Format: date-time */
            grantExpiresAt: string;
            /**
             * Format: date-time
             * @description When the code stops working (7 days)
             */
            expiresAt: string;
            /** Format: date-time */
            createdAt: string;
        };
        MyDelegations: {
            given: components["schemas"]["Grant"][];
            held: components["schemas"]["Grant"][];
            invitations: components["schemas"]["Invitation"][];
        };
        AuthzCheckRequest: {
            /** @description A key of contracts/permissions/catalogue.yaml */
            permission: string;
            resource: {
                type: string;
                id: string;
                /** @description Whose data it is; absent for platform records */
                owner?: string | null;
                taxYear?: number | null;
                country?: string | null;
                /** @default false */
                locked: boolean;
            };
        };
        AuthzDecision: {
            /** @enum {string} */
            decision: "allow" | "deny";
            /** @enum {string|null} */
            relationship?: "owner" | "delegate" | "staff" | "service" | null;
            bundle?: string | null;
            needsSecondApprover: boolean;
            reason?: components["schemas"]["DenyReason"] | null;
        };
        /**
         * @description SUPPORT, ADMIN and ANALYST are staff roles and need a second factor.
         * @enum {string}
         */
        Role: "TAX_USER" | "ACCOUNTANT" | "SUPPORT" | "ADMIN" | "ANALYST";
        RegisterRequest: {
            /** Format: email */
            email: string;
            password: string;
            /** @description D15: the terms and the privacy notice were accepted; false is refused, left out means an older client */
            acceptTerms?: boolean;
            /**
             * @description Where the acceptance was given; default web
             * @enum {string}
             */
            channel?: "web" | "app";
            origin?: components["schemas"]["SignupOrigin"];
            /** @description AF56: the name typed on the firm's page; personal data, sealed at rest and given to that firm only */
            displayName?: string;
            /** @description AF56: the optional tick for the firm's news; practice-service records it (identity records no news purpose) */
            newsConsent?: boolean;
        };
        /** @description AF56 (flag `portal.self_signup`): the firm's public page a sign-up came from */
        SignupOrigin: {
            /** @constant */
            kind: "firm_page";
            /** Format: uuid */
            firmId: string;
            pageVersion: number;
            /** @description The page address as the page sent it; kept with the sign-up, never put in a mail (identity does not keep firms' page addresses, so it cannot check it) */
            slug?: string;
        };
        FirmSelfJoinRequest: {
            /** Format: uuid */
            firmId: string;
            pageVersion: number;
            slug?: string;
            /** @description The optional tick for the firm's news; practice-service records it */
            newsConsent?: boolean;
        };
        /** @description AF56: one verified sign-up from a firm's page, for practice-service. Personal data: never logged or cached */
        SelfSignup: {
            /** Format: uuid */
            signupId: string;
            /**
             * Format: uuid
             * @description The account (the `sub` of its tokens)
             */
            userId: string;
            /** Format: uuid */
            firmId: string;
            /**
             * Format: email
             * @description The verified address
             */
            email: string;
            /** @description The name typed on the page; null for a join or when none was typed */
            displayName: string | null;
            newsConsent: boolean;
        };
        ConsentDecisionRequest: {
            /**
             * @example terms
             * @example health_data
             */
            purpose: string;
            version: string;
            /** @enum {string} */
            decision: "given" | "withdrawn";
            /** @enum {string} */
            channel?: "web" | "app";
        };
        ConsentPurpose: {
            purpose: string;
            /** @description The version of the document in force (configuration) */
            currentVersion: string;
            required: boolean;
            withdrawable: boolean;
            /** @enum {string} */
            status: "given" | "withdrawn" | "none";
            /** @description Version of the newest decision */
            version: string | null;
            /** Format: date-time */
            decidedAt: string | null;
            /** @enum {string|null} */
            channel: "web" | "app" | null;
            requiresAcceptance: boolean;
            /** @description V07, the legal document of the purpose (its text at `GET /v1/legal/{document}`); null for a purpose with its own version */
            document: string | null;
            /**
             * Format: date
             * @description V07, the day the version in force applies from (Europe/Sofia); null while it is a draft
             */
            effectiveDate: string | null;
            /** @description V07, the version in force changes what was agreed, so every account is asked again (docs/legal/versions.yaml `material`) */
            material: boolean;
            /** @description V07, what changed in the version in force, per language (`bg`, `en`); empty while none is written */
            changes: {
                [key: string]: string;
            };
            /**
             * Format: date
             * @description The day the version in force applies to this account (Europe/Sofia), the day its `terms_changed` e-mail names: `effectiveDate`, or 14 days after the e-mail when the account was told late; null while it is a draft
             */
            appliesOn?: string | null;
        };
        ConsentHistoryEntry: {
            purpose: string;
            version: string;
            /** @enum {string} */
            decision: "given" | "withdrawn";
            /**
             * @description Null for decisions recorded before D15
             * @enum {string|null}
             */
            channel: "web" | "app" | null;
            /** Format: date-time */
            decidedAt: string;
        };
        Consents: {
            requiresAcceptance: boolean;
            purposes: components["schemas"]["ConsentPurpose"][];
            /** @description Newest first */
            history: components["schemas"]["ConsentHistoryEntry"][];
        };
        LegalIndex: {
            /** @description Language served without `lang` or a matching `Accept-Language` */
            defaultLanguage: string;
            documents: components["schemas"]["LegalDocumentInfo"][];
        };
        LegalDocumentInfo: {
            /** @description Key in the path of GET /v1/legal/{document} */
            document: string;
            /** @description The version in force; the one a consent records */
            version: string;
            /**
             * Format: date
             * @description Date the version is in force from; null while the text is a draft
             */
            effective?: string | null;
            languages: string[];
        };
        AccountExport: {
            account: {
                /** Format: uuid */
                id: string;
                email: string;
                emailVerified: boolean;
                status: string;
                roles: string[];
                /** Format: date-time */
                createdAt: string;
                /** Format: date-time */
                lastSignInAt: string | null;
            };
            consents: {
                /** @description The purpose */
                kind: string;
                version: string;
                /**
                 * Format: date-time
                 * @description Time of the decision (also of a withdrawal)
                 */
                givenAt: string;
                /** @enum {string} */
                decision: "given" | "withdrawn";
                /** @enum {string|null} */
                channel: "web" | "app" | null;
            }[];
            sessions: {
                device: string | null;
                /** Format: date-time */
                createdAt: string;
                /** Format: date-time */
                lastSeenAt: string;
            }[];
            mfa: {
                enrolled: boolean;
            };
            /** @description The account's phone number (AF21); null when it has none */
            phone?: {
                /** @description E.164 */
                number: string;
                /** Format: date-time */
                verifiedAt: string | null;
            } | null;
            /** @description V49, linked outside accounts (Google); never a token */
            linkedAccounts?: {
                /** @enum {string} */
                provider: "google";
                /** @description The id the provider gave us for the person */
                accountId: string;
                /** Format: date-time */
                linkedAt: string;
            }[];
            /** @description V49, the accountant profile (N01); null when there is none */
            accountantProfile?: {
                status: string;
                displayName: string;
                registrationNumber: string | null;
                /** Format: date-time */
                submittedAt: string;
                /** Format: date-time */
                decidedAt: string | null;
                decisionReason: string | null;
            } | null;
            /** @description V49, the access the person gave to accountants and firms, also ended, newest first (not access they hold) */
            accessGiven?: {
                /** Format: uuid */
                id: string;
                /** @enum {string} */
                granteeKind: "accountant" | "firm";
                /**
                 * Format: uuid
                 * @description The accountant; for a firm the member who accepted it
                 */
                accountantUserId: string;
                /** Format: uuid */
                firmId: string | null;
                scopes: string[];
                taxYears: number[];
                countries: string[];
                /** Format: date-time */
                createdAt: string;
                /** Format: date-time */
                expiresAt: string;
                /** @enum {string} */
                status: "active" | "revoked" | "expired";
                /** Format: date-time */
                revokedAt: string | null;
            }[];
            /** @description V46, the accountant terms and addendum the person accepted, newest first; `firmId` null for themselves */
            acceptances?: {
                document: string;
                version: string;
                /** Format: date-time */
                acceptedAt: string;
                /** Format: uuid */
                firmId: string | null;
            }[];
        };
        PhoneStatus: {
            /** @description E.164; null when the account has none */
            number: string | null;
            verified: boolean;
            /** Format: date-time */
            verifiedAt: string | null;
            /**
             * Format: date-time
             * @description Set while a code for the unverified number works
             */
            codeExpiresAt: string | null;
        };
        PhoneCodeSent: {
            /** @enum {string} */
            status: "code_sent";
            /**
             * Format: date-time
             * @description When the code stops working
             */
            expiresAt: string;
            /**
             * Format: date-time
             * @description The earliest time another code may be asked for
             */
            resendAfter: string;
        };
        Me: {
            /** Format: uuid */
            id: string;
            email: string;
            emailVerified: boolean;
            roles: components["schemas"]["Role"][];
            tier: components["schemas"]["AccountTierName"];
        };
        /**
         * @description The account tier (AC02); access tokens carry it as `tier`, an exchanged token as `act.tier`
         * @enum {string}
         */
        AccountTierName: "personal" | "accountant";
        AccountTier: {
            tier: components["schemas"]["AccountTierName"];
            /** @description The accountant profile (the upgrade request); null before the first one */
            request: components["schemas"]["AccountantProfile"] | null;
            canDowngrade: boolean;
            /** @enum {string|null} */
            downgradeBlockedBy: "downgrade_blocked_active_grants" | "downgrade_blocked_firm_partner" | null;
        };
        /**
         * @description Only `verified` goes with the ACCOUNTANT role
         * @enum {string}
         */
        AccountantStatus: "pending" | "verified" | "rejected" | "suspended";
        /**
         * @description Closed list (no free text). Staff may give registration_not_found, identity_mismatch, not_an_accountant, incomplete, misconduct, requested_by_user or other; migrated (V16 backfill), documents_ok (approval) and role_removed (role change) are set by the service; downgraded_by_user when the person went back to a personal account (AC02).
         * @enum {string}
         */
        AccountantDecisionReason: "migrated" | "documents_ok" | "registration_not_found" | "identity_mismatch" | "not_an_accountant" | "incomplete" | "misconduct" | "requested_by_user" | "role_removed" | "other" | "downgraded_by_user";
        AccountantApplication: {
            /** @description The name clients see */
            displayName: string;
            /** @description Professional registration number (optional) */
            registrationNumber?: string | null;
            /** @description V46, the accountant terms; needed while no acceptance on record counts */
            acceptances?: components["schemas"]["AcceptedDocument"][];
        };
        AccountantProfile: {
            status: components["schemas"]["AccountantStatus"];
            displayName: string;
            registrationNumber: string | null;
            /** Format: date-time */
            submittedAt: string;
            /** Format: date-time */
            decidedAt: string | null;
            decisionReason: components["schemas"]["AccountantDecisionReason"] | null;
        };
        AccountantDecisionRequest: {
            reason: components["schemas"]["AccountantDecisionReason"];
        };
        AdminAccountant: {
            /** Format: uuid */
            userId: string;
            email: string;
            displayName: string;
            registrationNumber: string | null;
            status: components["schemas"]["AccountantStatus"];
            /** Format: date-time */
            submittedAt: string;
            /**
             * Format: uuid
             * @description The staff member; null for the V16 backfill
             */
            decidedBy: string | null;
            /** Format: date-time */
            decidedAt: string | null;
            decisionReason: components["schemas"]["AccountantDecisionReason"] | null;
        };
        AdminUser: {
            /** Format: uuid */
            id: string;
            email: string;
            /** @enum {string} */
            status: "active" | "unverified" | "locked" | "deletion_requested";
            roles: components["schemas"]["Role"][];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            lastSignInAt: string | null;
            mfaEnabled: boolean;
            /** @description GS12, how the account can sign in; never Google's subject id or address */
            signInMethods: ("password" | "google")[];
        };
        SignInMethods: {
            methods: {
                /** @enum {string} */
                method: "password" | "google";
                /**
                 * Format: date-time
                 * @description When Google was linked; null for password
                 */
                linkedAt: string | null;
            }[];
            googleAvailable: boolean;
        };
        LinkStart: {
            /**
             * Format: uri
             * @description `<issuer>/login/google/link?ticket=...` (a link) or `<issuer>/login/google/confirm?ticket=...` (a re-authentication); with `&return_to=...&state=...` when the start named an `AppReturn`
             */
            url: string;
            /** Format: date-time */
            expiresAt: string;
        };
        /** @description Where a Google step opened from the phone app sends its system browser back: exactly one of the redirect URIs registered for the phone app's public client that uses an app scheme (`taxfiller://auth/callback`; never http or https), and the app's own random state, returned unchanged so the app can match the answer to the step it opened. The way back carries the result code and the state only, never a token. */
        AppReturn: {
            /** @example taxfiller://auth/callback */
            returnTo: string;
            state: string;
        };
        ContactPoints: {
            /** @description The verified address; null when there is none to use */
            email: string | null;
            /** @description The verified number in E.164 (AF21); null when there is none, it is not verified, or `identity.phone_number` is off */
            phone: string | null;
        };
        /**
         * @description `requested` waits for the second confirmation, `waiting` for the time and the services, `started` is under way and
         *     cannot be stopped, `completed` when every service confirmed; `cancelled` and `expired` never started.
         * @enum {string}
         */
        FirmErasureStatus: "requested" | "waiting" | "started" | "completed" | "cancelled" | "expired";
        FirmErasureRequestBody: {
            /**
             * Format: uuid
             * @description The client group; left out for the whole firm
             */
            clientId?: string | null;
            /**
             * @description The firm has its export, or wants none
             * @enum {string}
             */
            handover: "received" | "declined";
        };
        FirmErasureList: {
            items: components["schemas"]["FirmErasure"][];
        };
        /** @description The deletion of a firm (`clientId` null) or of one client group (V48). Ids, codes, counts and times only. */
        FirmErasure: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            firmId: string;
            /** Format: uuid */
            clientId: string | null;
            status: components["schemas"]["FirmErasureStatus"];
            /** @enum {string} */
            handover: "received" | "declined";
            /** Format: uuid */
            requestedBy: string;
            /** Format: date-time */
            requestedAt: string;
            /** Format: date-time */
            confirmedAt: string | null;
            /**
             * Format: date-time
             * @description The deletion does not start before this
             */
            notBefore: string | null;
            /** Format: date-time */
            startedAt: string | null;
            /** Format: date-time */
            completedAt: string | null;
            cancellable: boolean;
            services: components["schemas"]["FirmErasureService"][];
        };
        FirmErasureService: {
            service: string;
            /**
             * @description `missing`: no answer to the present round, or no confirmation of a deletion that started
             * @enum {string}
             */
            state: "missing" | "clear" | "blocked" | "confirmed";
            /** @description What stands against it (`blocked`) */
            reasons: ("retention_running" | "client_active" | "client_unknown" | "legal_hold" | "aml_retention_running" | "refund_owed" | "payment_in_progress")[];
            /** Format: date-time */
            confirmedAt: string | null;
            /** @description Rows deleted per table */
            deleted: {
                [key: string]: number;
            };
            kept: {
                /** @enum {string} */
                reason: "access_log" | "contract_evidence" | "platform_invoices" | "aml_retention";
                count: number;
                /** Format: date */
                until: string | null;
            }[];
        };
        ErasureStatus: {
            /** Format: uuid */
            userId: string;
            /** Format: date-time */
            deletedAt: string;
            complete: boolean;
            services: {
                service: string;
                /** Format: date-time */
                confirmedAt: string | null;
            }[];
        };
        Session: {
            id: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            lastSeenAt: string;
            /** @description Coarse "Browser on System" label; null when the sign-in carried no User-Agent */
            device: string | null;
        };
        MySession: components["schemas"]["Session"] & {
            /** @description This is the session of the presented access token */
            current: boolean;
        };
        MfaStatus: {
            enabled: boolean;
            recoveryCodesLeft: number;
        };
        MfaEnrolment: {
            secret: string;
            otpauthUri: string;
        };
        MfaCodeRequest: {
            code: string;
        };
        RecoveryCodes: {
            recoveryCodes: string[];
        };
        Firm: {
            /** Format: uuid */
            id: string;
            /** @example Sample Accounting Ltd */
            name: string;
            /** @enum {string} */
            defaultLanguage: "bg" | "en";
            /** @example Europe/Sofia */
            timezone: string;
            /** @example firm.example */
            mailDomain: string | null;
            /** @description Goes back in `If-Match` */
            version: number;
        };
        AcceptedDocument: {
            /**
             * @example accountant-terms
             * @example data-processing-addendum
             */
            document: string;
            /** @description The version shown (`Legal-Version` of `GET /v1/legal/{document}`) */
            version: string;
        };
        LegalAcceptanceRequest: {
            acceptances: components["schemas"]["AcceptedDocument"][];
        };
        LegalAcceptance: {
            /** @description Its text is at `GET /v1/legal/{document}` */
            document: string;
            currentVersion: string;
            /**
             * Format: date
             * @description The day the version in force applies from; null while it is a draft
             */
            effectiveDate: string | null;
            /**
             * Format: date
             * @description The day it applies to this firm or accountant; null while it is a draft
             */
            appliesOn: string | null;
            /** @description The version in force changes what was agreed */
            material: boolean;
            /** @description What changed, per language (`bg`, `en`); empty while none is written */
            changes: {
                [key: string]: string;
            };
            /** @description The version accepted last; null when none was */
            acceptedVersion: string | null;
            /** Format: date-time */
            acceptedAt: string | null;
            /** @description Account id of the person who accepted */
            acceptedBy: string | null;
            requiresAcceptance: boolean;
        };
        LegalAcceptances: {
            /** @description True when any of the documents is missing */
            requiresAcceptance: boolean;
            documents: components["schemas"]["LegalAcceptance"][];
        };
        FirmCreate: {
            name: string;
            /**
             * @default bg
             * @enum {string}
             */
            defaultLanguage: "bg" | "en";
            /** @default Europe/Sofia */
            timezone: string;
            /** @example firm.example */
            mailDomain?: string;
            /** @description V46, the accountant terms and the data processing addendum, accepted for the firm */
            acceptances: components["schemas"]["AcceptedDocument"][];
        };
        FirmPatch: {
            name?: string;
            /** @enum {string} */
            defaultLanguage?: "bg" | "en";
            timezone?: string;
        };
        MyFirm: {
            /** Format: uuid */
            firmId: string;
            name: string;
            /** @description Firm roles of a member, or only `contact` for a portal contact */
            roles: (components["schemas"]["FirmRole"] | "contact")[];
            /** @enum {string} */
            status: "active" | "inactive";
            /** @description The caller's active firm (in the token after the next refresh) */
            active: boolean;
        };
        MyFirms: {
            items: components["schemas"]["MyFirm"][];
        };
        /** @description One of my workspaces (AC03). */
        Workspace: {
            /** Format: uuid */
            id: string;
            /**
             * @description `solo`: my own workspace; `firm`: an accountancy firm (the id is the firm's id).
             * @enum {string}
             */
            kind: "solo" | "firm";
            /** @description The firm's name, or the owner's accountant display name for an own workspace (null when there is none). */
            name: string | null;
            /** @description `owner` for an own workspace (later also `preparer`, `viewer`); firm role keys for a firm. */
            roles: string[];
            /** Format: date-time */
            createdAt: string;
            /** @description The workspace the next access token names as `ws`. */
            active: boolean;
        };
        /**
         * @description Someone a return is filed for (AC01), separate from the login. `self`: a person's own (`ownerUserId` = `id`, the
         *     account). `managed`: a client held by `workspaceId` (AC06); `claimedBy` once the client has an account of their
         *     own. Ids and times only, never a name or an identifier.
         */
        Taxpayer: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "self" | "managed";
            /**
             * Format: uuid
             * @description The account of a `self` taxpayer; null for a managed one
             */
            ownerUserId: string | null;
            /**
             * Format: uuid
             * @description The custodian workspace of a managed taxpayer; null for `self`
             */
            workspaceId: string | null;
            /**
             * Format: uuid
             * @description The account that claimed a managed taxpayer (AC06); else null
             */
            claimedBy: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            archivedAt: string | null;
        };
        ManagedClientCreate: {
            /** @description The workspace's label for the client; stored encrypted */
            displayName: string;
            /**
             * Format: email
             * @description Contact address for the claim; stored encrypted and as a hash
             */
            email?: string | null;
        };
        ManagedClientInvite: {
            /** Format: email */
            email: string;
        };
        /** @description A managed taxpayer of the workspace (AC06). The label only; never the contact address. */
        ManagedClient: {
            /** Format: uuid */
            taxpayerId: string;
            /** Format: uuid */
            workspaceId: string;
            displayName: string;
            /** @enum {string} */
            status: "active" | "archived" | "claimed";
            /** @description A claim link was sent */
            invited: boolean;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            archivedAt: string | null;
            /** Format: date-time */
            claimedAt: string | null;
        };
        ManagedClients: {
            items: components["schemas"]["ManagedClient"][];
        };
        ClientClaimRequest: {
            code: string;
            /** Format: email */
            email: string;
            password: string;
            acceptTerms?: boolean | null;
            /** @enum {string|null} */
            channel?: "web" | "app" | null;
        };
        ClientClaim: {
            /** @constant */
            status: "claimed";
            /**
             * Format: uuid
             * @description The new account's id: the managed taxpayer's id
             */
            accountId: string;
            /**
             * Format: uuid
             * @description The workspace owner's grant; null for an archived client
             */
            grantId: string | null;
        };
        ApprovalLinkCreate: {
            /** Format: uuid */
            caseId: string;
            /** @description The case version the link is bound to */
            caseVersion: number;
            /**
             * Format: uuid
             * @description submission-service's preparation of that version
             */
            preparationId?: string | null;
        };
        ApprovalLink: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            taxpayerId: string;
            /** Format: uuid */
            caseId: string;
            caseVersion: number;
            /** Format: uuid */
            preparationId: string | null;
            /** @enum {string} */
            status: "open" | "used" | "revoked" | "locked";
            expired: boolean;
            /** Format: date-time */
            expiresAt: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            usedAt: string | null;
        };
        ApprovalLinks: {
            items: components["schemas"]["ApprovalLink"][];
        };
        ApprovalLinkToken: {
            /** @description The token from the link's path; never in a URL here */
            token: string;
        };
        ApprovalLinkVerify: {
            token: string;
            code: string;
        };
        ApprovalLinkState: {
            /** Format: date-time */
            expiresAt: string;
            /** @description A code that still works was sent */
            codeSent: boolean;
        };
        ApprovalCodeSent: {
            /** Format: date-time */
            codeExpiresAt: string;
        };
        ApprovalTokenAnswer: {
            /** @description JWT, audience taxfiller-approval-link */
            approvalToken: string;
            /** Format: date-time */
            expiresAt: string;
        };
        Workspaces: {
            items: components["schemas"]["Workspace"][];
        };
        ContactInviteCreate: {
            /**
             * Format: uuid
             * @description practice-service's portal access
             */
            portalAccessId: string;
            /**
             * Format: email
             * @description For the mail only; stored as a hash
             */
            email: string;
        };
        ContactInvite: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            portalAccessId: string;
            /** Format: date-time */
            expiresAt: string;
        };
        ContactJoined: {
            /** Format: uuid */
            firmId: string;
            /** Format: uuid */
            portalAccessId: string;
        };
        ActiveFirmRequest: {
            /** Format: uuid */
            firmId: string;
        };
        /**
         * @description A firm role key (contracts/permissions/catalogue.yaml `firmRoles`)
         * @enum {string}
         */
        FirmRole: "partner" | "accountant" | "assistant" | "reception" | "read-only";
        MemberData: {
            /** Format: uuid */
            userId: string;
            roles: components["schemas"]["FirmRole"][];
            team: string | null;
            /** Format: date-time */
            joinedAt: string;
            /** Format: date-time */
            deactivatedAt: string | null;
            /**
             * Format: uuid
             * @description The member who took over the work
             */
            handoverTo: string | null;
        };
        MemberRecord: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["MemberData"];
        };
        MemberPage: {
            items: components["schemas"]["MemberRecord"][];
            nextCursor: string | null;
        };
        MemberPatch: {
            roles?: components["schemas"]["FirmRole"][];
            /** @description An empty string clears the team */
            team?: string;
        };
        InviteCreate: {
            /** Format: email */
            email: string;
            roles: components["schemas"]["FirmRole"][];
        };
        InviteData: {
            roles: components["schemas"]["FirmRole"][];
            /**
             * Format: date-time
             * @description When the code stops working (7 days)
             */
            expiresAt: string;
            /** Format: uuid */
            createdBy: string;
            /** Format: uuid */
            acceptedBy: string | null;
            /** Format: date-time */
            acceptedAt: string | null;
        };
        InviteRecord: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["InviteData"];
        };
        InvitePage: {
            items: components["schemas"]["InviteRecord"][];
            nextCursor: string | null;
        };
        InviteAccept: {
            code: string;
        };
        AbsenceCreate: {
            /** Format: uuid */
            membershipId: string;
            /** Format: date */
            startsOn: string;
            /** Format: date */
            endsOn: string;
            /** Format: uuid */
            coverMembershipId?: string | null;
        };
        AbsenceData: {
            /** Format: uuid */
            membershipId: string;
            /** Format: date */
            startsOn: string;
            /** Format: date */
            endsOn: string;
            /** Format: uuid */
            coverMembershipId: string | null;
        };
        AbsenceRecord: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["AbsenceData"];
        };
        AbsencePage: {
            items: components["schemas"]["AbsenceRecord"][];
            nextCursor: string | null;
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
         * @description Why a record no longer changes. Open list; the client shows an unknown code with a generic text.
         * @enum {string}
         */
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked";
        TransitionRequest: {
            /** @description Target status key (one of the record's `actions`) */
            to: string;
            /** @description The fields the action asks for */
            input?: {
                [key: string]: unknown;
            };
        };
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate";
            lockReason?: components["schemas"]["LockReason"];
            /** @description Why a delete is not allowed (`has_invoices`, `has_filed_jobs`, ...) */
            reason?: string;
            /** @description With `record_changed` */
            currentVersion?: number;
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
        /** @description Missing or invalid token (Spring Security resource server; may have no problem body) */
        Unauthorized: {
            headers: {
                "WWW-Authenticate"?: string;
                [name: string]: unknown;
            };
            content?: never;
        };
    };
    parameters: {
        /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
        UserId: string;
        /** @description The accountant's account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
        AccountantUserId: string;
        /** @description Break-glass session id (UUID); anything else is 404 `break_glass_not_found`. */
        BreakGlassId: string;
        /** @description Record id (UUID); anything else names no record (404 with the record's own code). */
        RecordId: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    registerUser: {
        parameters: {
            query?: never;
            header?: {
                /** @description Address of the browser that asked, set by the BFF; used for the per-client-address sign-up limit only. */
                "X-Client-Ip"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegisterRequest"];
            };
        };
        responses: {
            /** @description Verification link sent (or already registered; the answer is the same) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status: "verification_sent";
                    };
                };
            };
            /** @description `validation_failed` (field list in `errors`), `weak_password`, `terms_not_accepted` or, AF56, `invalid_origin` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    verifyEmail: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    token: string;
                };
            };
        };
        responses: {
            /** @description Address verified */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description `invalid_or_expired_link` or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    requestPasswordReset: {
        parameters: {
            query?: never;
            header?: {
                /** @description Address of the browser that asked, set by the BFF; used for the per-client-address limit only. */
                "X-Client-Ip"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: email */
                    email: string;
                };
            };
        };
        responses: {
            /** @description Accepted (the same for every address) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status: "reset_requested";
                    };
                };
            };
            /** @description `validation_failed`: the value is not an e-mail address (format only, says nothing about accounts) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    confirmPasswordReset: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    token: string;
                    newPassword: string;
                };
            };
        };
        responses: {
            /** @description Password changed; all sessions ended */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description `invalid_token` (unknown, used, expired or empty token) or `weak_password` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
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
            /** @description The account */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Me"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found`: the token names no account */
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
    deleteMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The current password; left out only by an account without one (see the description) */
                    password?: string;
                };
            };
        };
        responses: {
            /** @description Account deleted; erasure in the other services has started */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        status: "erasure_started";
                        /** Format: date-time */
                        deletedAt: string;
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            /** @description `owner_in_person_required` (a delegated token, a deny reason), `wrong_password`, or `reauthentication_required` (an account without a password with no live re-authentication of this session) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["DenyProblem"] | components["schemas"]["Problem"];
                };
            };
            /** @description `user_not_found`: the token names no account */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `already_deleted`; `workspace_holds_clients`; `last_partner`: the person is the last active partner of a firm that still has other members */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `too_many_attempts`: too many wrong passwords, try again later */
            429: {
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
    startReauthentication: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["AppReturn"];
            };
        };
        responses: {
            /** @description Where to send the browser */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkStart"];
                };
            };
            /** @description `invalid_return_to`: the `AppReturn` is not a registered app address with a valid state; no ticket is made */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` while Google is not available (flag off or no client), or `user_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `password_set` (the account confirms with its password), `not_linked` (no Google account linked), or `session_required` (a token without a session id) */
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
    reauthenticateWithPassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    password: string;
                };
            };
        };
        responses: {
            /** @description Signed in recently until */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        recentUntil: string;
                    };
                };
            };
            /** @description `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `wrong_password`, or `owner_in_person_required` for a delegated token */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `user_not_found`, or `session_not_found` (the token's session has ended) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `no_password` (the account confirms with Google) or `session_required` (a token without a session id) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `too_many_attempts`: too many wrong passwords, try again later */
            429: {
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
    changeMyPassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    newPassword: string;
                };
            };
        };
        responses: {
            /** @description Changed; the sessions that ended */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EndedSessions"];
                };
            };
            /** @description `weak_password` or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `reauthentication_required`, or `owner_in_person_required` for a delegated token */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `user_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `no_password`: the account has no password (it sets one through the password reset) */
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
    requestMyEmailChange: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: email */
                    email: string;
                };
            };
        };
        responses: {
            /** @description Accepted; a link went out if the address can be used */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        status: "verification_sent";
                        /** Format: date-time */
                        expiresAt: string;
                    };
                };
            };
            /** @description `same_email` (the account already has it) or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `reauthentication_required`, or `owner_in_person_required` for a delegated token */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `user_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `too_many_requests`: the account asked too often in the last hour */
            429: {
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
    confirmMyEmailChange: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    token: string;
                };
            };
        };
        responses: {
            /** @description Changed; the sessions that ended */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EndedSessions"];
                };
            };
            /** @description `invalid_token` (unknown, used, replaced, expired or another account's link) or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `email_unavailable` (another account took the address meanwhile) or `session_required` */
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
    getMyPhone: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The number, or none */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhoneStatus"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found`: the flag `identity.phone_number` is off */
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
    setMyPhone: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description E.164, e.g. +359888000000 */
                    number: string;
                };
            };
        };
        responses: {
            /** @description A code was texted if the number can take one */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhoneCodeSent"];
                };
            };
            /** @description `invalid_phone` (not E.164), `same_phone` (the verified number the account already has) or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `reauthentication_required`, or `owner_in_person_required` for a delegated token */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `not_found`: the flag `identity.phone_number` is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `too_many_requests`: a code less than a minute ago, or 5 in the last day */
            429: {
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
    removeMyPhone: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed (or there was none) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found`: the flag `identity.phone_number` is off */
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
    resendMyPhoneCode: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A code was texted if the number can take one */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhoneCodeSent"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found`: the flag `identity.phone_number` is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `no_pending_phone`: no unverified number waits for a code */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `too_many_requests`: a code less than a minute ago, or 5 in the last day */
            429: {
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
    confirmMyPhone: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    code: string;
                };
            };
        };
        responses: {
            /** @description Verified */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhoneStatus"];
                };
            };
            /** @description `invalid_code` (wrong, malformed, expired, used or replaced code, or none open) or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found`: the flag `identity.phone_number` is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `too_many_attempts`: the last attempt of the code was wrong; the code ended */
            429: {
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
    exportMyAccount: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The account's data */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountExport"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found`: the token names no account (deleted) */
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
    listMyConsents: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The consents */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Consents"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found` */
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
    decideMyConsent: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConsentDecisionRequest"];
            };
        };
        responses: {
            /** @description The consents after the decision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Consents"];
                };
            };
            /** @description `validation_failed` or `unknown_purpose` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `outdated_version` or `withdrawal_not_allowed` */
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
    listLegalDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The documents */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LegalIndex"];
                };
            };
        };
    };
    getLegalDocument: {
        parameters: {
            query?: {
                /** @description Language of the text (case-insensitive); wins over `Accept-Language` */
                lang?: "bg" | "en";
            };
            header?: {
                "Accept-Language"?: string;
                "If-None-Match"?: string;
            };
            path: {
                document: "terms" | "privacy" | "cookies" | "accountant-terms" | "data-processing-addendum";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The Markdown of the document in force */
            200: {
                headers: {
                    /** @description `"<document>-<lang>-<version>"` */
                    ETag?: string;
                    /** @description The version served; the one a consent records */
                    "Legal-Version"?: string;
                    /** @description Date the version is in force from; absent while the text is a draft */
                    "Legal-Effective-Date"?: string;
                    "Content-Language"?: "bg" | "en";
                    /** @description `max-age=300, must-revalidate, public` */
                    "Cache-Control"?: string;
                    /** @description `Accept-Language` */
                    Vary?: string;
                    [name: string]: unknown;
                };
                content: {
                    "text/markdown": string;
                };
            };
            /** @description Not modified (the `If-None-Match` ETag is the current one) */
            304: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Problem"];
        };
    };
    getMfaStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Status */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MfaStatus"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    beginMfaEnrolment: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Pending secret */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MfaEnrolment"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `owner_in_person_required`, or `reauthentication_required` (no sign-in in this session within 5 minutes, G17) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `mfa_already_enabled` */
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
    activateMfa: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MfaCodeRequest"];
            };
        };
        responses: {
            /** @description Second factor active */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecoveryCodes"];
                };
            };
            /** @description `invalid_code` or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `too_many_attempts` */
            429: {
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
    regenerateRecoveryCodes: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MfaCodeRequest"];
            };
        };
        responses: {
            /** @description New codes; the old ones stop working */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecoveryCodes"];
                };
            };
            /** @description `invalid_code` or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `owner_in_person_required`, or `reauthentication_required` (no sign-in in this session within 5 minutes, G17) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `too_many_attempts` */
            429: {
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
    listMySessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Sessions, oldest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        sessions: components["schemas"]["MySession"][];
                    };
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    signOutMySession: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sessionId: string;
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
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `session_not_found` */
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
    signOutMyEverywhere: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description All sessions ended */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    signOutMyOtherSessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The sessions that ended */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ended: string[];
                    };
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `session_required` (a token without a session id) */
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
    listMySignInMethods: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Methods */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SignInMethods"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found` */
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
    startGoogleLink: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["AppReturn"];
            };
        };
        responses: {
            /** @description Where to send the browser */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkStart"];
                };
            };
            /** @description `invalid_return_to`: the `AppReturn` is not a registered app address with a valid state */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `owner_in_person_required`, `not_allowed_for_staff` (staff accounts never use Google), or `reauthentication_required` (no sign-in or re-authentication in this session within 5 minutes, G17) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `not_found` while Google is not available (flag off or no client), or `user_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `already_linked` */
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
    unlinkGoogle: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unlinked */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            /** @description `owner_in_person_required`, or `reauthentication_required` (no sign-in in this session within 5 minutes) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `not_linked` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `last_sign_in_method` */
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
    getMyAccountantProfile: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The profile */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountantProfile"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `accountant_profile_not_found` */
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
    submitMyAccountantProfile: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountantApplication"];
            };
        };
        responses: {
            /** @description The profile as stored */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountantProfile"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `accountant_profile_locked`, `outdated_version` (V46) */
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
    listMyAccountantAcceptances: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The documents with the newest acceptance of each */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LegalAcceptances"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `accountant_profile_not_found` */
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
    acceptAsAccountant: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LegalAcceptanceRequest"];
            };
        };
        responses: {
            /** @description The documents with the newest acceptance of each */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LegalAcceptances"];
                };
            };
            /** @description `validation_failed`, `terms_not_accepted`, `unknown_document` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `accountant_profile_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `outdated_version`: not the version in force; `documents` names which */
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
    getMyAccountTier: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The tier */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountTier"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    requestAccountantTier: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountantApplication"];
            };
        };
        responses: {
            /** @description The tier with the request as stored */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountTier"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `accountant_profile_locked`, `outdated_version` (V46) */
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
    downgradeToPersonal: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The tier after the downgrade */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountTier"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `already_personal`, `downgrade_blocked_active_grants` or `downgrade_blocked_firm_partner` */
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
    findUser: {
        parameters: {
            query: {
                email: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Zero or one account */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        users: components["schemas"]["AdminUser"][];
                    };
                };
            };
            /** @description `email_required` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    lockUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Locked; every refresh token revoked */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `cannot_lock_self` */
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
    unlockUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unlocked */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    resendVerification: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Requested */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `already_verified` */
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
    signOutEverywhere: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Sessions ended */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listPendingBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Oldest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassList"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    requestBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BreakGlassRequest"];
            };
        };
        responses: {
            /** @description Filed, status `pending` */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassSession"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listMyBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Newest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassList"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    endBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Break-glass session id (UUID); anything else is 404 `break_glass_not_found`. */
                id: components["parameters"]["BreakGlassId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Ended */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassSession"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    approveBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Break-glass session id (UUID); anything else is 404 `break_glass_not_found`. */
                id: components["parameters"]["BreakGlassId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Approved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassSession"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    rejectBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Break-glass session id (UUID); anything else is 404 `break_glass_not_found`. */
                id: components["parameters"]["BreakGlassId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Rejected */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassSession"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    openBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Break-glass session id (UUID); anything else is 404 `break_glass_not_found`. */
                id: components["parameters"]["BreakGlassId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The token */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassToken"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setRoles: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    roles: components["schemas"]["Role"][];
                };
            };
        };
        responses: {
            /** @description The account with its new roles */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminUser"];
                };
            };
            /** @description `unknown_role` or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `cannot_remove_own_admin` or `accountant_not_verified` */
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
    listFirmErasuresForStaff: {
        parameters: {
            query?: {
                status?: components["schemas"]["FirmErasureStatus"];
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
                    "application/json": components["schemas"]["FirmErasureList"];
                };
            };
            /** @description `validation_failed`: no such status */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFirmErasureForStaff: {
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
            /** @description The request */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmErasure"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `erasure_not_found` */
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
    listAccountants: {
        parameters: {
            query?: {
                status?: components["schemas"]["AccountantStatus"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The profiles */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["AdminAccountant"][];
                    };
                };
            };
            /** @description `unknown_status` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    approveAccountant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The accountant's account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                userId: components["parameters"]["AccountantUserId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The profile after the decision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountant"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found` or `accountant_profile_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `transition_not_allowed` (the profile is not in a status this decision starts from) or `cannot_decide_own_profile` */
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
    rejectAccountant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The accountant's account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                userId: components["parameters"]["AccountantUserId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountantDecisionRequest"];
            };
        };
        responses: {
            /** @description The profile after the decision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountant"];
                };
            };
            /** @description `unknown_reason` or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found` or `accountant_profile_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `transition_not_allowed` (the profile is not in a status this decision starts from) or `cannot_decide_own_profile` */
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
    suspendAccountant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The accountant's account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                userId: components["parameters"]["AccountantUserId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountantDecisionRequest"];
            };
        };
        responses: {
            /** @description The profile after the decision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountant"];
                };
            };
            /** @description `unknown_reason` or `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `user_not_found` or `accountant_profile_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `transition_not_allowed` (the profile is not in a status this decision starts from) or `cannot_decide_own_profile` */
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
    listUserSessions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Sessions */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        sessions: components["schemas"]["Session"][];
                    };
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getAccountContactPoints: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The contact points; `email` and `phone` are always present and may be null */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ContactPoints"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `service_scope_required` */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `user_not_found`: the id is not a UUID (an unknown account is a 200 without an address) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getSelfSignup: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The `signupId` of the event (UUID) */
                signupId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The sign-up */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SelfSignup"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            /** @description `service_token_required` or `service_scope_required` */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `gone`: taken up already */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getUserErasure: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Account id (UUID). A value that is not a UUID names no account (404 `user_not_found`). */
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Erasure progress */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErasureStatus"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `erasure_not_found`: no deleted account with this id */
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
    listMyDelegations: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's delegations */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyDelegations"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    revokeDelegation: {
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
            /** @description Ended (or already ended) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `grant_not_found` */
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
    createDelegationInvitation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvitationCreate"];
            };
        };
        responses: {
            /** @description Invitation stored, mail requested */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invitation"];
                };
            };
            /** @description `validation_failed`, `scope_not_delegable`, `tax_years_invalid`, `countries_invalid`, `grant_end_out_of_range`, `cannot_invite_self` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    cancelDelegationInvitation: {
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
            /** @description Cancelled (or not open any more) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `invitation_not_found`: no such invitation of the caller */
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
    giveFirmClientGrant: {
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
                    firmId: string;
                    taxYear: number;
                    /** @description ISO 3166-1 alpha-2, a country served here */
                    country: string;
                    scopes: ("case:read" | "case:write" | "documents:read" | "documents:write" | "filing:prepare")[];
                    /**
                     * Format: date
                     * @description The grant's last day (inclusive); default the longest a grant may last
                     */
                    lastDay?: string | null;
                };
            };
        };
        responses: {
            /** @description A live grant to the firm already covers the request; it is answered as it is */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Grant"];
                };
            };
            /** @description The new grant */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Grant"];
                };
            };
            /** @description `validation_failed`, `scope_not_delegable`, `tax_years_invalid`, `countries_invalid` or `grant_end_out_of_range` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `not_a_contact`, or the permission guard's refusal (a delegated token: `owner_in_person_required`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `not_found` (flag off) */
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
    acceptDelegationInvitation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    code: string;
                    /**
                     * @description Give the grant to the caller's active firm (AX04) instead of to the caller
                     * @default false
                     */
                    forFirm?: boolean | null;
                };
            };
        };
        responses: {
            /** @description The new grant */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Grant"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `invitation_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `countries_invalid`: the invitation names a country not served here (AC05) */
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
    authzCheck: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AuthzCheckRequest"];
            };
        };
        responses: {
            /** @description The decision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthzDecision"];
                };
            };
            /** @description `validation_failed`, `unknown_permission` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createFirm: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmCreate"];
            };
        };
        responses: {
            /** @description The new firm */
            201: {
                headers: {
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Firm"];
                };
            };
            /** @description `validation_failed`, `timezone_invalid`, `terms_not_accepted`, `unknown_document` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `outdated_version`: a document was accepted at another version than the one in force; `documents` names which */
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
    getCurrentFirm: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The firm; `ETag` is its version */
            200: {
                headers: {
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Firm"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token), `firm_not_found` */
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
    changeCurrentFirm: {
        parameters: {
            query?: never;
            header: {
                "If-Match": string;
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
            /** @description The changed firm; `ETag` is its new version */
            200: {
                headers: {
                    ETag?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Firm"];
                };
            };
            /** @description `validation_failed`, `timezone_invalid`, `if_match_invalid` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `record_changed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ConflictProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listFirmErasures: {
        parameters: {
            query?: never;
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
                    "application/json": components["schemas"]["FirmErasureList"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (the flag is off, or no active firm in the token) */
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
    requestFirmErasure: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmErasureRequestBody"];
            };
        };
        responses: {
            /** @description The request, waiting for its second confirmation */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmErasure"];
                };
            };
            /** @description `validation_failed` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `reauthentication_required`, `partner_only` or `owner_in_person_required` */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `not_found` (the flag is off, or no active firm in the token) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `erasure_pending`: the deletion of the firm, or of this client group, was already asked for */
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
    confirmFirmErasure: {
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
            /** @description The request, now waiting */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmErasure"];
                };
            };
            401: components["responses"]["Unauthorized"];
            /** @description `reauthentication_required`, `partner_only` or `owner_in_person_required` */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `not_found` (the flag is off, or no active firm in the token), `erasure_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `second_partner_required`, `confirmation_too_early`, `erasure_state` (it does not wait for a confirmation) */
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
    cancelFirmErasure: {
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
            /** @description The cancelled request */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmErasure"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (the flag is off, or no active firm in the token), `erasure_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `erasure_state`: the deletion started, or the request ended before */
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
    listFirmAcceptances: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The documents with the newest acceptance of each */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LegalAcceptances"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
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
    acceptForFirm: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LegalAcceptanceRequest"];
            };
        };
        responses: {
            /** @description The documents with the newest acceptance of each */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LegalAcceptances"];
                };
            };
            /** @description `validation_failed`, `unknown_document` (`documents` lists the ones to accept) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `outdated_version`: not the version in force; `documents` names which */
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
    listMyFirms: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description My firms */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyFirms"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    switchActiveFirm: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ActiveFirmRequest"];
            };
        };
        responses: {
            /** @description Switched; refresh the token */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `firm_not_found` */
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
    listMyWorkspaces: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description My workspaces */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Workspaces"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getMyWorkspace: {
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
            /** @description The workspace */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Workspace"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `workspace_not_found` */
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
    listManagedClients: {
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
            /** @description The clients */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ManagedClients"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `workspace_not_found` or `client_not_found` */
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
    createManagedClient: {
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
                "application/json": components["schemas"]["ManagedClientCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ManagedClient"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `workspace_not_found` or `client_not_found` */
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
    archiveManagedClient: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                taxpayerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The client */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ManagedClient"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `workspace_not_found` or `client_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `client_claimed`: the client has an account of their own */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ConflictProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    unarchiveManagedClient: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                taxpayerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The client */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ManagedClient"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `workspace_not_found` or `client_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `client_claimed`: the client has an account of their own */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ConflictProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    inviteManagedClient: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                taxpayerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ManagedClientInvite"];
            };
        };
        responses: {
            /** @description Link sent */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ManagedClient"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `workspace_not_found` or `client_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `client_claimed`: the client has an account of their own */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ConflictProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    acceptClientClaim: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClientClaimRequest"];
            };
        };
        responses: {
            /** @description The account */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientClaim"];
                };
            };
            /** @description `validation_failed`, `weak_password` or `terms_not_accepted` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `claim_not_found` (or `not_found` with the flag off) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `account_exists` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ConflictProblem"];
                };
            };
        };
    };
    listApprovalLinks: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                taxpayerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The links */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApprovalLinks"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `workspace_not_found`, `client_not_found` or `not_found` (flag off) */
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
    sendApprovalLink: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                taxpayerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalLinkCreate"];
            };
        };
        responses: {
            /** @description Link sent */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApprovalLink"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `workspace_not_found`, `client_not_found` or `not_found` (flag off) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `client_archived`, `client_claimed` or `client_contact_missing` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ConflictProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    openApprovalLink: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalLinkToken"];
            };
        };
        responses: {
            /** @description The link state */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApprovalLinkState"];
                };
            };
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
        };
    };
    sendApprovalCode: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalLinkToken"];
            };
        };
        responses: {
            /** @description Code sent */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApprovalCodeSent"];
                };
            };
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
        };
    };
    verifyApprovalCode: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalLinkVerify"];
            };
        };
        responses: {
            /** @description The approval token */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApprovalTokenAnswer"];
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
        };
    };
    getMyTaxpayer: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description My taxpayer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Taxpayer"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `taxpayer_not_found`: the account is unknown or deleted */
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
    listMembers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The members */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MemberPage"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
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
    getMember: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Record id (UUID); anything else names no record (404 with the record's own code). */
                id: components["parameters"]["RecordId"];
            };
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
                    "application/json": components["schemas"]["MemberRecord"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `member_not_found` */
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
    changeMember: {
        parameters: {
            query?: never;
            header?: {
                "If-Match"?: string;
            };
            path: {
                /** @description Record id (UUID); anything else names no record (404 with the record's own code). */
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["MemberPatch"];
            };
        };
        responses: {
            /** @description The changed member */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MemberRecord"];
                };
            };
            /** @description `validation_failed`, `role_unknown`, `if_match_invalid` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `member_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `record_changed` (with `currentVersion`), `last_partner` */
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
    transitionMember: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Record id (UUID); anything else names no record (404 with the record's own code). */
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
            /** @description The member after the move */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MemberRecord"];
                };
            };
            /** @description `validation_failed`, `handover_invalid` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `member_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `last_partner`, `transition_not_allowed`, `record_changed` */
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
    listInvites: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The invitations */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitePage"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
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
    createInvite: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InviteCreate"];
            };
        };
        responses: {
            /** @description Invitation stored, mail requested */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InviteRecord"];
                };
            };
            /** @description `validation_failed`, `role_unknown` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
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
    cancelInvite: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Record id (UUID); anything else names no record (404 with the record's own code). */
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cancelled (or not open any more) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `invitation_not_found`: no such invitation of the active firm */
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
    acceptInvite: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InviteAccept"];
            };
        };
        responses: {
            /** @description The new membership */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MemberRecord"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `invitation_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `already_member` */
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
    createContactInvite: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactInviteCreate"];
            };
        };
        responses: {
            /** @description Invitation stored, mail requested */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ContactInvite"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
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
    acceptContactInvite: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InviteAccept"];
            };
        };
        responses: {
            /** @description Accepted; the access follows within seconds */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ContactJoined"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `invitation_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `already_member` */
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
    joinFirmFromPage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmSelfJoinRequest"];
            };
        };
        responses: {
            /** @description Asked; the access follows within seconds */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status: "pending";
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (flag off), `firm_not_found` or `user_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `already_member` */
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
    listAbsences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The absences */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AbsencePage"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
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
    createAbsence: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AbsenceCreate"];
            };
        };
        responses: {
            /** @description The absence */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AbsenceRecord"];
                };
            };
            /** @description `validation_failed`, `absence_dates_invalid`, `cover_invalid`, `cover_read_only` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `member_not_found`, `not_found` (no active firm in the token) */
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
    deleteAbsence: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Record id (UUID); anything else names no record (404 with the record's own code). */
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
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `absence_not_found` */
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
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description `not_found` (no active firm in the token) */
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
    loginPage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description HTML form */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            404: components["responses"]["Problem"];
        };
    };
    submitLogin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": {
                    username: string;
                    password: string;
                    _csrf?: string;
                };
            };
        };
        responses: {
            /** @description Redirect (next step or the authorize request) */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
        };
    };
    otpPage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description HTML form */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Redirect to `/login` or `/login/otp/enrol` */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    submitOtp: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": {
                    code: string;
                    _csrf?: string;
                };
            };
        };
        responses: {
            /** @description Second factor accepted; sign-in finished */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Redirect to `/login` when no pending step */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wrong code (HTML form again) */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Too many wrong codes (HTML) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
        };
    };
    otpEnrolPage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description HTML with the key and setup link */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Redirect when this step is not pending */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    submitOtpEnrol: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": {
                    code: string;
                    _csrf?: string;
                };
            };
        };
        responses: {
            /** @description HTML with recovery codes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Redirect when this step is not pending */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wrong code (HTML form again) */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Too many wrong codes (HTML) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
        };
    };
    otpDone: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Sign-in finished */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Redirect when this step is not pending */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    startGoogleSignIn: {
        parameters: {
            query?: {
                purpose?: "link" | "confirm";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description To Google, or back to the sign-in page with a reason */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    googleCallback: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Next step */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    googleTermsPage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description HTML form */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description No sign-up waiting */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    acceptGoogleTerms: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": {
                    /** @enum {string} */
                    accept: "yes";
                    _csrf?: string;
                };
            };
        };
        responses: {
            /** @description The authorize request, or `/login?error=...` */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Terms not accepted (HTML form again) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    cancelGoogleSignUp: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description `/login?error=google_cancelled` */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    googleLinkPage: {
        parameters: {
            query: {
                ticket: string;
                /** @description The phone app's way back (`AppReturn.returnTo`); checked again, a changed value is a 400 page */
                return_to?: string;
                state?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description HTML form */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Sign in first */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Ticket not usable (HTML) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    submitGoogleLink: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": {
                    ticket: string;
                    /** @description The phone app's way back, as on the page */
                    return_to?: string;
                    state?: string;
                    _csrf?: string;
                };
            };
        };
        responses: {
            /** @description `/oauth2/authorization/google?purpose=link`; with `return_to` and `state` the way back is the app */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Ticket not usable (HTML) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    googleReauthPage: {
        parameters: {
            query: {
                ticket: string;
                /** @description The phone app's way back (`AppReturn.returnTo`); checked again, a changed value is a 400 page */
                return_to?: string;
                state?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description HTML form */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Ticket not usable (HTML) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    submitGoogleReauth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": {
                    ticket: string;
                    /** @description The phone app's way back, as on the page */
                    return_to?: string;
                    state?: string;
                    _csrf?: string;
                };
            };
        };
        responses: {
            /** @description `/oauth2/authorization/google?purpose=confirm` */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Ticket not usable (HTML) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Google sign-in is off */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    logoutPage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description HTML form */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
        };
    };
    oidcDiscovery: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Discovery metadata */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Problem"];
        };
    };
    oauthAuthorize: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Redirect to `/login` or back to the client with `code` */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
        };
    };
    oauthToken: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": {
                    /** @enum {string} */
                    grant_type: "authorization_code" | "refresh_token" | "client_credentials" | "urn:ietf:params:oauth:grant-type:token-exchange";
                    code?: string;
                    code_verifier?: string;
                    redirect_uri?: string;
                    refresh_token?: string;
                    scope?: string;
                    /** @description token exchange only */
                    subject_token?: string;
                    /** @description token exchange only: urn:ietf:params:oauth:token-type:access_token */
                    subject_token_type?: string;
                    /** @description token exchange only: the grant to act under */
                    delegation_id?: string;
                    /** @description custodian exchange only (AC05): the managed taxpayer to act for */
                    taxpayer_id?: string;
                    /** @description custodian exchange only (AC05): the workspace holding the taxpayer; default the caller's own */
                    workspace_id?: string;
                };
            };
        };
        responses: {
            /** @description access_token, refresh_token (not for client_credentials), id_token (openid scope), expires_in, token_type */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            /** @description Standard OAuth error body (`error`, `error_description`) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            /** @description invalid_client */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
        };
    };
    oauthJwks: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description JWK set (RS256; generated at start, so it changes on restart until D08) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            404: components["responses"]["Problem"];
        };
    };
    oauthRevoke: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": Record<string, unknown>;
            };
        };
        responses: {
            /** @description Revoked */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
        };
    };
    oauthIntrospect: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": Record<string, unknown>;
            };
        };
        responses: {
            /** @description Introspection result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            401: components["responses"]["Problem"];
        };
    };
    oidcUserinfo: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Claims for the token */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": Record<string, unknown>;
                };
            };
            401: components["responses"]["Unauthorized"];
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
