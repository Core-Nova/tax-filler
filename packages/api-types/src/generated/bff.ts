/**
 * GENERATED from contracts/openapi/bff.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/api/v1/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness */
        get: operations["health"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/health/deep": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Synthetic check through a service's database (OP19)
         * @description `UP` when identity-service answers its health with `UP`, its database included; `DOWN` (503) otherwise. No
         *     session and no detail: which part failed stays in the service's own health and logs. The answer is kept for 5
         *     seconds, so the service is asked at most once per period; limited to 30 calls a minute per address (429 with
         *     `Retry-After`). Probed by the monitoring stack (`deploy/platform/monitoring`, alert `TaxfillerDeepHealthFailing`).
         */
        get: operations["deepHealth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/flags": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The client feature flags, evaluated for the caller
         * @description Only flags marked `client: true` in the registry, evaluated for the signed-in user, or the values
         *     everyone gets when nobody is signed in. Flags carry no data and decide no access, so no session is
         *     required. The route exists only when the BFF runs with the flag service. A valid session or bearer
         *     token personalizes the answer; an invalid bearer token is 401.
         */
        get: operations["getFlags"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/legal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The legal documents in force and their versions (V08, public)
         * @description Public: no session. Passes identity-service's `GET /v1/legal` (V05) unchanged: every document with the version in
         *     force, the date it is in force from (null while a draft) and its languages. `Cache-Control: public, max-age=300`.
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
    "/api/v1/legal/{document}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One legal document in force as Markdown with its version and date (V08, public)
         * @description Public: no session, no CSRF token. Relays identity-service's `GET /v1/legal/{document}` (V05) and wraps the
         *     Markdown in JSON so the version and the date travel with the text. `lang` is `bg` or `en`; without it the
         *     text is Bulgarian. The BFF asks identity with the ETag it was given last (a 304 there is cheap), keeps the
         *     last good text of each document and language, and answers 304 itself when the visitor's `If-None-Match` names the
         *     current version; if identity is down the kept text is served. `ETag` is identity's
         *     `"<document>-<lang>-<version>"`. The Markdown is text only: the client must not render raw HTML from it.
         *     Unknown document 404 `legal_document_not_found`; unsupported `lang` 404 `legal_language_not_found`.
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
    "/api/v1/estimate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Anonymous quick estimate from a few numbers
         * @description Public: no session, no CSRF token (no cookie is used; a stale cookie does no harm). Passes tax-engine's
         *     public `POST /v1/estimate` (no token). The body is validated here, passed on and the answer is passed back
         *     unchanged: the BFF calculates nothing. `low` and `high` are the provisional band around `result`
         *     (`verify` always names `estimate.band_percent`, so the screen says "about" and shows the
         *     not-legal-advice line). Nothing is stored; the request body and the amounts are never logged.
         *
         *     **Rate limit** per client address (the client address Fastify resolves: `X-Forwarded-For` when
         *     `TRUST_PROXY=true`, else the connection address), fixed window, default 10 per 60 seconds
         *     (`ESTIMATE_RATE_LIMIT`, `ESTIMATE_RATE_WINDOW_SECONDS`), counted in Redis with the address hashed. Every
         *     request counts, valid or not. Over the limit: 429 `rate_limited` with `Retry-After` in seconds. If the
         *     counter store is down the call is let through (the landing page keeps working).
         */
        post: operations["estimate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/analytics/view": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Count one opened screen by its route template (OP03)
         * @description The app calls this once per screen focus with the screen's **route template** (Expo Router's file route,
         *     for example `/cases/[id]`), never the address in the address bar. Signed in or signed out: no session is
         *     needed and no CSRF token is checked (like `/api/v1/estimate`); a session, when there is one, only keys the
         *     rate limit.
         *
         *     **What is accepted.** `{route}` and nothing else. `route` starts with `/`, has at most 120 characters, and
         *     each segment is a lower-case word (`a-z`, words joined by `-`) or a placeholder (`[id]`, `[...rest]`,
         *     `:id`); `/` alone is allowed. No query string, no fragment, no trailing `/`, no route group such as
         *     `(tabs)`. Anything else is 400 `validation_failed` and nothing is forwarded. The same rule is the second
         *     line of defence in admin-service (`RouteTemplateFilter`), which counts anything else under `(other)`.
         *
         *     **When something is sent.** Only when all hold: the flag `ops.product_analytics` is on, the BFF has
         *     `UMAMI_URL` and a `UMAMI_WEBSITE_ID`, and the request carries neither `DNT: 1` nor `Sec-GPC: 1`. Otherwise
         *     the answer is still 204 and nothing is sent, so the app needs to know none of this.
         *
         *     **What is sent.** From the server to Umami's collect endpoint: the website id, the app's host name, the
         *     route template and a coarse device class (`phone` or `desktop`, derived here from the User-Agent, which is
         *     not passed on). No client address, cookie, user or session id, referrer, title or language. An unreachable
         *     or failing Umami is still 204 (counted in `bff_analytics_views_total{outcome="failed"}`); the route is never
         *     logged.
         *
         *     **Rate limit** per session (signed in) or client address (signed out), fixed window, default 60 per 60
         *     seconds (`ANALYTICS_RATE_LIMIT`, `ANALYTICS_RATE_WINDOW_SECONDS`), counted only while sending is on. Over
         *     the limit: 429 `rate_limited` with `Retry-After`. If the counter store is down nothing is sent (204).
         */
        post: operations["recordPageView"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/home": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The home screen - stages and where to continue (J11)
         * @description Composed by the BFF from filing-service (`GET /v1/cases`, then for the return of the **latest tax year**
         *     `GET /v1/cases/{id}/interview`, `/missing` and `/documents`). It calculates nothing and carries no amount or
         *     personal data.
         *
         *     `stages` is always the five stages in order (`questions`, `documents`, `details`, `review`, `prepared`),
         *     each `not_started`, `in_progress` or `done`:
         *     - `questions`: `done` when the interview step is done; `in_progress` once something is answered.
         *     - `documents`: `done` when the questions are done and no DOCUMENT is missing; `in_progress` once a document
         *       was added or the questions are done; else `not_started`.
         *     - `details`: `done` when the questions are done and no DETAIL is missing; `in_progress` when the questions
         *       are done and a detail is missing.
         *     - `review`: `done` from status `prepared` on; `in_progress` when the questions are done and nothing is
         *       missing.
         *     - `prepared`: `done` from status `prepared` on.
         *
         *     `next` is the one place "Continue" opens: the interview (where the person left off) while questions are
         *     open, else the first `missing` entry (`documents`, `details` or `interview` with its `key`), else `review`,
         *     or `prepared` once prepared. Without a case: `case` and `progress` are null, every stage `not_started`, `next`
         *     is `interview`. The documents read is best effort; when it fails the home still opens.
         */
        get: operations["getHome"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Start sign-in (redirect to identity-service, code flow with PKCE)
         * @description Sets the short-lived `tf_login` cookie (10 minutes, path `/api/v1/auth`) that binds the attempt to this browser.
         */
        get: operations["login"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Finish sign-in (target of the identity redirect)
         * @description Exchanges the code, creates a new session (a new id every time: an id planted earlier is useless),
         *     sets the session cookie and redirects to the web app.
         */
        get: operations["loginCallback"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * End the cookie session
         * @description Answers 204 even when nobody is signed in. With a cookie session the CSRF header is required; the BFF session ends and identity's session of this sign-in (its refresh token, its entry under "Your devices") is ended too, best effort.
         */
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Create an account
         * @description Passes identity-service's `POST /v1/users`. The answer is the same whether or not the address existed.
         *     Public: no session, no CSRF token. `acceptTerms` (D15) is passed on with the channel the BFF derives from
         *     `X-Client-Platform` (`ios`/`android`: `app`, otherwise `web`); `false` is 400 `terms_not_accepted`.
         */
        post: operations["register"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/client-claims/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Claim my data kept by an accountant, by creating my account (AC06)
         * @description Passes identity-service's `POST /v1/client-claims/accept` with the code from the claim link, the address it was
         *     sent to and a new password. Public: no session, no CSRF token. `acceptTerms` must be true; the channel comes
         *     from `X-Client-Platform` as for registration. The new account (already verified) has the managed taxpayer's id,
         *     so the return and documents the accountant prepared are the person's own; the accountant's workspace owner gets
         *     a grant the person can revoke. Then sign in as usual. Refusals: 404 `claim_not_found` (unknown, used, replaced
         *     or expired link, or another address; also while the flag is off), 409 `account_exists`, 400 `weak_password`,
         *     `terms_not_accepted`, `validation_failed`.
         */
        post: operations["acceptClientClaim"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/verify-email": {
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
         * @description Public: no session, no CSRF token.
         */
        post: operations["verifyEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/password-reset/requests": {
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
         * @description Passes identity-service's `POST /v1/password-reset/requests`. Public: no session, no CSRF token. Answers 202
         *     with the same body for every well-formed address and every outcome (unknown address, unverified account,
         *     identity's own limits, identity not reachable), so it cannot be used to find out who has an account. Only a
         *     malformed address is refused (400, format only). The browser's address (`req.ip`, which follows
         *     `TRUST_PROXY`) goes to identity in `X-Client-Ip` for its per-address limit; an `X-Client-Ip` header sent by
         *     the browser is ignored. The link in the mail is valid once, for 30 minutes. Address and token are never logged.
         */
        post: operations["requestPasswordReset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/password-reset/confirm": {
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
         * @description Passes identity-service's `POST /v1/password-reset/confirm`. Public: no session, no CSRF token. On success every
         *     session of the account is ended (the person signs in again). A weak password does not spend the link.
         */
        post: operations["confirmPasswordReset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who is signed in
         * @description `csrfToken` and `sessionExpiresAt` are present only for a cookie session (a bearer caller has no
         *     session). The browser sends `csrfToken` back in `X-CSRF-Token` on changing requests.
         */
        get: operations["getMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bootstrap": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the client's entry gates need, in one call (GQ06)
         * @description One answer for the first screen of a signed-in person: `me` (as `GET /api/v1/me`), `flags` (as
         *     `GET /api/v1/flags`), `firm` (as `GET /api/firm/v1/me`, only for a firm member) and `portal` (the portal contact
         *     of `GET /api/portal/v1/account`, only for a contact with an active access). It replaces the round trips of
         *     `me`, then `flags` and `firm/me`, then the portal home, before the first screen.
         *
         *     Each part is read on its own with the caller's own token and has a `status`: `ok` (with `value`), `none` (not
         *     applicable: not a firm member, not a portal contact) or `unavailable` (with `code`: `upstream_timeout`,
         *     `upstream_error` or `not_available` when this deployment has no such service). One failing part never fails the
         *     answer: the rest are still 200. The separate endpoints stay for later refreshes. Without a session it is 401
         *     (a signed-out client reads `GET /api/v1/flags` instead). `Cache-Control: no-store`.
         */
        get: operations["getBootstrap"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/jurisdictions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The countries and tax years the caller may start a return in, and the default
         * @description tax-engine `GET /v1/jurisdictions` (CY07), called with the caller's own token and passed on unchanged: every
         *     served pack (`open` or `closed`) of a country whose flag `jurisdiction.<cc>_enabled` is on for the caller, in
         *     country and year order, with currency, languages and deadline. `default` is the newest open year of the default
         *     country (null when nothing is open). New cases start only in an `open` year; a `closed` one is listed for
         *     existing cases and reprints. The client shows a country choice only when more than one country is listed and a
         *     year choice only when more than one year of the country is open.
         *
         *     The BFF keeps the answer per caller for a short time (`JURISDICTIONS_TTL_SECONDS`, default 30; 0 turns it off);
         *     a failed read is never kept. 503 `engine_unavailable` when the registry is down.
         */
        get: operations["listJurisdictions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/jurisdictions/{country}/{year}/ui": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The country wording of the screens of a jurisdiction (CY18)
         * @description tax-engine `GET /v1/{country}/{year}/ui`, called with the caller's own token and passed on unchanged: the `ui`
         *     messages of the pack (the tax authority's name, the personal number's name, the form numbers), per language, then
         *     key. The client shows them instead of words of its own; an empty `messages` leaves the client's words. 404
         *     `jurisdiction_not_found` for a country or year that is not one, or the engine's `jurisdiction_not_supported`.
         */
        get: operations["getJurisdictionUi"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/jurisdictions/{country}/{year}/obligation-questions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The questions of a person's short profile, for "My obligations" (TX20)
         * @description tax-engine `GET /v1/{country}/{year}/obligation-questions`, called with the caller's own token and passed on
         *     unchanged. The client asks a question when one of its `askWhen` holds and has no question of its own.
         *
         *     404 `not_found` while the flag `portal.obligations` is off (tax-engine reads it for the caller),
         *     `obligations_not_defined` for a year whose rule pack has none, `jurisdiction_not_found` for a country or year that
         *     is not one, or the engine's `jurisdiction_not_supported` and `tax_year_not_supported`.
         */
        get: operations["getObligationQuestions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/jurisdictions/{country}/{year}/obligations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * What the person files, pays and registers, and when (TX20)
         * @description tax-engine `POST /v1/{country}/{year}/obligations`, called with the caller's own token and passed on unchanged. The
         *     answers are personal: they travel in the body only, nothing is stored or logged on the way, no error repeats one,
         *     and the answer is `Cache-Control: no-store`.
         *
         *     A question left out (not optional) is "not known": what depends on it is in `undecided`. `annualReturn.status`
         *     `not_found` means that no reason was found in these answers, not that no return is needed.
         *
         *     400 `validation_failed`: the body does not have the shape, or `errors` names a question whose answer does not fit
         *     (`not_an_option`, `not_a_date`) or `answers` with `unknown_question`. 404 as for the questions.
         */
        post: operations["getPersonObligations"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/jurisdictions/{country}/{year}/advance-tax/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the form of a person's quarterly advance tax asks (TX23)
         * @description tax-engine `GET /v1/{country}/{year}/advance-tax/layout`, called with the caller's own token and passed on unchanged: the
         *     kinds of income with their statutory expenses, and the quarters with the date of each (`due: null`: no advance tax by law,
         *     `noAdvance` says why).
         *
         *     404 `not_found` while the flag `portal.advance_tax` is off (tax-engine reads it for the caller), `advance_tax_not_defined`
         *     for a year whose rule pack has none, `jurisdiction_not_found` for a country or year that is not one, or the engine's
         *     `jurisdiction_not_supported` and `tax_year_not_supported`.
         */
        get: operations["getAdvanceTaxLayout"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/jurisdictions/{country}/{year}/advance-tax": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The advance tax a person owes for the quarters of a year (TX23)
         * @description tax-engine `POST /v1/{country}/{year}/advance-tax/compute`, called with the caller's own token and passed on unchanged. The
         *     amounts are personal: they travel in the body only, nothing is stored or logged on the way, no error repeats one, and the
         *     answer is `Cache-Control: no-store`. No file for the tax authority is made: `form.fileAvailable` is always false.
         *
         *     400 `validation_failed`: the body does not have the shape; `advance_tax_input_invalid` and `advance_tax_kind_unknown`: the
         *     engine refused it. 404 as for the layout.
         */
        post: operations["computeAdvanceTax"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/document-types": {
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
         *     Reference data, the same for every caller; the client searches and filters it. Read for the person, or for the firm of a token that carries one.
         *
         *     The BFF keeps one copy per version and asks document-service again after a short time whether the caller may see
         *     it (`JURISDICTIONS_TTL_SECONDS`). `ETag` is the country and version (`"BG-1"`); a matching `If-None-Match` is 304.
         *     404 `not_found` while the flag `documents.type_registry` is off for the caller.
         */
        get: operations["listDocumentTypes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's cases
         * @description A bare array, as filing-service returns it.
         */
        get: operations["listCases"];
        put?: never;
        /**
         * Start (or get) the case for a country and tax year
         * @description filing-service `POST /v1/cases`. One original case per taxpayer, country and year; the answer is 200 either way.
         *     `country` and `taxYear` are both optional (CY17): a missing one is the pack registry's default
         *     (`GET /api/v1/jurisdictions`, `default`), so an older client that sends only `taxYear` or nothing keeps working.
         *     The case is pinned to the registry's pack version and currency and carries `jurisdiction` (with the pack's
         *     `languages`, which the BFF adds from the registry when it can read it).
         *
         *     Refusals keep their status and code from filing-service: 400 `jurisdiction_not_supported` (a country the registry
         *     does not list, or one switched off for this person), 400 `tax_year_not_supported` (a listed country, an unlisted
         *     year), 409 `jurisdiction_not_open` (the year is closed for new cases, or nothing is open), 503
         *     `engine_unavailable` (the registry could not be read; nothing was stored, try again).
         */
        post: operations["createCase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One case */
        get: operations["getCase"];
        put?: never;
        post?: never;
        /**
         * Delete one own draft return for good (V49)
         * @description filing-service `DELETE /v1/cases/{id}` with the caller's own token and the `If-Match` sent here. The taxpayer
         *     **in person** only: a session that acts for a client is refused by the BFF itself (403
         *     `owner_in_person_required`, nothing called), as for consents and paid plans. Flag `privacy.draft_delete` is
         *     filing-service's to read (off: 404 `not_found`). The documents and prepared copies of the case are deleted too;
         *     nothing can be restored. A repeated call answers 404 `case_not_found`: after a lost answer the case is deleted.
         */
        delete: operations["deleteCase"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/interview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The current interview step
         * @description filing-service `GET /v1/cases/{id}/interview`. The step is rendered by the client from data only
         *     (`contracts/questions/README.md`; the schema is `InterviewStep` in `tax-engine.yaml`).
         */
        get: operations["getInterview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/answers/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Save the answer to a question; returns the next step */
        put: operations["putAnswer"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Everything the documents page needs, from three calls merged
         * @description Calls filing-service for the required documents and for the case's documents by source, and
         *     document-service for the stored documents (the filing call has a 2 second limit; if it fails the list is
         *     shown as document-service reported it). Each stored document gets `source`, `proposalStatus`,
         *     `confirmed: true` (scanned and confirmed), `typed: true` (typed by hand), `label` (the short name from
         *     filing-service, when filled in) and `warnings` when there are any; typed documents document-service never saw are added as
         *     `{documentId, status: "done", docType, source: "TYPED", typed: true, createdAt, updatedAt}`.
         *     The client builds tile state from this alone. When one half is missing the other is returned with
         *     `partial: true`. A 403 or 404 from either is never softened.
         */
        get: operations["getDocumentsPage"];
        put?: never;
        /**
         * Register an upload and get the pre-signed URL
         * @description Looks up the case (for its tax year), then document-service `POST /v1/documents`. The client then `PUT`s the
         *     bytes to `uploadUrl` directly (not through the BFF) and calls `complete`. The BFF does not rewrite
         *     `uploadUrl`.
         */
        post: operations["createDocument"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/required": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Documents the case's answers make necessary */
        get: operations["getRequiredDocuments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/{documentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Status, document type and extracted fields (when done)
         * @description document-service `GET /v1/documents/{id}`; the case id in the path is validated for shape only, the service checks ownership.
         */
        get: operations["getDocument"];
        put?: never;
        post?: never;
        /**
         * Delete one document with what was stored for it (J08)
         * @description Two steps. First filing-service removes the confirmed or typed values and any proposal (`If-Match` is passed on;
         *     a stale version is 409 `case_changed` and nothing else happens). Then document-service deletes the original,
         *     page images and extraction; its 404 is fine when filing-service removed something (a typed document never
         *     reached it). When filing-service knows nothing of the document (a scan nobody confirmed) only document-service
         *     is asked and the answer is 204. When document-service fails after filing-service removed the values the answer
         *     is 502; trying again removes the file (filing-service then answers 404, which is fine).
         */
        delete: operations["deleteDocument"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/{documentId}/complete": {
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
    "/api/v1/cases/{id}/documents/{documentId}/pages/{file}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Page image for the confirm screen
         * @description `file` is `<zero-based page>.png`. The page holds personal data, so the BFF answers
         *     `Cache-Control: private, max-age=300` (this browser only, briefly), not document-service's `no-store`.
         */
        get: operations["getPageImage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/proposals/{documentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The scanner's proposed fields, with labels */
        get: operations["getProposal"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/proposals/{documentId}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Store the values a person confirmed */
        post: operations["confirmProposal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/broker-csv": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Import a trade list (CSV, our own neutral layout) as one broker_statement document per row (K19)
         * @description Flag `documents.broker_csv` (decided by document-service: 404 `not_found` while off for the taxpayer). The body
         *     is the file as `text/csv`, at most 2 MiB (413 `file_too_large` before any call; another type 415
         *     `unsupported_content_type`). The layout is our own (`neutral_csv_v1`), not a broker's: required columns
         *     `trade_date`, `instrument`, `asset_kind`, `currency`, `proceeds`, `cost`; optional `isin`, `venue`,
         *     `regulated_market`, `income_code` (rules in document-service `POST /v1/imports/broker-csv`). The BFF adds the
         *     case's tax year and relays document-service's answer; a refused file is 422 `broker_csv_invalid` with `issues`
         *     (row, column, code; never a cell). Each row becomes a document of type `broker_statement` with its proposal in
         *     filing-service shortly after; the same file again makes nothing new (`created` 0).
         */
        post: operations["importBrokerCsv"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/documents/broker-csv/template": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The header-only template of the trade list (K19, public)
         * @description One line with every column name of `neutral_csv_v1` (required ones first), no data row; no session needed.
         */
        get: operations["brokerCsvTemplate"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/proposals/confirm-many": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm the proposals of many documents (an imported trade list) with the values they hold (K19)
         * @description Flag `documents.broker_csv` (decided by filing-service: 404 while off). filing-service
         *     `POST /v1/cases/{id}/proposals/confirm-many` relayed: one case version for the call; documents without a proposal
         *     yet are in `waiting` (ask again shortly), ones that are not ready stay pending and are in `refused` with a code.
         */
        post: operations["confirmManyProposals"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/fields/{docType}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The fields of a document type, to type one by hand (J08)
         * @description filing-service `GET /v1/cases/{id}/documents/fields/{docType}` relayed unchanged (labels, types, required, `choice` options).
         */
        get: operations["getDocumentFields"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/{documentId}/values": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The values stored for one document, to edit them (J08)
         * @description filing-service `GET /v1/cases/{id}/documents/{documentId}/values` relayed unchanged; `Cache-Control: no-store`. 404 `document_not_found` when nothing is stored for it.
         */
        get: operations["getDocumentValues"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/{documentId}/text": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The text and values the scan read, whatever the document type (K27, flag `documents.recognized_text`)
         * @description document-service `GET /v1/documents/{documentId}/text` relayed unchanged; `Cache-Control: no-store`. 404 `text_not_found` when no text is kept for it.
         */
        get: operations["getDocumentText"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/{documentId}/manual": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Type the values of a document instead of scanning it
         * @description The BFF does not forward `If-Match` on this call (the code passes only the body); filing-service therefore skips the version check.
         */
        post: operations["enterDocumentManually"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/documents/{documentId}/placement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Keep a document on its tile, or move it to another type (TX21)
         * @description filing-service `PUT /v1/cases/{id}/documents/{documentId}/placement`. The scanner's reading is a proposal: a
         *     document read as another type stays where it was added until the person keeps it there (`docType` of the tile) or
         *     moves it (`docType` it was read as, or any other). No value is stored and the case version stays.
         */
        put: operations["placeDocument"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/details": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Your details (M07)
         * @description filing-service `GET /v1/cases/{id}/details`, relayed unchanged (`DetailsResponse` in `filing.yaml`): `stored`
         *     with the personal number masked, and `suggested` values from confirmed documents while nothing is
         *     stored. `?reveal=egn` is passed on (owner in person only; a delegate gets 403 `owner_in_person_required`).
         *     `Cache-Control: no-store`. The BFF never logs the body.
         */
        get: operations["getDetails"];
        /**
         * Save your details (M07)
         * @description filing-service `PUT /v1/cases/{id}/details` with `If-Match`. A 400 `validation_failed` is relayed with its
         *     `errors[{field, code}]` so the screen can mark each field; values are never echoed. A save bumps the case
         *     version (the returned `case.version` is the one to send next).
         */
        put: operations["putDetails"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/missing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What is still needed (the "to finish" screen, M08)
         * @description filing-service `GET /v1/cases/{id}/missing`, with a `target` added to each entry so the client opens the exact
         *     place without knowing the rules: QUESTION → `{screen: "interview", key}` (route `/interview/<key>`),
         *     DOCUMENT → `{screen: "documents", key}` (the tile of that document type), DETAIL → `{screen: "details",
         *     key}` (the field). An empty `missing` means the review can open. filing's 503 `engine_unavailable` becomes
         *     503 with the same code (the screen offers "try again").
         */
        get: operations["getMissing"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The review screen (M09)
         * @description Composed by the BFF from filing-service (`GET /v1/cases/{id}`, `/computation`, `/missing`) and
         *     submission-service (`GET /v1/preparations?caseId=`, newest first). The BFF **calculates nothing**: every
         *     amount is the engine's decimal string, passed through. It only groups:
         *     - `result`: from `tax.result` (< 0 refund, > 0 to pay, 0 nothing), its absolute value as `amount`, and
         *       `tax.discount`.
         *     - `cards`: one per income category present, one for reliefs, one for tax; each line carries the
         *       engine's label, value and an `edit` target (the question or document behind its first ref:
         *       `answer:<key>` → interview, `item:<id>` → documents; none → no Edit link).
         *     - `warnings`: the engine's `issues` with severity WARNING (each must be acknowledged before preparing,
         *       `ackRequired: true`) and ERROR (block preparing; `blocking: true`).
         *     - `verify`: not empty → the client shows the not-legal-advice line.
         *     - `canPrepare`: no missing entries, no ERROR issues, status `in_progress`, `ready_for_review` or
         *       `prepared` (not while the return is with the client or approved, PV11).
         *     - `preparation`: the newest preparation for **this** case version, else null (an older version's
         *       preparation is listed in `previousPreparations` only).
         *     Viewing the review does not change the case status. As built: an `item:<id>` ref is turned into its
         *     document type with one best-effort `GET /v1/cases/{id}/documents` (2 s; on failure the key is the item id);
         *     reads that disagree on the case version give 409 `case_changed`; submission-service down → the review
         *     still opens with `preparation: null`.
         */
        get: operations["getReview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/prepare": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Prepare the return from the reviewed version (M06)
         * @description Orchestrated by the BFF; each service authorizes for itself on the user's token.
         *     1. Re-reads the computation of the current version; `If-Match` must equal it (else 409 `case_changed`).
         *     2. Every WARNING issue code must be in `acknowledged` (else 409 `warnings_not_acknowledged` with the
         *        missing codes in `codes`); ERROR issues → 422 `computation_has_errors`.
         *     3. filing `POST /v1/cases/{id}/transitions {to: ready_for_review}` with `If-Match` when the status is
         *        `in_progress` (filing refuses with 409 `case_not_complete` while anything is missing).
         *     4. submission `POST /v1/preparations {caseId, caseVersion}` with an `Idempotency-Key` derived from case id
         *        and version (a repeat returns the same preparation).
         *     5. filing transition `to: prepared` when not already prepared (a case `awaiting_client_approval` or `approved`
         *        keeps its status, PV11).
         *     A transition does not change the case version, so the preparation's `caseVersion` is the reviewed one.
         *     Order of checks as built: missing or malformed `If-Match` → 400 `validation_failed`; ERROR issues (422)
         *     before unacknowledged warnings (409).
         *     If step 4 fails after step 3, the case stays `ready_for_review` (harmless; any edit drops it back to
         *     `in_progress`) and the error is relayed.
         */
        post: operations["prepareReturn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/document-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The documents the accountant asked the client for (N12)
         * @description filing `GET /v1/cases/{id}/document-requests`, passed through. Works in the client's own session and in an
         *     accountant's acting session (the case call then carries the delegated token). Never cached.
         */
        get: operations["listDocumentRequests"];
        put?: never;
        /**
         * Ask the client for documents (N12, accountant acting for the client)
         * @description filing `POST /v1/cases/{id}/document-requests`. 1 to 20 items, each a document kind and an optional note of at
         *     most 200 characters; a malformed body is 400 `validation_failed` and nothing is called. The client's own session
         *     gets 403 `delegate_required` from filing-service.
         */
        post: operations["createDocumentRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/document-requests/{requestId}/items/{itemId}/dismiss": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The client says "I don't have this" (N12)
         * @description filing `POST .../items/{itemId}/dismiss` with a reason code (`dont_have`, `not_applicable`, `other`). The client
         *     in person only (an acting session gets 403 `owner_in_person_required`).
         */
        post: operations["dismissDocumentRequestItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/document-requests/{requestId}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The accountant who asked withdraws the request (N12)
         * @description filing `POST .../cancel`; anyone but the requester gets 403 `not_requester`, a closed request 409 `request_not_open`.
         */
        post: operations["cancelDocumentRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The timeline of the case (PV19; no names, no values)
         * @description filing `GET /v1/cases/{id}/history`, passed through. Each entry: number, kind, time, case version, a stable
         *     subject and the actor's role (`owner`, `delegate`, `staff`, `system`); the statuses of a status change.
         *     `complete` false: the case was answered before its history was kept, restore is refused. Works in the client's
         *     own session and in an accountant's acting session. Never cached.
         */
        get: operations["getCaseHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/versions/{from}/compare/{to}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Two versions of the case side by side (PV19)
         * @description filing `GET /v1/cases/{id}/versions/{from}/compare/{to}`, passed through. Answer differences by question key;
         *     form-row differences when both versions have a stored computation (else `formRows` is absent and
         *     `versionsWithoutComputation` names the versions). A version that is not a whole number from 0 is 404
         *     `version_not_found` without a call. Never cached.
         */
        get: operations["compareCaseVersions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Apply the answers of an earlier version again, as a new version (PV19)
         * @description filing `POST /v1/cases/{id}/restore`. The body is `{ "version": n }` (a whole number from 0, else 400
         *     `validation_failed` and nothing is called); `If-Match` is passed on. Like any change it drops a ready,
         *     prepared or approved return to `in_progress`. Refusals from filing-service are relayed: 409 `case_changed`,
         *     `nothing_to_restore`, `history_incomplete`, `case_not_editable`; 403 `case_locked`; 404 `version_not_found`.
         */
        post: operations["restoreCaseVersion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/mark-filed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record that the taxpayer filed the return with the NRA (PV20)
         * @description filing `POST /v1/cases/{id}/transitions {to: filed}` with the version in `If-Match` (missing or malformed: 400
         *     `validation_failed`, nothing called). Only the taxpayer in person, from `prepared` or `approved`, with the
         *     reviewed computation stored; from then on the return is frozen and changed only by a corrective return.
         *     Refusals are relayed: 403 `owner_in_person_required`, 409 `illegal_transition`, `computation_missing`,
         *     `case_changed`.
         */
        post: operations["markFiled"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/corrections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start a corrective return of a filed return (PV20)
         * @description filing `POST /v1/cases/{id}/corrections`: a new case of kind `corrective`, linked to the filed return and its
         *     frozen version, prefilled from it; the person then goes through the normal flow (`POST /api/v1/cases` for the
         *     year answers the correction from now on). Refusals are relayed: 409 `case_not_filed`,
         *     `correction_already_open`, `not_latest_return`; 403 for a delegate without `filing:prepare`.
         */
        post: operations["startCorrection"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/correction": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The correction side of a case and the phase of the correction window (PV20)
         * @description filing `GET /v1/cases/{id}/correction`, relayed, `no-store`: what a corrective case corrects, the open
         *     correction of a filed one, `canStart`/`blockedBy`, the phase of the rule pack's window (`[verify deadline]`)
         *     and `noticeRequired` (show "check the deadline with the NRA").
         */
        get: operations["getCorrectionState"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/send-to-client": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a complete return to the client for approval (PV11, accountant)
         * @description The accountant, acting for the client (acting session: the case call carries the delegated token), sends the
         *     return to the client: filing `POST /v1/cases/{id}/transitions {to: awaiting_client_approval}` with the version in
         *     `If-Match`. filing-service allows it from `ready_for_review` or `prepared` when nothing is missing and the
         *     caller holds `filing.prepare` (scope `filing:prepare`); filing records `case.awaiting_approval` so the client
         *     can be told. Any later change to the return drops it back to `in_progress`.
         *     Missing or malformed `If-Match`: 400 `validation_failed` (nothing is called).
         */
        post: operations["sendToClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve the return the accountant sent (PV11, the client in person)
         * @description filing `POST /v1/cases/{id}/transitions {to: approved}` with the version in `If-Match`, so the approval is for
         *     the version the client looked at (another version: 409 `case_changed`). Only the client in person may
         *     approve (`filing.approve`, in person): an accountant acting for the client gets 403
         *     `owner_in_person_required` from filing-service, relayed. filing records `case.approved`. A change after the
         *     approval sends the case back to `in_progress` and voids the approval (journey 13).
         *     Missing or malformed `If-Match`: 400 `validation_failed` (nothing is called).
         */
        post: operations["approveReturn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/send-back": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the return back to the accountant with a note (PV11, the client in person)
         * @description filing `POST /v1/cases/{id}/transitions {to: in_progress, note}` with the version in `If-Match`: the case goes
         *     back to `in_progress` and the note shows on the case (`statusNote`) until its next status change. The note is
         *     stored by filing-service only; it is never logged or put in an event. In person only, like approving.
         *     Missing or malformed `If-Match`, a note over 500 characters or an unknown field: 400 `validation_failed`.
         */
        post: operations["sendBackReturn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/preparations/{preparationId}/form.pdf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The prepared form 2001 as PDF (M10)
         * @description Streamed from submission-service `GET /v1/preparations/{id}/form.pdf`; the BFF first checks that the
         *     preparation belongs to this case (else 404). `Cache-Control: private, no-store`,
         *     `Content-Disposition: attachment; filename="form-2001-<year>.pdf"` (`?inline=1` → `inline`, for the
         *     in-app viewer). The body is never logged or buffered to disk.
         */
        get: operations["downloadPreparedPdf"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Start admin sign-in (OIDC client `taxfiller-admin`)
         * @description Answers only to the admin app origin (else 404). Identity refuses the admin client to anyone who is
         *     not staff or did not use a second factor. Sets `tf_admin_login` (10 minutes, path `/api/admin/auth`).
         */
        get: operations["adminLogin"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/auth/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Finish admin sign-in
         * @description On success sets the admin session cookie and redirects to the admin app. A refused sign-in redirects to
         *     the admin app with `?signin_error=<reason>`.
         */
        get: operations["adminLoginCallback"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The signed-in admin */
        get: operations["adminMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** End the admin session */
        post: operations["adminLogout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/flags": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every flag with its targeting for one environment
         * @description admin-service `GET /v1/admin/flags`.
         */
        get: operations["adminListFlags"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/flags/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Replace the rule of one flag in one environment
         * @description The whole rule replaces the previous one. Unknown properties are rejected (400 `validation_failed`).
         */
        put: operations["adminUpdateFlag"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/flags/{key}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Who changed a flag, when, from what to what */
        get: operations["adminFlagHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/flags/{key}/evaluate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Dry run, the value a subject would get now */
        get: operations["adminEvaluateFlag"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Find an account by exact e-mail address
         * @description identity `GET /v1/admin/users?email=`. Exact match only. The address is a query parameter; the admin app keeps it out of its own URL.
         */
        get: operations["adminFindUser"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/{id}/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Signed-in clients of an account */
        get: operations["adminUserSessions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/{id}/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Replace the roles of an account
         * @description Role names must match `^[A-Z][A-Z_]{1,39}$`; identity rejects unknown ones with `unknown_role`. `TAX_USER` is always kept.
         */
        put: operations["adminSetRoles"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/{id}/{action}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Lock, unlock, resend verification, sign out everywhere
         * @description `action` is one of `lock`, `unlock`, `resend-verification`, `sign-out-everywhere`; anything else is 400
         *     `validation_failed`. SUPPORT may not act on an ADMIN account.
         */
        post: operations["adminUserAction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/accountants": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The accountant verification queue (N01)
         * @description identity `GET /v1/admin/accountants?status=`; SUPPORT and ADMIN. Default status `pending`.
         */
        get: operations["adminListAccountants"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/accountants/{userId}/{decision}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve, reject or suspend an accountant (N01)
         * @description identity `POST /v1/admin/accountants/{userId}/{decision}`; ADMIN only. `reject` and `suspend` need a `reason`
         *     from the closed list (else 400 `reason_required` or `validation_failed`); `approve` takes none and gives the
         *     ACCOUNTANT role. Identity answers 409 `transition_not_allowed` or `cannot_decide_own_profile`.
         */
        post: operations["adminDecideAccountant"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask for emergency read access to one user's data (PV13b)
         * @description identity `POST /v1/admin/break-glass` with the staff member's own token; SUPPORT only. The user's account id, a reason code and the support ticket reference, never free text. Identity answers 400 `self_target_not_allowed`, 403 `staff_target_not_allowed` or `second_factor_required`, 404 `user_not_found`.
         */
        post: operations["adminRequestBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/mine": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My emergency access requests, newest first (PV13b)
         * @description identity `GET /v1/admin/break-glass/mine`; SUPPORT only.
         */
        get: operations["adminMyBreakGlass"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/pending": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The approval queue (PV13b)
         * @description identity `GET /v1/admin/break-glass`; ADMIN only. Requests filed within the last 24 hours, oldest first.
         */
        get: operations["adminPendingBreakGlass"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/active": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The emergency access open in this admin session (PV13b)
         * @description What the banner shows: who, why and until when. Never the token. 404 `break_glass_not_open` when none, 410 `break_glass_expired` once it ran out (the BFF then drops it).
         */
        get: operations["adminActiveBreakGlass"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/{id}/open": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Open an approved request and start the read-only session (PV13b)
         * @description identity `POST /v1/admin/break-glass/{id}/token` with the requester's own token. The 30-minute read-only token stays in the BFF under this admin session and is never sent to the browser. One open session per admin session (409 `break_glass_already_open`); 404 `break_glass_not_found` when it is not one of the caller's requests; identity answers 409 `break_glass_not_approved` or `break_glass_lapsed`.
         */
        post: operations["adminOpenBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/{id}/end": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * End the emergency access now (PV13b)
         * @description Drops the token held in the BFF, then identity `POST /v1/admin/break-glass/{id}/end` records the end. 204 when identity says it had already run out (`break_glass_not_open`).
         */
        post: operations["adminEndBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/{id}/{decision}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve or reject another staff member's request (PV13b)
         * @description identity `POST /v1/admin/break-glass/{id}/approve|reject`; ADMIN only. Never on one's own request (403 `second_admin_required`); 409 `break_glass_not_pending` or `break_glass_lapsed`.
         */
        post: operations["adminDecideBreakGlass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/{id}/cases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The user's cases, read only (PV13b)
         * @description filing `GET /v1/cases` with the break-glass token held in the BFF (SUPPORT role, claim `bg`): filing decides `case.read` or `document.read` under the `breakGlass` condition (only the user the session was opened for) and records the read. 404 `break_glass_not_open` when this admin session has no open session with that id, 410 `break_glass_expired` once it ran out.
         */
        get: operations["adminBreakGlassCases"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/{id}/cases/{caseId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One case of the user, read only (PV13b)
         * @description filing `GET /v1/cases/{id}` with the break-glass token held in the BFF (SUPPORT role, claim `bg`): filing decides `case.read` or `document.read` under the `breakGlass` condition (only the user the session was opened for) and records the read. 404 `break_glass_not_open` when this admin session has no open session with that id, 410 `break_glass_expired` once it ran out.
         */
        get: operations["adminBreakGlassCase"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/{id}/cases/{caseId}/answers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The case's stored answers, read only (PV13b)
         * @description filing `GET /v1/cases/{id}/answers` (a pure read: nothing is marked obsolete or changed) with the break-glass token held in the BFF (SUPPORT role, claim `bg`): filing decides `case.read` or `document.read` under the `breakGlass` condition (only the user the session was opened for) and records the read. 404 `break_glass_not_open` when this admin session has no open session with that id, 410 `break_glass_expired` once it ran out.
         */
        get: operations["adminBreakGlassAnswers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/break-glass/{id}/cases/{caseId}/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The case's documents list, read only (PV13b)
         * @description filing `GET /v1/cases/{id}/documents` with the break-glass token held in the BFF (SUPPORT role, claim `bg`): filing decides `case.read` or `document.read` under the `breakGlass` condition (only the user the session was opened for) and records the read. 404 `break_glass_not_open` when this admin session has no open session with that id, 410 `break_glass_expired` once it ran out.
         */
        get: operations["adminBreakGlassDocuments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/usage/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Totals per metric for today, 7 days and 30 days */
        get: operations["adminUsageSummary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/usage/daily": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Counters per day, every day of the range present */
        get: operations["adminUsageDaily"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/usage/funnel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The six funnel steps in order */
        get: operations["adminUsageFunnel"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The signed-in devices of the account
         * @description Passed on from identity-service `GET /v1/users/me/sessions`; the device this request came from has `current: true`.
         */
        get: operations["listAccountSessions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/sessions/{id}": {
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
         * Sign out one device
         * @description The id is a session id from the list. 404 `session_not_found` when it is not one of the caller's. The BFF session of that device ends at once, not when its access token runs out.
         */
        delete: operations["signOutAccountSession"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/sessions/sign-out-everywhere": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign out of every device, this one included
         * @description When identity has ended all sessions every BFF session of the person (every device, this one included) is destroyed too and the cookie cleared.
         */
        post: operations["signOutAccountEverywhere"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/sessions/sign-out-others": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign out of every other device and stay signed in here (G17)
         * @description Passed on from identity-service `POST /v1/users/me/sessions/sign-out-others`. The BFF sessions of the identity sessions that ended are destroyed at once; this one stays. Answers how many ended. 409 `session_required` for a sign-in without a session id.
         */
        post: operations["signOutAccountOtherSessions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/reauthentication": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Type the password again before changing sign-in methods (G17)
         * @description Passed on from identity-service `POST /v1/users/me/reauthentication/password`; the password is never kept or logged. This sign-in then counts as recent for 5 minutes: linking or unlinking Google (and second-factor changes) answer 403 `reauthentication_required` without it. 403 `wrong_password`, 429 `too_many_attempts` (five wrong passwords lock the account for 15 minutes), 409 `no_password` (an account without one confirms with Google).
         */
        post: operations["reauthenticateAccount"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/password": {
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
         * @description Passed on to identity-service `POST /v1/users/me/password`; the password is never kept or logged. Needs a sign-in of this session within 5 minutes (else 403 `reauthentication_required`: the app asks for the password with `POST /api/v1/account/reauthentication` and tries again). 400 `weak_password`, 409 `no_password` (an account without one sets it through the password reset). Every other device is signed out (its BFF sessions end too); answers how many.
         */
        post: operations["changeAccountPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/email-change": {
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
         * @description Passed on to identity-service `POST /v1/users/me/email-change`; the address is never logged. Needs a recent sign-in as the password change does. A link goes to the new address (24 hours); the answer is the same whether or not the address can be used. 400 `same_email`, 429 `too_many_requests` (3 an hour per account).
         */
        post: operations["requestAccountEmailChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/email-change/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm an e-mail change with the token of the link (G17a)
         * @description Passed on to identity-service `POST /v1/users/me/email-change/confirm`, signed in to the same account; the token is never logged. The address switches, every other device is signed out (its BFF sessions end too) and the old address gets a notice; answers how many devices were signed out. 400 `invalid_token`, 409 `email_unavailable`.
         */
        post: operations["confirmAccountEmailChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/phone": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My phone number and whether it is verified (AF21)
         * @description Passed on from identity-service `GET /v1/users/me/phone`, for the signed-in person only. Only the four fields of `PhoneStatus` are passed on. 404 `not_found` while the flag `identity.phone_number` is off (the app then shows no phone section). `Cache-Control: no-store`.
         */
        get: operations["getAccountPhone"];
        /**
         * Set my phone number and text it a code (AF21)
         * @description Passed on to identity-service `PUT /v1/users/me/phone`; the number is checked to be E.164 (`+` and 7 to 15 digits) before the call, and is never logged. Needs a recent sign-in as the e-mail change does (403 `reauthentication_required`). 400 `invalid_phone` or `same_phone`, 429 `too_many_requests` (one code a minute, 5 a day), 404 while the flag is off.
         */
        put: operations["setAccountPhone"];
        post?: never;
        /**
         * Remove my phone number (AF21)
         * @description Passed on to identity-service `DELETE /v1/users/me/phone`; no recent sign-in is needed. The same answer when there was no number.
         */
        delete: operations["removeAccountPhone"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/phone/code": {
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
         * @description Passed on to identity-service `POST /v1/users/me/phone/code`. 409 `no_pending_phone`, 429 `too_many_requests` (wait until `resendAfter` of the last answer).
         */
        post: operations["resendAccountPhoneCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/phone/confirm": {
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
         * @description Passed on to identity-service `POST /v1/users/me/phone/confirm`; the code must be 6 digits and is never logged. 400 `invalid_code` (wrong, expired, used or none open), 429 `too_many_attempts` (the fifth wrong code ends it; ask for a new one).
         */
        post: operations["confirmAccountPhone"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/accountant/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My accountant profile and its verification status (N01)
         * @description Passed on from identity-service `GET /v1/users/me/accountant-profile` (owner in person). 404 `accountant_profile_not_found` before the first request.
         */
        get: operations["getAccountantProfile"];
        put?: never;
        /**
         * Ask to be verified as an accountant, or change a waiting or rejected request (N01)
         * @description Passed on to identity-service `POST /v1/users/me/accountant-profile`. Each submission waits for staff as
         *     `pending`; a verified or suspended profile is 409 `accountant_profile_locked`. Values are trimmed; an empty
         *     registration number is sent as null. Nothing typed here is logged. V46: the first submission needs `acceptances`
         *     with the accountant terms (400 `terms_not_accepted`, `unknown_document`; 409 `outdated_version`). 403
         *     `owner_in_person_required` while the session acts for a client.
         */
        post: operations["submitAccountantProfile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/accountant/profile/acceptances": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Whether I accepted the accountant terms (V46)
         * @description Passed on from identity-service `GET /v1/users/me/accountant-profile/acceptances`. 404
         *     `accountant_profile_not_found` before the first request; 403 `owner_in_person_required` while acting.
         */
        get: operations["getAccountantAcceptances"];
        put?: never;
        /**
         * Accept the accountant terms for myself (V46)
         * @description Passed on to identity-service. Codes: 400 `validation_failed`, `terms_not_accepted`, `unknown_document`; 409
         *     `outdated_version`; 404 `accountant_profile_not_found`; 403 `owner_in_person_required` while acting.
         */
        post: operations["acceptAccountantTerms"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/tier": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My account tier and upgrade request (AC02)
         * @description Passed on from identity-service `GET /v1/users/me/tier` (owner in person), read fresh (the `tier` in
         *     `GET /api/v1/me` comes from the token and changes at the next refresh).
         */
        get: operations["getAccountTier"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/tier/upgrade": {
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
         * @description Passed on to identity-service `POST /v1/users/me/tier/upgrade`: the accountant profile request, `pending` until
         *     staff approve it (the tier stays `personal` until then). 409 `accountant_profile_locked` for a verified or a
         *     staff-suspended profile. V46: `acceptances` as on the profile submission, with the same codes. Values are trimmed; an empty registration number is sent as null. Nothing typed here is
         *     logged.
         */
        post: operations["requestAccountantTier"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/tier/downgrade": {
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
         * @description Passed on to identity-service `POST /v1/users/me/tier/downgrade`. 409 `already_personal`,
         *     `downgrade_blocked_active_grants` (clients' grants still run: end them first) or
         *     `downgrade_blocked_firm_partner` (an active partner of a firm).
         */
        post: operations["downgradeToPersonal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/email": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The e-mail address of my account
         * @description Read from identity-service `GET /v1/users/me`; only the address is passed on. The online withdrawal statement
         *     shows it, so the person confirms where the receipt goes (ЗЗП чл. 52а, ал. 3, т. 3). `no-store`, never logged.
         */
        get: operations["getAccountEmail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/consents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My consents (D15)
         * @description Passed on from identity-service `GET /v1/users/me/consents`: every purpose (terms, privacy notice) with the
         *     version in force, the newest decision and the history. `requiresAcceptance` true: the app asks for the new
         *     version before anything else (flag `account.consent_gate`), showing what changed (`changes`) and the link to
         *     each text (`document`, V07). `no-store`.
         */
        get: operations["listAccountConsents"];
        put?: never;
        /**
         * Give or withdraw one consent (D15)
         * @description Passed on to identity-service `POST /v1/users/me/consents` with the channel the BFF derives from
         *     `X-Client-Platform` (`ios`/`android`: `app`, otherwise `web`); the body cannot set it. Errors keep identity's
         *     code: 400 `unknown_purpose`, 409 `outdated_version` or `withdrawal_not_allowed`.
         */
        post: operations["decideAccountConsent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/sign-in-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The ways the account can sign in (password, Google)
         * @description Passed on from identity-service `GET /v1/users/me/sign-in-methods`. `googleAvailable` is false (or the
         *     answer 404) while Google sign-in is off; the app then hides the section.
         */
        get: operations["listAccountSignInMethods"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/sign-in-methods/google": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start linking Google
         * @description Passed on from identity-service `POST /v1/users/me/sign-in-methods/google`. The answer is a one-use ticket
         *     address on identity-service's own pages; the app navigates the browser window there (a full navigation, not a
         *     fetch). The BFF returns it only when it points at the configured identity issuer origin
         *     and the path `/login/google/link`; anything else is 502 `upstream_error`. Errors keep identity's code:
         *     403 `not_allowed_for_staff`, 403 `reauthentication_required` (no sign-in or `POST /api/v1/account/reauthentication`
         *     in the last 5 minutes, G17), 409 `already_linked`, 404 while Google sign-in is off.
         *     Identity sends the browser back to `/account/security?google=linked` or `?google=<reason>`. The phone app sends an
         *     `AppReturn` body (passed on unchanged), opens the address in the system browser and is sent back to
         *     `<returnTo>?google=<value>&state=<state>`; 400 `invalid_return_to` (identity) or `validation_failed` (shape).
         */
        post: operations["startAccountGoogleLink"];
        /**
         * Unlink Google
         * @description Passed on from identity-service `DELETE /v1/users/me/sign-in-methods/google`. 404 `not_linked`;
         *     409 `last_sign_in_method` while the account has no password (set one through the password reset first); 403
         *     `reauthentication_required` without a recent sign-in (G17).
         */
        delete: operations["unlinkAccountGoogle"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/deletion": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Delete the account and its data everywhere
         * @description Passed on to identity-service `DELETE /v1/users/me` (owner in person, current password typed again).
         *     An account without a password (made through Google) sends `{}` after confirming with Google
         *     (`POST /api/v1/account/deletion/reauthentication`); identity takes that proof once, from the same
         *     session, within 5 minutes.
         *     On 202 the BFF session is destroyed and the cookie cleared; the services erase their data on
         *     `user.deleted`. Errors keep identity's code: 403 `wrong_password`, 403 `reauthentication_required`,
         *     403 `owner_in_person_required`, 400 `validation_failed` (an account with a password left it out),
         *     429 `too_many_attempts`, 409 `already_deleted`. The password is never logged. It is a POST with a
         *     body, not a DELETE, because some proxies drop DELETE bodies.
         */
        post: operations["deleteAccount"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/deletion/reauthentication": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm with Google before deleting an account without a password
         * @description Passed on from identity-service `POST /v1/users/me/reauthentication`. The answer is a one-use ticket address on
         *     identity-service's own pages, bound to this session; the app navigates the browser window there. The BFF returns
         *     it only when it points at the configured identity issuer origin and the path `/login/google/confirm`; anything
         *     else is 502 `upstream_error`. Identity sends the browser back to `/account/security?deletion=reauthenticated` or
         *     `?deletion=<reason>` (`google_other_account`, `google_unverified`, `google_cancelled`, `google_unavailable`,
         *     `google_failed`); the app then offers the deletion without a password. Errors keep identity's code: 409
         *     `password_set`, `not_linked`, `session_required`, 403 `owner_in_person_required`, 404 while Google sign-in is off.
         *     The phone app sends an `AppReturn` body (passed on unchanged), opens the address in the system browser
         *     (expo-web-browser's auth session, never a web view) and is sent back to `<returnTo>?deletion=<value>&state=<state>`;
         *     it checks the state before it believes the value. 400 `invalid_return_to` (identity) or `validation_failed` (shape).
         */
        post: operations["startAccountReauthentication"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Download everything stored about the caller as one JSON file (GDPR art. 15 and 20)
         * @description The BFF asks identity, filing, document, submission, notification, admin (support) and billing services for their owner-only
         *     `GET /v1/users/me/export` with the caller's own token, all at once, and joins the answers (see
         *     `contracts/events/export.md`). **All or nothing**: when any part cannot answer, there is no file; the
         *     answer is 502 `export_incomplete` with `parts` naming the services that failed. A delegated token is
         *     refused (403 `owner_in_person_required`). Limited to 3 per user and hour (429 `export_rate_limited`
         *     with `Retry-After`). Audited by a log line with the user id; the file's content is never logged.
         *     Prepared returns carry `pdfLink` (the BFF PDF route) instead of the service's path; document links
         *     are pre-signed and expire in 15 minutes.
         */
        get: operations["exportMyData"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/account/data-access": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who saw or changed my data (PV09)
         * @description Passed on to audit-service `GET /v1/audit/me` with the caller's own token: the decision records on the
         *     caller's data made by someone else (an accountant under a grant, a staff member, a service), newest first,
         *     allows and refusals.
         *     The caller's own actions are not listed. The BFF passes on only the fields below; an item that does not fit
         *     is dropped. A delegated token is refused by audit-service (403). Paging: `limit` 1 to 100 (default 20) and
         *     the opaque `cursor` from `nextCursor`; anything else is 400 `validation_failed`. `Cache-Control: no-store`.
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
    "/api/v1/plans": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The paid plans on offer now (V31)
         * @description billing-service `GET /v1/plans` with the caller's own token, answered as it comes (`PlanOfferList`): each plan's
         *     `key` (the `planKey` to buy it with), its `price` (a decimal string with its currency, never computed here), the
         *     term the price covers (`termDays`) and the version of the plan's terms the checkout shows (`termsVersion`, sent
         *     back when buying). Empty while no plan is configured. What the checkout screen shows before
         *     `POST /api/v1/plan-purchases`. Same flag (`billing.withdrawal`, off: 404 `not_found`, billing not asked) and
         *     in-person rule (403 `owner_in_person_required` while acting for a client) as the purchases. `Cache-Control:
         *     no-store`.
         */
        get: operations["listPlans"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/plans/{key}/terms/{version}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The plan's own terms at the version sold (V42)
         * @description billing-service's terms of a plan on offer; another plan or version is 404. Same flag (`billing.withdrawal`, off: 404 `not_found`) and in-person rule as the list
         *     (403 `owner_in_person_required` while acting for a client). `Cache-Control: no-store`.
         */
        get: operations["getPlanTerms"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/plan-purchases/closing-check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What still runs or is owed before the account is deleted (V42)
         * @description billing-service's closing check; deleting is never held back by it. Same flag (`billing.withdrawal`, off: 404 `not_found`) and in-person rule as the list
         *     (403 `owner_in_person_required` while acting for a client). `Cache-Control: no-store`.
         */
        get: operations["checkPlansBeforeClosing"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/plan-purchases/{id}/confirmation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The stored confirmation of the contract (V42)
         * @description billing-service's confirmation as stored when the contract was made; another account's is 404. Same flag (`billing.withdrawal`, off: 404 `not_found`) and in-person rule as the list
         *     (403 `owner_in_person_required` while acting for a client). `Cache-Control: no-store`.
         */
        get: operations["getPlanConfirmation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/plan-purchases/{id}/termination": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * End the contract of a paid plan (V42)
         * @description billing-service ends the contract and computes the refund; no body. Ending again answers the first ending; 409 `plan_withdrawn` when withdrawn from before. Same flag (`billing.withdrawal`, off: 404 `not_found`) and in-person rule as the list
         *     (403 `owner_in_person_required` while acting for a client). `Cache-Control: no-store`.
         */
        post: operations["endPlanContract"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/plan-purchases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My paid plan purchases and their right of withdrawal (V14)
         * @description billing-service `GET /v1/plan-purchases` with the caller's own token, answered as it comes (`PlanPurchaseList`,
         *     newest first). `canWithdraw` is true while the purchase is `active`, the withdrawal period has not ended and full
         *     performance after an early start has not ended the right (`performedAt`, V31): the app then shows "Withdraw from
         *     the contract here". Behind the flag `billing.withdrawal`: off is 404 `not_found`
         *     and billing is not asked. In person only: a request made while an accountant acts for a client is 403
         *     `owner_in_person_required` (billing refuses a delegated token the same way). `Cache-Control: no-store`.
         */
        get: operations["listPlanPurchases"];
        put?: never;
        /**
         * Buy a paid plan, with or without an early start (V14)
         * @description billing-service `POST /v1/plan-purchases`. `expressRequest` and `withdrawalAcknowledgement` are both given (the
         *     person ticked both texts, each with its version) or neither; billing records each with the time it received it.
         *     The `Idempotency-Key` is passed on, so a repeat answers the first purchase. The body is checked here first
         *     (unknown fields, a missing half: 400 `validation_failed`, nothing is sent). `termsVersion` (V31, optional) is the
         *     `termsVersion` of the plan from `GET /api/v1/plans` that the person was shown; billing records it with the
         *     purchase. Billing's refusals keep their status and code: 400 `unknown_plan` (not on offer now), 400
         *     `unknown_version` (a consent text version it does not know), 400 `required` (one consent without the other), 409
         *     `plan_terms_changed` (the plan's terms changed since they were shown: show the new ones and ask again). The price
         *     is the catalogue's, never the caller's. Same flag and in-person rule as the list.
         */
        post: operations["purchasePlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/plan-purchases/{id}/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start paying for a paid plan on the payment provider's page (V31)
         * @description billing-service `POST /v1/plan-purchases/{id}/checkout` with the caller's own token. While billing takes plan
         *     payments through a provider, a purchase is `payment.status` `due`; this answers the provider's hosted page for its
         *     price (`checkoutUrl`, `amount`) and the app sends the person there. Card data is typed only on the provider's page
         *     and never passes the BFF. The provider sends the person back to the account page (`?payment=paid` or
         *     `cancelled`); the purchase becomes `paid` through the provider's signed notice to billing, so the app reads
         *     `GET /api/v1/plan-purchases` again. Billing's refusals keep their status and code: 409 `payment_not_due` (paid
         *     already, withdrawn, or no payment taken for it), 404 `not_found` (no provider configured, another account's
         *     purchase), 503 `provider_unavailable`. A malformed `id` is 404. Same flag and in-person rule as the list.
         */
        post: operations["checkoutPlanPurchase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/plan-purchases/{id}/withdrawal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Withdraw from the contract, the online withdrawal statement (V14)
         * @description billing-service `POST /v1/plan-purchases/{id}/withdrawal` with the caller's own token. The body names the
         *     version of the withdrawal statement text the person confirmed (`statementVersion`; an unknown one is 400
         *     `unknown_version`, relayed) and the person's name in it (`consumerName`). Within the period the purchase is `withdrawn` and `withdrawal` holds the version, the
         *     time received and the `refund` (a decimal string, never computed here). After the period: 409
         *     `withdrawal_period_over`; after an early start, once the service was performed in full: 409
         *     `withdrawal_right_ended` (V31); another account's purchase: 404 `not_found`; sending it again answers the first
         *     withdrawal. `withdrawal.refundStatus` (V31) says where paying the refund back stands (`owed`, `paid` with
         *     `refundPaidAt`, `failed`): a price paid through the payment provider is paid back through it at once; a purchase
         *     withdrawn while its payment is still `due` refunds nothing. A malformed `id` is 404. Same flag and in-person rule as the list.
         */
        post: operations["withdrawFromPlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My notification settings (event x channel, quiet hours), O06
         * @description notification-service `GET /v1/notifications/preferences` with the caller's own token. Every catalogue key is listed with its
         *     `audience`: `account` (a person's own account), `member` (a firm) or `contact` (a client portal); the app shows the
         *     audiences the person has. Open to a person with no firm, whatever the flag `firm.notifications` says.
         */
        get: operations["getAccountNotificationPreferences"];
        /**
         * Change language, quiet hours or channel switches
         * @description What is left out stays as it is. A locked key, a channel the key does not allow or an unknown key is 400 from notification-service, relayed unchanged.
         */
        put: operations["updateAccountNotificationPreferences"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/email-preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My e-mail per category (U11)
         * @description notification-service `GET /v1/email-preferences` with the caller's own token. `security` and `transactional` are
         *     never optional (always on); `reminders` and `digest` can be switched off. 404 `not_found` while the flag
         *     `notifications.email_unsubscribe` is off (the app then shows no e-mail section).
         */
        get: operations["getAccountEmailPreferences"];
        /**
         * Switch optional e-mail categories on or off (U11)
         * @description Categories left out stay as they are. An unknown category or one that is not optional is 400 `validation_failed` from notification-service, relayed unchanged.
         */
        put: operations["updateAccountEmailPreferences"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/preferences/texts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My text settings (Viber opt-in and stop), AF21
         * @description notification-service `GET /v1/notifications/preferences/texts` with the caller's own token. `hasPhone` is true
         *     when the account has a verified number (the number itself is never returned). 404 while the notification flags are
         *     off, 503 `address_unavailable` when identity-service cannot be asked.
         */
        get: operations["getAccountTextSettings"];
        /**
         * Switch Viber on or off, stop or allow texts (AF21)
         * @description One or both fields, at least one. `stopped: false` is the only way to take texts up again after a STOP. 409 `no_phone` to change `stopped` without a verified number, relayed unchanged; 503 `address_unavailable` and `text_settings_unavailable` are relayed.
         */
        put: operations["updateAccountTextSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/controls": {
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
        get: operations["getAccountNotificationControls"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/controls/urgent-only": {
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
        put: operations["setAccountNotificationUrgentOnly"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/controls/mutes": {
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
        put: operations["muteAccountNotificationSource"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/controls/mutes/{kind}/{sourceId}": {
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
        delete: operations["unmuteAccountNotificationSource"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/devices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My push devices
         * @description notification-service answers for the caller only; the push token is never returned.
         */
        get: operations["listAccountNotificationDevices"];
        put?: never;
        /**
         * Register this install for push (O06)
         * @description `token` is the Expo push token `ExponentPushToken[...]` of the phone app; another shape is 400 `invalid_device_token`.
         *     Stored sealed, never returned. The same token again refreshes the device (200) and moves it to the caller. Push is sent
         *     only while the flag `notifications.push` is on.
         */
        post: operations["registerAccountNotificationDevice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/devices/{id}": {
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
         * Remove a push device (sign-out, or turning push off)
         * @description 404 when the id is not one of the caller's devices.
         */
        delete: operations["removeAccountNotificationDevice"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/inbox": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My in-app notices, newest first
         * @description The catalogue text in the caller's language; a fixed text with an app path, never a name or an amount.
         */
        get: operations["listAccountNotificationInbox"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/inbox/{id}/read": {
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
         * @description Idempotent; 404 when the id is not the caller's.
         */
        post: operations["markAccountNotificationRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/delegations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My grants as a client and as an accountant, and my open invitations (PV10)
         * @description identity-service `GET /v1/delegations` with the caller's own token, passed on unchanged. Ids only.
         */
        get: operations["listDelegations"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/delegations/invitations": {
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
         * @description identity-service `POST /v1/delegations/invitations`; identity sends the mail with the single-use code (7 days).
         *     The BFF checks the shape (delegable scopes, 1 to 10 years, `lastDay` as a date); identity checks the rest
         *     (end at most 15 months ahead, not oneself, each of `countries` served there) and answers its own codes
         *     (`scope_not_delegable`, `grant_end_out_of_range`, `cannot_invite_self`, `countries_invalid`, ...). `countries`
         *     absent is `["BG"]`; the app offers a choice only while more than one country is open (`GET /api/v1/jurisdictions`,
         *     AC05).
         */
        post: operations["createDelegationInvitation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/delegations/invitations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Cancel an invitation I sent */
        delete: operations["cancelDelegationInvitation"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/delegations/invitations/accept": {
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
         * @description identity-service `POST /v1/delegations/invitations/accept`. The code from the mail goes in the body, never in a
         *     URL. 403 `permission_missing` without the ACCOUNTANT role; 404 `invitation_not_found` for a code that does not
         *     work (unknown, used, cancelled, run out, or sent to another address); 409 `countries_invalid` for an invitation
         *     naming a country no longer served (AC05).
         */
        post: operations["acceptDelegationInvitation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/firm-invitations/accept": {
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
         * @description identity-service `POST /v1/invites/accept`. Under `/api/v1` and not `/api/firm`: the person is not a member
         *     yet, so the firm gate (token `ws`) would answer 404. The code goes in the body, never in a URL. 404
         *     `invitation_not_found` for a code that does not work (unknown, used, cancelled, run out, or sent to another
         *     address); 409 `already_member`. On success the session of a cookie caller is renewed at once
         *     (`tokenRefreshed: true`), so its token carries the firm (`ws`) and `/api/firm/v1/me` answers; a bearer caller
         *     gets `tokenRefreshed: false` and renews its own token. When the renewal fails the person has still joined
         *     (`tokenRefreshed: false`); the next sign-in brings the firm.
         */
        post: operations["acceptFirmInvitation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/portal-invitations/accept": {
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
         * @description identity-service `POST /v1/contact-invites/accept`. Under `/api/v1` and not `/api/portal`: the person is no contact
         *     yet, so the portal gate would answer 404. The code goes in the body, never in a URL. 404 `invitation_not_found` for
         *     a code that does not work (unknown, used, replaced, run out, or sent to another address); 409 `already_member` for
         *     someone who is or was a member of that firm. The portal opens once the firm's records have taken the acceptance
         *     over; the route waits up to 8 seconds for it. `ready: true`: the person is a contact of the firm now. `active`: the
         *     firm is also their active one, so the renewed session of a cookie caller (`tokenRefreshed: true`) opens
         *     `/api/portal`; a bearer caller renews its own token. `ready: false`: accepted, but the portal opens a little later;
         *     renew the session then.
         */
        post: operations["acceptPortalInvitation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/portal-branding/{firmId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A firm's portal branding for the invitation landing, without a session (AF27)
         * @description practice-service's tokenless `GET /v1/public/branding/{firmId}`, for the portal invitation landing before the
         *     person signs in (the firm id comes with the invitation link as `firm`). The firm's public face only: display
         *     name, accent colour with its AA text colour, logo as a `data:` address. 404 alike for an unknown firm, one that set
         *     nothing and one with `firm.portal_branding` off. `Cache-Control: public, max-age=300`.
         */
        get: operations["publicPortalBranding"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/firms/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A firm's public page, without a session (AF56)
         * @description practice-service's tokenless `GET /v1/public/firms/{slug}`, field by field: the firm's texts, its live services
         *     with the catalogue default fee (a decimal string and its currency), its name, accent and logo when it has portal
         *     branding, whether sign-up is open and the page version to send back. No client data. 404 alike for an unknown
         *     address, a closed page and a firm with `portal.public_page` off (practice-service decides it for the firm).
         *     60 reads a minute per browser address (429 `rate_limited` with `Retry-After`). `Cache-Control: public, max-age=60`.
         */
        get: operations["publicFirmPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/firms/by-id/{firmId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The address of a firm's open public page, by the firm's id, without a session (AF56)
         * @description For identity's "sign in and join" mail, which links to `<web app>/firms/by-id/{firmId}/join`: the client turns the
         *     id into the page's address. practice-service's tokenless `GET /v1/public/firms/by-id/{firmId}`; only the `slug`.
         *     404 alike for an unknown firm, a closed page and a firm with `portal.public_page` off. Counted with the page reads
         *     (60 a minute per browser address, 429 `rate_limited` with `Retry-After`). `Cache-Control: public, max-age=60`.
         */
        get: operations["publicFirmSlug"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/firms/{slug}/sign-up": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Create an account from a firm's public page (AF56)
         * @description Public: no session, no CSRF token. Reads the page first (404 when it is not open or its sign-up is closed:
         *     `signUpOpen`, practice-service's `portal.self_signup` for the firm), then identity-service `POST /v1/users` with
         *     the page as `origin` (`firmId`, `pageVersion`, `slug`), the typed name, the optional news tick, `acceptTerms` with
         *     the channel from `X-Client-Platform` (identity records the terms and privacy versions in force) and the browser's
         *     address in `X-Client-Ip`. The answer is the same 202 whether or not the address is known; 5 sign-ups in 10 minutes
         *     per browser address (429 `rate_limited`), 3 a day per typed address (over it: the same 202, nothing sent). No
         *     address, name or password is logged.
         */
        post: operations["firmPageSignUp"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/firms/{slug}/join": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Join a firm from its public page, signed in (AF56)
         * @description For a person who already has an account (the `firm_join_existing` mail links to the page's join screen). Reads the
         *     page (404 when it is not open or its sign-up is closed), then identity-service `POST /v1/firm-self-joins` with her
         *     own token (`firmId`, `pageVersion`, `slug`, the optional news tick): 202 `pending`; the portal access follows
         *     within seconds and her next token carries the firm. 403 `email_not_verified`, 409 `already_member` for a member
         *     of the firm.
         */
        post: operations["firmPageJoin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/firms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firms and client portals the person can open (the workspace switcher)
         * @description identity-service `GET /v1/users/me/firms`, reduced to what a switcher shows: the firms the person is an active
         *     member of (`kind: firm`) and the firms whose client portal they use (`kind: portal`); deactivated memberships are left
         *     out. `active` marks the firm of the person's next token. Under `/api/v1`: it works with whatever token is held now.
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
    "/api/v1/me/active-firm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Choose the active firm or client portal
         * @description identity-service `POST /v1/users/me/active-firm`; 404 `firm_not_found` for a firm the person is no active member or
         *     portal contact of. The token carries the new firm only after a refresh, so a cookie session is renewed here
         *     (`tokenRefreshed: true`); a bearer caller renews its own token. Firm roles and the `contact` role never come together.
         */
        post: operations["switchWorkspace"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My accountant workspaces (AC10)
         * @description identity-service `GET /v1/workspaces` with the caller's own token, narrowed: the own workspace (`kind: solo`, roles
         *     `owner`) first, then the firms with an active membership (`kind: firm`, firm role keys). A personal account gets an
         *     empty list. `active` marks the workspace the next token names (`ws`). Which firm that is stays the firm switcher's
         *     choice (`POST /api/v1/me/active-firm`); these routes read workspaces and work in one, they do not switch the token.
         */
        get: operations["listAccountantWorkspaces"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/switch-back": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Back to my own account (ends acting for a managed client or under a grant)
         * @description Drops the session's acting context, whatever it acts under (a custodian switch or a PV10 grant); the case routes
         *     use the accountant's own token again. 204 also when not acting. Body: none or `{}`.
         */
        post: operations["switchBackFromClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One of my workspaces (AC10)
         * @description identity-service `GET /v1/workspaces/{id}`; 404 `workspace_not_found` for anyone but a member (and a malformed id).
         */
        get: operations["getAccountantWorkspace"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/{id}/slots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The workspace's client slots for a season (AC08)
         * @description billing-service `GET /v1/workspaces/{id}/slots` with the caller's own token (the person in person in their own
         *     workspace, or staff). Its 404 while flag `accountant.slots` is off passes through, as do `workspace_not_found`
         *     and 403 `tier_required`. `held` only with `taxpayerId`.
         */
        get: operations["getAccountantWorkspaceSlots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/{id}/clients": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The managed clients of a workspace (AC06)
         * @description Flag `accountant.workspace_clients` off: 404 `not_found`. On: identity-service `GET /v1/workspaces/{id}/clients`
         *     with the caller's own token, narrowed to the fields below (active, archived and claimed clients; never an
         *     address). identity decides: a member of the solo workspace (`viewer` reads), the accountant tier (403
         *     `tier_required`); anyone else 404 `workspace_not_found`.
         */
        get: operations["listManagedClients"];
        put?: never;
        /**
         * Create a managed client in the workspace (AC06)
         * @description Flag off: 404 `not_found`. On: the body is checked (400 `validation_failed`), then identity-service
         *     `POST /v1/workspaces/{id}/clients` (a `managed` taxpayer in the workspace's custody; label and optional contact
         *     address stored encrypted there). Takes no client slot (slots are counted per case). `owner` and `preparer` only
         *     (`viewer`: 403 `permission_missing`). The name and address are never logged.
         */
        post: operations["createManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/{id}/clients/{taxpayerId}/invite": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a managed client the link to claim their data (AC06)
         * @description Flag off: 404 `not_found`. On: the body is checked, then identity-service
         *     `POST /v1/workspaces/{id}/clients/{taxpayerId}/invite`: a single-use link (7 days) to `/claim?code=...` is mailed
         *     to the address; a new invite replaces the open one. 409 `client_claimed` once the client has an account. The
         *     address is never logged.
         */
        post: operations["inviteManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/{id}/clients/{taxpayerId}/archive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Archive a managed client (AC06)
         * @description Flag off: 404 `not_found`. On: identity-service `POST /v1/workspaces/{id}/clients/{taxpayerId}/archive`. The data
         *     is kept; no custodian token is issued for an archived client. 409 `client_claimed`. Body: none or `{}`.
         */
        post: operations["archiveManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/{id}/clients/{taxpayerId}/unarchive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Bring an archived managed client back (AC06)
         * @description Flag off: 404 `not_found`. On: identity-service `POST /v1/workspaces/{id}/clients/{taxpayerId}/unarchive`. 409 `client_claimed`. Body: none or `{}`.
         */
        post: operations["unarchiveManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/{id}/clients/{taxpayerId}/switch": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Act for a managed client (custodian token exchange, AC05)
         * @description Flag `accountant.workspace_clients` off: 404 `not_found`. On: exchanges the accountant's own token at
         *     identity-service (RFC 8693, `taxpayer_id` + `workspace_id`, no grant) for a 5-minute token with `sub` = the
         *     taxpayer, `act.sub` = the accountant and `ws` = the workspace, and keeps it next to the browser session exactly
         *     like a grant's acting token (`POST /api/v1/clients/{grantId}/session`): the case routes use it, it is exchanged
         *     again near its end, and a refused renewal ends acting. `GET /api/v1/me` then shows `acting` with `kind: custody`.
         *     Cookie sessions only (bearer: 409 `session_required`). Refusals: 404 `client_not_found` (no custody, a workspace
         *     the caller does not own, the caller as their own taxpayer), 403 `workspace_mismatch`, `tier_required`,
         *     `permission_missing`; 501 `not_implemented` while identity's `identity.custodian_exchange` is off; 503
         *     `audit_unavailable`.
         */
        post: operations["switchToManagedClient"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/{id}/clients/{taxpayerId}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Download one managed client's data (AC06 seam)
         * @description Flag off: 404 `not_found`. On: 501 `not_implemented`. The account export (`GET /api/v1/account/export`) cannot be
         *     reused with the custodian token: its parts are owner-only (`account.export` is not in the custodian bundle, so the
         *     services answer 403 `owner_in_person_required`). Still 501 after AC06: the permission and the parts of a managed
         *     client's export are an open decision (a claimed client exports their own account); the 200 shape is then the
         *     account export file.
         */
        get: operations["exportManagedClient"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/handoff": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A code to continue this case's document upload on the phone (flag documents.qr_handoff)
         * @description Creates a code for one case of the caller (the case is read from filing-service with the caller's token; not
         *     theirs is 404). The code is random (256 bits), works once and for `HANDOFF_TTL_SECONDS` (default 300), is stored
         *     only as a hash and carries no personal data. `link` is `<web app>/documents/handoff?code=...`, what the QR code
         *     shows. With the flag off the route answers 404 `not_found`. 429 `rate_limited`.
         */
        post: operations["createDocumentHandoff"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/approval-link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mail the managed client a one-time link to approve this return (AC07, flag accountant.client_approval_link)
         * @description While acting as custodian of a managed client (AC10): the case is read with the custodian token and must be
         *     `awaiting_client_approval` (else 409 `case_not_awaiting_approval`); the preparation of that version comes from
         *     submission-service when there is one. identity-service, called with the person's own token, mails the link
         *     (`<web app>/approve/<token>`, 7 days, single use) to the client's contact address and revokes an open link of the
         *     case. The token never comes back here. Not in custody: 409 `custody_required`; flag off: 404 `not_found`;
         *     identity's refusals pass through (`client_contact_missing`, `client_claimed`, `client_archived`).
         */
        post: operations["sendClientApprovalLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/cases/{id}/approval-links": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The approval links of this case, newest first (AC07)
         * @description The state the accountant sees: `open`, `used`, `revoked` or `locked`, `expired`, when it was used. Same rules as
         *     sending (custody, flag); identity decides `workspace.read`.
         */
        get: operations["listClientApprovalLinks"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/calendar/rsvp": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record the answer of a meeting invitation's one-click link (AF16, public)
         * @description The web page `/calendar/respond?token=...` sends the signed token from the mailed link in this body. No session, no
         *     CSRF token, rate limited per address (30 per 5 minutes, 429 `rate_limited` with `Retry-After`). Relayed to work-service
         *     `POST /v1/calendar/rsvp`: 400 `link_invalid`, 404 (flag `firm.calendar` off for the token's firm), 409 `link_used` or
         *     `meeting_cancelled`, 410 `link_expired` or `link_superseded`.
         */
        post: operations["answerMeetingLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/email/unsubscribe/view": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * What an e-mail unsubscribe link is for, changes nothing (U11, public)
         * @description The web page `/email/unsubscribe?token=...` sends the signed token from the mailed link in this body (not in an
         *     address, so it stays out of logs). No session, no CSRF token, rate limited per address (30 per 5 minutes, 429
         *     `rate_limited` with `Retry-After`). Relayed to notification-service `GET /v1/email/unsubscribe/{token}`: 400
         *     `invalid_token` (damaged, forged, expired, or a category that cannot be unsubscribed from), 404 while the flag
         *     `notifications.email_unsubscribe` is off; no answer is 502.
         */
        post: operations["viewEmailUnsubscribeLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/email/unsubscribe": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Stop the e-mails of an unsubscribe link's category (U11, public)
         * @description Sent when the person presses the button on `/email/unsubscribe?token=...`; relayed to notification-service
         *     `POST /v1/email/unsubscribe/{token}` (idempotent: a repeat answers the same). Security and service mail is never
         *     affected. No session, no CSRF token, same limit and errors as the view.
         */
        post: operations["confirmEmailUnsubscribeLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/approval-links/open": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The approval page's first call (AC07, public)
         * @description The web page `/approve/<token>` sends the token from its path in this body (the page sets `Referrer-Policy:
         *     no-referrer`; the BFF never logs it). Changes nothing. 404 `approval_link_not_found`, 410 `approval_link_gone`.
         *     All page routes: no session, no CSRF token, rate limited per address (`APPROVAL_LINK_RATE_LIMIT` per
         *     `APPROVAL_LINK_RATE_WINDOW_SECONDS`, 429 `rate_limited` with `Retry-After`), `Cache-Control: no-store`.
         */
        post: operations["openApprovalLinkPage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/approval-links/code": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mail the 6-digit code to the client's address (AC07, public)
         * @description One a minute (429 `code_rate_limited` with `retryAfterSeconds` and `Retry-After`), five per link (429
         *     `code_limit_reached`); 404 and 410 as `open`.
         */
        post: operations["sendApprovalLinkCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/approval-links/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check the code; the right one uses the link and sets the approval cookie (AC07, public)
         * @description A wrong code 400 `code_invalid` with `attemptsLeft`; the fifth locks the link (410). The right one uses the link
         *     (a second tab or a replay: 410) and sets the approval token (15 minutes) in cookie `tf_apl`: HttpOnly, Secure,
         *     `SameSite=Strict`, path `/api/v1/approval-links`. The token itself is never in a body the page can read.
         */
        post: operations["verifyApprovalLinkCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/approval-links/case": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The return the link is bound to (AC07, approval cookie)
         * @description filing-service's `GET /v1/approval-link/case` with the approval token from the cookie (no cookie: 401
         *     `approval_code_required`): year, currency, the headline result and the main form's rows. 410
         *     `approval_link_revoked` once the return changed, `approval_link_used` after the decision.
         */
        get: operations["getApprovalLinkCase"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/approval-links/decision": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve, or decline with a reason (AC07, approval cookie)
         * @description filing-service's `POST /v1/approval-link/decision`. `decline` needs `reason` (1 to 500 characters, never logged).
         *     Once: a replay is 410 `approval_link_used`. After a decision, or a 410, the cookie is cleared.
         */
        post: operations["decideApprovalLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/handoff/redeem": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Trade a hand-off code for the case it opens (phone, signed in as the same person)
         * @description The code goes in the body, never in a URL sent to the server. The first call takes it: a second call, an
         *     unknown or run-out code, and a code made by another person are all 404 `handoff_not_found`. The answer is the
         *     case id only. With the flag `documents.qr_handoff` off the route answers 404 `not_found`. 429 `rate_limited`.
         */
        post: operations["redeemDocumentHandoff"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/delegations/{id}": {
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
         * End a grant (the client, or the accountant who holds it)
         * @description identity-service `DELETE /v1/delegations/{id}`; 404 `grant_not_found` for anyone else. 204 also when it had already ended.
         */
        delete: operations["revokeDelegation"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/clients": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The clients an accountant may open (active grants they hold)
         * @description From identity-service `GET /v1/delegations` (`held`, status `active` only). Account ids, no names.
         */
        get: operations["listMyClients"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/clients/{grantId}/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Act for a client ("acting as")
         * @description Exchanges the accountant's token at identity-service (RFC 8693 token exchange, `grant.use`) for a 5-minute token
         *     with `sub` = client and `act.sub` = accountant, and keeps it in Redis next to the browser session (key
         *     `bff:acting:<session id>`, never sent to the browser). From then on the case routes (`/api/v1/cases...`, the
         *     finish and prepare routes included) call the services with that token, which authorize on the client and
         *     audit on the accountant; every other route keeps the accountant's own token. The BFF exchanges again shortly
         *     before the token ends; identity refuses as soon as the grant is revoked or past its end, and the case route
         *     then answers 403 `grant_expired` (or 404 `grant_not_found`) and acting ends. Cookie sessions only: a bearer
         *     caller gets 409 `session_required`. Refusals: 404 `grant_not_found` (not the caller's grant), 403
         *     `grant_expired`, `permission_missing`; 503 `audit_unavailable` (the decision record could not be written).
         */
        post: operations["openClientSession"];
        /**
         * Switch back to my own account
         * @description Ends acting under this grant; case routes use the accountant's own token again. 204 also when not acting under it.
         */
        delete: operations["closeClientSession"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/packs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The pack registry (CY07)
         * @description tax-engine `GET /v1/admin/packs` with the admin's own token: registered pack versions with their status, pending and recent changes, and released snapshots that can still be published. ADMIN only (checked here and again in tax-engine).
         */
        get: operations["adminPackRegistry"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/packs/releases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Publish a released snapshot of a pack; a second admin approves it
         * @description tax-engine `POST /v1/admin/packs/releases`. Registers the snapshot as a draft and asks for it to open; 404 `pack_version_not_released`, 409 `pack_version_exists` or `pack_checksum_mismatch`, 422 `pack_bundle_invalid`.
         */
        post: operations["adminPublishReleasedPack"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/packs/uploads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Publish an uploaded pack bundle; a second admin approves it
         * @description tax-engine `POST /v1/admin/packs/uploads`. `bundle` is a zip of the pack files, base64 (at most 768 KiB before encoding; this route accepts a body up to 1.1 MB). 409 `pack_version_exists`, 422 `pack_bundle_invalid` or `jurisdiction_not_supported`.
         */
        post: operations["adminPublishUploadedPack"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/packs/{packId}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask for a status change of a registered pack; a second admin approves it
         * @description tax-engine `POST /v1/admin/packs/{packId}/status`. Draft to open or retired, open to closed or retired, closed to open or retired (409 `pack_status_transition_invalid`); one pending change per pack (409 `pack_change_pending`).
         */
        post: operations["adminRequestPackStatus"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/packs/changes/{changeId}/{decision}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve or reject a pending pack change
         * @description tax-engine `POST /v1/admin/packs/changes/{changeId}/approve|reject`. Never approve one's own request (403 `second_admin_required`); rejecting one's own withdraws it. 409 `pack_change_not_pending`.
         */
        post: operations["adminDecidePackChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The e-mail templates with languages, category and sample values (X18)
         * @description notification-service `GET /v1/admin/templates`, ADMIN only (checked here and again upstream). `sample` values are
         *     synthetic. 404 `not_found` while the flag `admin.email_templates` is off.
         */
        get: operations["adminListEmailTemplates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/templates/{name}/{locale}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One template rendered with its sample values (X18)
         * @description notification-service `GET /v1/admin/templates/{name}/{locale}`. 404 `template_not_found`, `locale_not_found`.
         */
        get: operations["adminPreviewEmailTemplate"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/templates/{name}/{locale}/test-send": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the sample mail to the signed-in admin's own verified address (X18)
         * @description notification-service `POST /v1/admin/templates/{name}/{locale}/test-send` with the admin's own token; the address is
         *     the admin's own, never a request field, and is not returned. 409 `no_verified_address`, 429 `rate_limited` (5 an
         *     hour), 503 `address_unavailable`, 502 `send_failed`.
         */
        post: operations["adminTestSendEmailTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/help/articles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Published help articles in one language, optionally filtered by title (OP08)
         * @description admin-service `GET /v1/help/articles` with the caller's token. Without `lang` the BFF sends the caller's language
         *     (`Accept-Language`, `bg` unless English). 404 `not_found` while the flag `support.help_center` is off.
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
    "/api/v1/help/articles/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One published help article (OP08)
         * @description 404 `article_not_found` when there is no published article with this slug in the language. 404 `not_found` while the flag `support.help_center` is off.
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
    "/api/v1/support/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * My support requests, newest first, with the answers (OP08)
         * @description admin-service `GET /v1/support/requests`: only the caller's own requests. 404 `not_found` while the flag `support.help_center` is off.
         */
        get: operations["listOwnSupportRequests"];
        put?: never;
        /**
         * Send a support request (category and message, no attachments)
         * @description 400 `invalid_category`, `invalid_message` (1 to 4000 characters); 409 `too_many_open_requests` (5 not closed).
         *     The message is personal data: never logged. 404 `not_found` while the flag `support.help_center` is off.
         */
        post: operations["createSupportRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/support/requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One of my support requests with the answers (OP08)
         * @description Another person's request is 404 `request_not_found`, like one that does not exist.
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
    "/api/admin/help/articles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every help article, drafts included (OP08, ADMIN)
         * @description admin-service `GET /v1/admin/help/articles`, ADMIN only (checked here and again upstream). 404 `not_found` while the flag `support.help_center` is off.
         */
        get: operations["adminListHelpArticles"];
        put?: never;
        /**
         * Create a help article as a draft (OP08, ADMIN)
         * @description 400 `invalid_slug`, `invalid_language`, `invalid_category`, `invalid_title`, `invalid_body`; 409 `article_exists`.
         */
        post: operations["adminCreateHelpArticle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/help/articles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One help article, draft or published (OP08, ADMIN) */
        get: operations["adminGetHelpArticle"];
        /**
         * Change the category, title and body of an article (OP08, ADMIN)
         * @description Slug, language and status stay. Same 400 codes as create.
         */
        put: operations["adminUpdateHelpArticle"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/help/articles/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Show the article in the app (OP08, ADMIN) */
        post: operations["adminPublishHelpArticle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/help/articles/{id}/unpublish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Take the article back to draft (OP08, ADMIN) */
        post: operations["adminUnpublishHelpArticle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/support/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The support inbox, oldest first, without message text (OP08, SUPPORT and ADMIN)
         * @description admin-service `GET /v1/admin/support/requests`; `status` filters (default `open`), 400 `invalid_status`. 404 `not_found` while the flag `support.help_center` is off.
         */
        get: operations["adminListSupportRequests"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/support/requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One support request with the message and the answers (OP08) */
        get: operations["adminGetSupportRequest"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/support/requests/{id}/replies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Answer a request; it becomes answered (OP08)
         * @description 400 `invalid_message`; 409 `request_closed`. The answer is personal data, never logged.
         */
        post: operations["adminReplyToSupportRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/support/requests/{id}/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Close a request (OP08) */
        post: operations["adminCloseSupportRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/audit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What staff did, newest first (X18)
         * @description audit-service `GET /v1/audit/admin` (`audit.read.all`, ADMIN only). Records allowed to a staff bundle: who
         *     (opaque id and role), which permission, which kind of resource, when. Codes and ids only, no names. Paged with
         *     `cursor` and `limit`. `staffId` and `permission` filter.
         */
        get: operations["adminListStaffActions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/firm-erasures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Deletions of firms and client groups, by status (V48, read only)
         * @description identity `GET /v1/admin/firm-erasures?status=` (SUPPORT and ADMIN; checked here and again upstream). Oldest
         *     first, at most 200; ids, codes, counts and times only. Without `status`: the ones under way. Staff start and
         *     cancel nothing.
         */
        get: operations["adminListFirmErasures"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/firm-erasures/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One deletion with where every service stands, also after the firm is gone (V48)
         * @description identity `GET /v1/admin/firm-erasures/{id}`; 404 `erasure_not_found`.
         */
        get: operations["adminGetFirmErasure"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/plan-refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every account's paid-plan refunds still waiting to be paid back by hand (V40)
         * @description billing-service `GET /v1/admin/plan-refunds` (`plans.refunds`, ADMIN only; checked here and again upstream):
         *     withdrawn purchases whose refund is owed or failed, the oldest withdrawal first. Ids, amounts, currency, dates
         *     and statuses only. Paged with `cursor` and `limit` (at most 100). 404 `not_found` while the flag
         *     `billing.withdrawal` is off.
         */
        get: operations["adminListPlanRefundsWaiting"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/accounts/{accountId}/plan-purchases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One account's paid plans with their refund (V40)
         * @description billing-service `GET /v1/admin/accounts/{accountId}/plan-purchases` (`plans.refunds`, ADMIN only). The admin app
         *     finds the account id by exact e-mail through `GET /api/admin/users` and keeps the address out of its own URL.
         *     Newest first; an account with no purchase is an empty page. 404 `not_found` while `billing.withdrawal` is off.
         */
        get: operations["adminListAccountPlanPurchases"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record that a withdrawal's refund was paid back by hand (V40)
         * @description billing-service `POST /v1/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment` with the admin's own
         *     token (`plans.refunds`, ADMIN only); billing keeps who recorded it (`act.sub`, else `sub`) and leaves an
         *     `audit.decision.v1` record. `reference` is the payment's reference as billing takes it (letters, digits and
         *     `.-_`, at most 64; else 400 `validation_failed` here). Recording it again answers as the first time. 409
         *     `no_refund_owed` (nothing waits to be paid back), 404 `not_found` (unknown purchase, another account's, or
         *     `billing.withdrawal` off); billing's 503 `audit_unavailable` (nothing recorded) is 502 here, as on the other
         *     admin routes.
         */
        post: operations["adminRecordPlanRefundPaid"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/system/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Version of every service in this environment, with drift
         * @description The BFF asks each service's public `GET /version` (4 s timeout, in parallel) and lists the answers.
         *     `drift` is true when the reachable services do not all run the same `version` and `commit`; a service
         *     that differs from the most common build has `drift: true` itself. A service that did not answer has
         *     `status: unreachable` and empty build fields; it never makes the call fail.
         */
        get: operations["adminSystemVersions"];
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
        /** @description V47: who the firm is in law */
        FirmTrader: {
            name: string;
            seat: string;
            address: string;
            phone: string;
            email: string;
            registerEntry: string;
            vatRegistered: boolean;
            vatNumber: string | null;
        };
        /** @description AF56: a firm text per language (`bg`, `en`), at most 2000 characters each */
        FirmPageTexts: {
            [key: string]: string;
        };
        PublicFirmService: {
            key: string;
            name: string;
            description: string | null;
            /** @enum {string|null} */
            recurrence: "none" | "monthly" | "quarterly" | "yearly" | null;
            /** @description The catalogue default fee; null without one */
            feeFrom: {
                /** @description Decimal string */
                amount: string;
                currency: string;
            } | null;
            /** @description V47: the VAT in percent included in `feeFrom`; null: the firm is not VAT registered */
            vatRate: string | null;
        };
        /** @description AF56: a firm's open public page; no client data */
        PublicFirmPage: {
            /** Format: uuid */
            firmId: string;
            /** @description The firm's display name from its portal branding */
            name: string | null;
            /** @description The tokenless branding read that carries the logo */
            logoUrl: string | null;
            accent: string | null;
            intro: components["schemas"]["FirmPageTexts"];
            howItWorks: components["schemas"]["FirmPageTexts"];
            services: components["schemas"]["PublicFirmService"][];
            signUpOpen: boolean;
            pageVersion: number;
            trader: components["schemas"]["FirmTrader"];
            /** @description V47: the firm's privacy information */
            privacyUrl: string | null;
            privacyText: components["schemas"]["FirmPageTexts"];
        };
        FirmSignUpRequest: {
            /** Format: email */
            email: string;
            password: string;
            /** @description The name the firm will see */
            displayName: string;
            /**
             * @description The terms and the privacy notice were accepted
             * @constant
             */
            acceptTerms: true;
            /** @description The optional tick for the firm's news */
            newsConsent?: boolean;
        };
        /**
         * @description AF27 (the same shape as bff-firm.yaml `PortalBranding`): every field absent when the firm did not set it;
         *     `onAccentColour` reaches WCAG AA (4.5:1) on `accentColour` and the two come together; `logo` is a `data:` address
         *     of a PNG or JPEG, never SVG.
         */
        PortalBranding: {
            displayName?: string;
            accentColour?: string;
            /** @enum {string} */
            onAccentColour?: "#ffffff" | "#111111";
            logo?: string;
        };
        /** @description How many other devices were signed out by an account change (G17a). */
        EndedCount: {
            ended: number;
        };
        ApprovalLinkTokenBody: {
            /** @description The token from the page path */
            token: string;
        };
        ApprovalLinkRecord: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            taxpayerId?: string;
            /** Format: uuid */
            caseId: string;
            caseVersion: number;
            /** Format: uuid */
            preparationId?: string | null;
            /** @enum {string} */
            status: "open" | "used" | "revoked" | "locked";
            expired: boolean;
            /** Format: date-time */
            expiresAt: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            usedAt?: string | null;
        };
        LegalIndex: {
            defaultLanguage: string;
            documents: components["schemas"]["LegalDocumentInfo"][];
        };
        LegalDocumentInfo: {
            document: string;
            version: string;
            /** Format: date */
            effective?: string | null;
            languages: string[];
        };
        LegalDocument: {
            document: string;
            /** @enum {string} */
            language: "bg" | "en";
            /** @description The version a consent records */
            version: string;
            /**
             * Format: date
             * @description Date the version is in force from; null while a draft
             */
            effective: string | null;
            /** @description Markdown text only; never rendered as raw HTML */
            markdown: string;
        };
        AccountTier: {
            /** @enum {string} */
            tier: "personal" | "accountant";
            /** @description The upgrade request (the accountant profile); null before the first one */
            request: components["schemas"]["AccountantProfile"] | null;
            canDowngrade: boolean;
            /** @enum {string|null} */
            downgradeBlockedBy: "downgrade_blocked_active_grants" | "downgrade_blocked_firm_partner" | null;
        };
        AcceptedDocument: {
            /** @description `accountant-terms` or `data-processing-addendum` */
            document: string;
            /** @description The version the person was shown */
            version: string;
        };
        LegalAcceptanceRequest: {
            acceptances: components["schemas"]["AcceptedDocument"][];
        };
        /** @description identity `LegalAcceptance` (V46) */
        LegalAcceptance: {
            document: string;
            currentVersion: string;
            /** Format: date */
            effectiveDate: string | null;
            /** Format: date */
            appliesOn: string | null;
            material: boolean;
            /** @description What changed, per language */
            changes: {
                [key: string]: string;
            };
            acceptedVersion: string | null;
            /** Format: date-time */
            acceptedAt: string | null;
            /** @description Account id of the person who accepted */
            acceptedBy: string | null;
            requiresAcceptance: boolean;
        };
        LegalAcceptances: {
            requiresAcceptance: boolean;
            documents: components["schemas"]["LegalAcceptance"][];
        };
        /** @description identity `AccountantProfile` (N01) */
        AccountantProfile: {
            /** @enum {string} */
            status: "pending" | "verified" | "rejected" | "suspended";
            displayName: string;
            registrationNumber: string | null;
            /** Format: date-time */
            submittedAt: string;
            /** Format: date-time */
            decidedAt: string | null;
            /** @description A closed reason code (identity `AccountantDecisionReason`) */
            decisionReason: string | null;
        };
        BreakGlassRequestBody: {
            /**
             * Format: uuid
             * @description Account id of the user whose data is needed
             */
            userId: string;
            /** @enum {string} */
            reason: "user_request" | "incident" | "data_correction" | "legal_request";
            /** @description Support ticket reference (opaque, no personal data) */
            ticket: string;
        };
        /** @description identity `BreakGlassSession` (PV13, PV13b) */
        BreakGlassSession: {
            /** Format: uuid */
            id: string;
            ticket: string;
            /** @enum {string} */
            reason: "user_request" | "incident" | "data_correction" | "legal_request";
            /** Format: uuid */
            requestedBy: string;
            /** Format: uuid */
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
            /** Format: date-time */
            endedAt?: string | null;
        };
        /** @description The emergency access open in this admin session (never the token) */
        BreakGlassOpen: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            userId: string;
            ticket: string;
            /** @enum {string} */
            reason: "user_request" | "incident" | "data_correction" | "legal_request";
            /** Format: date-time */
            expiresAt: string;
        };
        BreakGlassAnswers: {
            /** @description filing `Case` */
            case: {
                [key: string]: unknown;
            } | null;
            /** @description All stored answers by question key */
            answers: components["schemas"]["AnswerMap"];
        };
        /** @description identity `AdminAccountant` (N01) */
        AdminAccountant: {
            /** Format: uuid */
            userId: string;
            email: string;
            displayName: string;
            registrationNumber: string | null;
            /** @enum {string} */
            status: "pending" | "verified" | "rejected" | "suspended";
            /** Format: date-time */
            submittedAt: string;
            /** Format: uuid */
            decidedBy: string | null;
            /** Format: date-time */
            decidedAt: string | null;
            decisionReason: string | null;
        };
        Workspace: {
            /** Format: uuid */
            firmId: string;
            name: string;
            /**
             * @description portal: the person is a client portal contact of the firm
             * @enum {string}
             */
            kind: "firm" | "portal";
            /** @description The firm of the person's next token */
            active: boolean;
        };
        VersionInfo: {
            /** @example bff */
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
        /** @description A 403 from the permission check, or the BFF's own CSRF refusal */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["ForbiddenCode"];
        };
        /**
         * @description A deny reason, or `csrf_token_invalid`: a cookie session's changing request without a valid
         *     `X-CSRF-Token` (BFF only, before any permission check).
         */
        ForbiddenCode: components["schemas"]["DenyReason"] | "csrf_token_invalid";
        AccountSessions: {
            sessions: {
                id: string;
                /** Format: date-time */
                createdAt: string;
                /** Format: date-time */
                lastSeenAt: string;
                device: string | null;
                current: boolean;
            }[];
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
             * @description An address on the identity issuer's origin: `<issuer>/login/google/link?ticket=...` (a link) or `<issuer>/login/google/confirm?ticket=...` (a re-authentication before deletion); with `&return_to=...&state=...` when the start named an `AppReturn`
             */
            url: string;
            /** Format: date-time */
            expiresAt: string;
        };
        /** @description The phone app's way back from a Google step: its registered redirect URI (`taxfiller://auth/callback`, checked by identity against the phone client's registration) and a random state of its own that comes back unchanged. */
        AppReturn: {
            /** @example taxfiller://auth/callback */
            returnTo: string;
            state: string;
        };
        /** @description The version of the text the person ticked; billing records the time it received it */
        PlanTextConsent: {
            /** @example 2026-12 */
            textVersion: string;
        };
        /**
         * @description `expressRequest` is the express request that the service start within the withdrawal period;
         *     `withdrawalAcknowledgement` the acknowledgement that the right of withdrawal ends once the service is performed
         *     in full and that a withdrawal before then pays for what was served. Both or neither.
         */
        PlanPurchaseInput: {
            planKey: string;
            /**
             * @description The `termsVersion` of the plan the person was shown (`PlanOffer`); another one than the plan's current one is 409 `plan_terms_changed`
             * @example 2026-12
             */
            termsVersion?: string;
            expressRequest?: components["schemas"]["PlanTextConsent"];
            withdrawalAcknowledgement?: components["schemas"]["PlanTextConsent"];
            /** @description V42: with a `one_return` plan the tax year of the return (400 `required` without it); with a plan for a term 400 `not_allowed` */
            taxYear?: number;
            /** @description V42: with `taxYear`, the country of that return */
            country?: string;
        };
        PlanWithdrawalInput: {
            /** @example 2027-01 */
            statementVersion: string;
            /**
             * @description The name the person gives in the statement (ЗЗП чл. 52а, ал. 3): letters, spaces, dots, apostrophes and hyphens; needed by every statement version taken today, optional here for older apps (they get `unknown_version`)
             * @example Проба Примерна
             */
            consumerName?: string;
        };
        /** @description A decimal amount as a string, with its currency; the app never does arithmetic on it */
        PlanMoney: {
            /** @example 120.00 */
            amount: string;
            /** @enum {string} */
            currency: "BGN" | "EUR";
        };
        /** @description The express request and the acknowledgement as recorded */
        PlanEarlyStart: {
            requestVersion: string;
            /** Format: date-time */
            requestedAt: string;
            acknowledgementVersion: string;
            /** Format: date-time */
            acknowledgedAt: string;
        };
        /** @description The withdrawal statement as received, the refund it gives and where paying it back stands */
        PlanWithdrawal: {
            statementVersion: string;
            /** Format: date-time */
            receivedAt: string;
            refund: components["schemas"]["PlanMoney"];
            /**
             * @description `owed`, `paid` or `failed` (an open enum); absent when nothing comes back
             * @example owed
             */
            refundStatus?: string;
            /**
             * Format: date-time
             * @description When the refund was paid back (with `refundStatus` `paid`)
             */
            refundPaidAt?: string;
        };
        PlanPurchase: {
            /** Format: uuid */
            id: string;
            planKey: string;
            price: components["schemas"]["PlanMoney"];
            /**
             * @description `active`, `withdrawn` or `ended` (V42; an open enum)
             * @example active
             */
            status: string;
            /**
             * Format: date-time
             * @description When the contract was made
             */
            concludedAt: string;
            /**
             * Format: date-time
             * @description The withdrawal period ends at this instant (exclusive) `[verify]`
             */
            withdrawalEndsAt: string;
            /** Format: date-time */
            serviceStartsAt: string;
            /** @description Active, within the withdrawal period now and the right not ended by full performance after an early start */
            canWithdraw: boolean;
            earlyStart?: components["schemas"]["PlanEarlyStart"];
            withdrawal?: components["schemas"]["PlanWithdrawal"];
            /** @description The version of the plan's terms the purchase was made under (absent on purchases before V31) */
            termsVersion?: string;
            /**
             * Format: date-time
             * @description When the service was performed in full, once that moment has come; with an early start the right of withdrawal ended then `[verify]`
             */
            performedAt?: string;
            payment?: components["schemas"]["PlanPayment"];
            /**
             * @description V42: `term` or `one_return` (an open enum)
             * @example term
             */
            type?: string;
            /** @description V42: the tax year of the return a one-return plan covers */
            taxYear?: number;
            /** @description V42: the country of that return */
            country?: string;
            /** @description V42: active and not performed in full: the contract may be ended early */
            canEnd?: boolean;
            ending?: components["schemas"]["PlanEnding"];
        };
        /** @description The contract ended early (V42), the refund it gives and where paying it back stands */
        PlanEnding: {
            /** Format: date-time */
            endedAt: string;
            refund: components["schemas"]["PlanMoney"];
            /** @description `owed`, `paid` or `failed` (an open enum); absent when nothing comes back */
            refundStatus?: string;
            /** Format: date-time */
            refundPaidAt?: string;
        };
        PlanClosingItem: {
            /** Format: uuid */
            id: string;
            planKey: string;
            status: string;
            canWithdraw: boolean;
            canEnd: boolean;
            /** Format: date-time */
            withdrawalEndsAt: string;
            /** @description With `canWithdraw` */
            refundIfWithdrawn?: components["schemas"]["PlanMoney"];
            /** @description With `canEnd` */
            refundIfEnded?: components["schemas"]["PlanMoney"];
            /** @description A refund is owed and not paid back yet */
            refundWaiting: boolean;
        };
        PlanClosingCheck: {
            items: components["schemas"]["PlanClosingItem"][];
            activePlans: boolean;
            refundWaiting: boolean;
        };
        PlanConfirmation: {
            /** Format: uuid */
            purchaseId: string;
            /** Format: date-time */
            createdAt: string;
            language: string;
            /** @description A name to save it under */
            fileName: string;
            /** @description Plain text */
            text: string;
        };
        PlanTermsText: {
            planKey: string;
            termsVersion: string;
            language: string;
            /** @description Plain text */
            text: string;
        };
        /** @description Where paying for the purchase through the payment provider stands (V31); absent when billing takes no payment */
        PlanPayment: {
            /**
             * @description `due` or `paid` (an open enum)
             * @example due
             */
            status: string;
            /**
             * Format: date-time
             * @description When the provider reported it paid (with `status` `paid`)
             */
            paidAt?: string;
        };
        /** @description The payment provider's hosted page for a purchase's price (V31) */
        PlanCheckoutLink: {
            amount?: components["schemas"]["PlanMoney"];
            /**
             * Format: uri
             * @description The provider's page; the purchase turns paid through the provider's notice to billing
             */
            checkoutUrl: string;
        };
        PlanPurchaseList: {
            items: components["schemas"]["PlanPurchase"][];
        };
        /** @description A paid plan on offer (V31), from billing's configured catalogue */
        PlanOffer: {
            /** @description The `planKey` to buy it with */
            key: string;
            price: components["schemas"]["PlanMoney"];
            /**
             * Format: int64
             * @description The term the price covers, in days
             */
            termDays: number;
            /**
             * @description The version of the plan's terms the checkout shows (sent back as `termsVersion` when buying)
             * @example 2026-12
             */
            termsVersion: string;
            /** @description V42, always sent: `term` or `one_return` (then `taxYear` and `country` are needed to buy) */
            type?: string;
            /** @description V42, always sent: false */
            renews?: boolean;
            /** @description V42, always sent: true */
            priceIncludesVat?: boolean;
            /** @description V42, always sent: what the buyer must be told, by language (`bg`, `en`) */
            texts?: {
                [key: string]: components["schemas"]["PlanOfferTexts"];
            };
        };
        PlanOfferTexts: {
            name: string;
            includes: string[];
            vatStatement: string;
            termStatement: string;
        };
        PlanTrader: {
            name: string;
            address: string;
            registrationNumber: string;
            email: string;
            phone: string;
            /** @description Only when registered for VAT */
            vatNumber?: string;
        };
        PlanOfferList: {
            items: components["schemas"]["PlanOffer"][];
            /** @description V31: a purchase is then paid on the payment provider's page (`POST .../plan-purchases/{id}/checkout`); false while purchases are only recorded */
            takesPayment?: boolean;
            trader?: components["schemas"]["PlanTrader"];
        };
        DataAccessPage: {
            items: components["schemas"]["DataAccessEntry"][];
            /** @description Cursor of the next page; null on the last */
            nextCursor: string | null;
        };
        /** @description One access to the caller's data by someone else. Codes and opaque ids only, no names. */
        DataAccessEntry: {
            decisionId: string;
            /** Format: date-time */
            time: string;
            actor: {
                /** @description `delegate`, `staff` or `service`; null on a refusal */
                relationship: string | null;
                /** @description `delegate`, a staff role (`SUPPORT`) or a service name; null on a refusal */
                bundle: string | null;
                /** @description The actor's opaque id */
                id: string;
            };
            /** @description The service that decided */
            service: string;
            /** @description Catalogue key, such as `case.read` */
            permission: string;
            /** @description What was asked about, such as `case` */
            resourceType: string;
            /** @enum {string} */
            result: "allow" | "deny";
        };
        AccountExportFile: {
            /** @enum {integer} */
            exportVersion: 1;
            /** Format: date-time */
            generatedAt: string;
            userId: string;
            /** @description identity-service `GET /v1/users/me/export` */
            identity: Record<string, unknown>;
            /** @description filing-service `GET /v1/users/me/export` */
            filing: Record<string, unknown>;
            /** @description document-service `GET /v1/users/me/export` */
            documents: Record<string, unknown>;
            /** @description submission-service `GET /v1/users/me/export`, with `pdfLink` instead of `pdfPath` */
            submission: Record<string, unknown>;
            /** @description notification-service `GET /v1/users/me/export` */
            notifications: Record<string, unknown>;
            /** @description admin-service `GET /v1/users/me/export`: the person's support requests and the answers to them */
            support: Record<string, unknown>;
            /** @description billing-service `GET /v1/users/me/export`: every paid plan purchase of the person */
            billing: Record<string, unknown>;
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /**
             * @description Stable. BFF's own: unauthenticated, invalid_token, csrf_token_invalid, validation_failed,
             *     malformed_request, login_state_invalid, login_failed, weak_password, invalid_or_expired_link,
             *     case_not_found, document_not_found, page_not_found, not_found, staff_role_required (admin routes, the
             *     BFF's own role check), upstream_error,
             *     upstream_unavailable (admin routes), upstream_timeout (504, F10: a service did not answer within its deadline; the
             *     BFF retried idempotent calls first), session_refresh_busy (503), request_failed (a service error without a code),
             *     internal_error, client_update_required (426, the app is older than the minimum for its platform),
             *     jurisdiction_not_supported, tax_year_not_supported and jurisdiction_not_open (CY01, CY09, relayed from filing-service, see filing.yaml), engine_unavailable (503, CY17: the pack registry could not be read). Every permission refusal, the BFF's or relayed, is a 403 whose code is a `DenyReason`
             *     (see `Forbidden`). Relayed from services unchanged: the codes of filing.yaml, document.yaml,
             *     identity.yaml and the admin-service flag and usage APIs (flag_not_found, unknown_environment,
             *     missing_from, missing_to, invalid_date,
             *     invalid_range, range_too_long, invalid_tax_year, ...). Finish routes (phase M): warnings_not_acknowledged
             *     (BFF), and relayed case_not_complete, computation_has_errors, engine_unavailable, illegal_transition,
             *     case_not_editable, render_failed, preparation_not_found, idempotency_key_reused.
             */
            code: string;
            detail?: string;
            requestId?: string;
            /** @description `validation_failed` (field problems, values never echoed) and `computation_has_errors` (issue codes) */
            errors?: {
                field?: string;
                code?: string;
            }[];
            /** @description `warnings_not_acknowledged`: the WARNING codes still to acknowledge */
            codes?: string[];
            /** @description `export_incomplete`: the services that did not answer (see `GET /api/v1/account/export`) */
            parts?: string[];
        };
        AccountNotificationChannelState: {
            /** @enum {string} */
            channel: "email" | "push" | "sms" | "viber" | "in_app";
            enabled: boolean;
            /** @description What the cell would be without the account's own choice */
            default: boolean;
            /** @enum {string} */
            source: "own" | "firm" | "catalogue";
        };
        AccountNotificationSetting: {
            eventKey: string;
            /** @enum {string} */
            audience: "member" | "contact" | "account";
            /** @description Name for the settings screen in the caller's language */
            label: string;
            /** @description true: the channels cannot be switched (security notices) */
            locked: boolean;
            channels: components["schemas"]["AccountNotificationChannelState"][];
        };
        AccountNotificationQuietHours: {
            enabled: boolean;
            /** @description Europe/Sofia */
            start?: string;
            end?: string;
        };
        AccountEmailPreferences: {
            categories: {
                /** @enum {string} */
                category: "security" | "transactional" | "reminders" | "digest";
                /** @description false: always sent, cannot be switched off */
                optional: boolean;
                enabled: boolean;
            }[];
        };
        AccountEmailPreferencesUpdate: {
            settings: {
                category: string;
                enabled: boolean;
            }[];
        };
        EmailUnsubscribeLink: {
            /** @description The signed token of the unsubscribe link in the mail (base64url parts joined by a dot) */
            token: string;
        };
        /** @description Names the category only, never the account or an address. */
        EmailUnsubscribe: {
            /** @enum {string} */
            category: "reminders" | "digest";
            /** @description Whether the account still gets this category */
            subscribed: boolean;
        };
        AccountPhoneStatus: {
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
        AccountPhoneCodeSent: {
            /** @enum {string} */
            status: "code_sent";
            /** Format: date-time */
            expiresAt: string;
            /**
             * Format: date-time
             * @description The earliest time another code may be asked for
             */
            resendAfter: string;
        };
        AccountTextSettings: {
            viberOptIn: boolean;
            stopped: boolean;
            hasPhone: boolean;
        };
        AccountTextSettingsUpdate: {
            viberOptIn?: boolean;
            stopped?: boolean;
        };
        AccountNotificationPreferences: {
            /** @enum {string} */
            locale: "bg" | "en";
            timeZone: string;
            quietHours: components["schemas"]["AccountNotificationQuietHours"];
            /** @description The daily e-mail digest (AF20); `available` is false while the flag `notifications.digest` is off */
            digest?: {
                available?: boolean;
                enabled?: boolean;
                hour?: number;
            };
            notifications: components["schemas"]["AccountNotificationSetting"][];
        };
        AccountNotificationPreferencesUpdate: {
            /** @enum {string} */
            locale?: "bg" | "en";
            quietHours?: components["schemas"]["AccountNotificationQuietHours"];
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
        AccountNotificationMute: {
            /** @enum {string} */
            kind: "client" | "thread";
            /** Format: uuid */
            sourceId: string;
            /** Format: date-time */
            until?: string | null;
        };
        AccountNotificationControls: {
            urgentOnly: boolean;
            mutes: components["schemas"]["AccountNotificationMute"][];
        };
        AccountNotificationMuteRequest: {
            /** @enum {string} */
            kind: "client" | "thread";
            /** Format: uuid */
            sourceId: string;
            /** Format: date-time */
            until?: string;
        };
        AccountNotificationDeviceInput: {
            /** @description The Expo push token of this install; stored sealed, never returned */
            token: string;
            /** @enum {string} */
            platform: "ios" | "android" | "web";
        };
        AccountNotificationDevice: {
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            platform: "ios" | "android" | "web";
            /** Format: date-time */
            registeredAt: string;
            /** Format: date-time */
            lastSeenAt: string;
        };
        AccountNotificationDevices: {
            devices: components["schemas"]["AccountNotificationDevice"][];
        };
        AccountNotificationInboxItem: {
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
        };
        AccountNotificationInbox: {
            items: components["schemas"]["AccountNotificationInboxItem"][];
        };
        ClientFlags: {
            flags: {
                [key: string]: components["schemas"]["FlagValue"];
            };
            revision: number;
        };
        FlagValue: boolean | string;
        RegisterRequest: {
            /** Format: email */
            email: string;
            password: string;
            /** @description D15: the terms and the privacy notice were accepted; false is refused, left out means an older client */
            acceptTerms?: boolean;
        };
        ConsentDecisionRequest: {
            purpose: string;
            version: string;
            /** @enum {string} */
            decision: "given" | "withdrawn";
        };
        AccountEmail: {
            /**
             * Format: email
             * @example person@example.test
             */
            email: string;
        };
        ConsentPurpose: {
            purpose: string;
            currentVersion: string;
            required: boolean;
            withdrawable: boolean;
            /** @enum {string} */
            status: "given" | "withdrawn" | "none";
            version: string | null;
            /** Format: date-time */
            decidedAt: string | null;
            /** @enum {string|null} */
            channel: "web" | "app" | null;
            requiresAcceptance: boolean;
            /** @description V07: the legal document (`/legal/<document>` in the app) */
            document: string | null;
            /**
             * Format: date
             * @description V07: the day the version in force applies from
             */
            effectiveDate: string | null;
            /** @description V07: the version in force changes what was agreed */
            material: boolean;
            /** @description V07: what changed, per language (bg, en); empty while none is written */
            changes: {
                [key: string]: string;
            };
            /**
             * Format: date
             * @description The day the version in force applies to this account: `effectiveDate`, or 14 days after its e-mail when it was told late; null while a draft
             */
            appliesOn?: string | null;
        };
        ConsentHistoryEntry: {
            purpose: string;
            version: string;
            /** @enum {string} */
            decision: "given" | "withdrawn";
            /** @enum {string|null} */
            channel: "web" | "app" | null;
            /** Format: date-time */
            decidedAt: string;
        };
        Consents: {
            requiresAcceptance: boolean;
            purposes: components["schemas"]["ConsentPurpose"][];
            history: components["schemas"]["ConsentHistoryEntry"][];
        };
        Acting: {
            /**
             * Format: uuid
             * @description The grant acted under; null for a custodian (AC10)
             */
            grantId: string | null;
            /**
             * @description `grant`: under a PV10 grant; `custody`: the custodian of a managed taxpayer of `workspaceId` (AC05)
             * @enum {string}
             */
            kind: "grant" | "custody";
            /**
             * Format: uuid
             * @description The workspace holding the client (custody only)
             */
            workspaceId: string | null;
            /** Format: uuid */
            clientUserId: string;
            /**
             * Format: date-time
             * @description End of the current acting token; the BFF renews it while the grant lasts
             */
            expiresAt: string;
            /** Format: date-time */
            grantExpiresAt: string | null;
            scopes: string[];
            taxYears: number[];
        };
        /** @description One workspace of an accountant (identity-service AC03) */
        AccountantWorkspace: {
            /** Format: uuid */
            id: string;
            /**
             * @description `solo`: my own workspace; `firm`: a firm (the firm's id)
             * @enum {string}
             */
            kind: "solo" | "firm";
            /** @description The firm name, or the owner accountant display name; null when none */
            name: string | null;
            roles: string[];
            /** @description The workspace the next access token names as `ws` */
            active: boolean;
        };
        WorkspaceSlots: {
            /** @description The tax year */
            season: number;
            used: number;
            limit: number;
            /** @description Whether the asked taxpayer holds a slot (only with `taxpayerId`) */
            held?: boolean;
        };
        /** @description A managed client of a workspace (AC06; ids and the accountant's label only, never the address) */
        ManagedClient: {
            /** Format: uuid */
            taxpayerId: string;
            displayName: string;
            /**
             * @description `claimed`: the client signed up and owns the data; the workspace works under their grant
             * @enum {string}
             */
            status: "active" | "archived" | "claimed";
            /** @description A claim link was sent */
            invited: boolean;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            archivedAt?: string | null;
            /** Format: date-time */
            claimedAt?: string | null;
        };
        ClientEntry: {
            /** Format: uuid */
            grantId: string;
            /** Format: uuid */
            clientUserId: string;
            scopes: string[];
            taxYears: number[];
            countries: string[];
            /** Format: date-time */
            expiresAt: string;
        };
        Grant: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientUserId: string;
            /** Format: uuid */
            accountantUserId: string;
            scopes: string[];
            taxYears: number[];
            countries: string[];
            /** Format: date-time */
            expiresAt: string;
            /** @enum {string} */
            status: "active" | "revoked" | "expired";
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            revokedAt: string | null;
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
        InvitationCreate: {
            /** Format: email */
            email: string;
            scopes: ("case:read" | "case:write" | "documents:read" | "documents:write" | "filing:prepare")[];
            taxYears: number[];
            /** @description The countries the grant covers (ISO 3166-1 alpha-2); absent means ["BG"] (AC05) */
            countries?: string[];
            /**
             * Format: date
             * @description The grant's last day (Europe/Sofia), at most 15 months ahead
             */
            lastDay: string;
        };
        MyDelegations: {
            given: components["schemas"]["Grant"][];
            held: components["schemas"]["Grant"][];
            invitations: components["schemas"]["Invitation"][];
        };
        /** @description The answers the entry gates need (GQ06); each part stands alone. */
        Bootstrap: {
            me: components["schemas"]["BootstrapMe"];
            flags: components["schemas"]["BootstrapFlags"];
            firm: components["schemas"]["BootstrapFirm"];
            portal: components["schemas"]["BootstrapPortal"];
        };
        /** @enum {string} */
        BootstrapUnavailableCode: "upstream_timeout" | "upstream_error" | "not_available";
        BootstrapMe: {
            /** @enum {string} */
            status: "ok" | "unavailable";
            value?: components["schemas"]["Me"];
            code?: components["schemas"]["BootstrapUnavailableCode"];
        };
        BootstrapFlags: {
            /** @enum {string} */
            status: "ok" | "unavailable";
            value?: components["schemas"]["ClientFlags"];
            code?: components["schemas"]["BootstrapUnavailableCode"];
        };
        /** @description `value` is the answer of `GET /api/firm/v1/me` (bff-firm.yaml `Me`); `none` when the caller is not a firm member. */
        BootstrapFirm: {
            /** @enum {string} */
            status: "ok" | "none" | "unavailable";
            value?: {
                /** Format: uuid */
                memberId: string;
                /** Format: uuid */
                firmId: string;
                roles: string[];
            } & {
                [key: string]: unknown;
            };
            code?: components["schemas"]["BootstrapUnavailableCode"];
        };
        BootstrapPortal: {
            /** @enum {string} */
            status: "ok" | "none" | "unavailable";
            value?: {
                /** Format: uuid */
                contactId: string;
            };
            code?: components["schemas"]["BootstrapUnavailableCode"];
        };
        Me: {
            /** Format: uuid */
            id: string;
            roles: string[];
            /**
             * @description The account tier from the access token (AC02); personal when the token names none
             * @enum {string}
             */
            tier: "personal" | "accountant";
            /** @enum {string} */
            via: "cookie" | "bearer";
            /** @description Cookie sessions only */
            csrfToken?: string;
            /**
             * Format: date-time
             * @description Cookie sessions only (absolute maximum)
             */
            sessionExpiresAt?: string;
            /** @description The client an accountant currently acts for (PV10), null when none or without delegation routes */
            acting?: components["schemas"]["Acting"] | null;
        };
        AdminMe: {
            user: {
                id: string;
            };
            roles: string[];
            csrfToken: string;
            /** Format: date-time */
            sessionExpiresAt: string;
        };
        CreateCaseRequest: {
            /** @description Left out means the pack registry's default year (the newest open year of the default country, or of the named country) */
            taxYear?: number;
            /** @description ISO 3166-1 alpha-2, sent to filing-service in capitals. Left out means the registry's default country (BG) */
            country?: string;
        };
        /**
         * @description ISO 3166-1 alpha-2 country of the tax return (CY01). Optional while Bulgaria is the only country: absent means BG, and every service treats it so.
         * @default BG
         * @example BG
         */
        Country: string;
        /** @description One served pack of the registry (tax-engine.yaml `Jurisdiction`, CY07) */
        PackJurisdiction: {
            /** @example BG */
            country: string;
            taxYear: number;
            packVersion: string;
            /** @description SHA-256 (hex) of the pack files */
            packChecksum?: string;
            /**
             * @description open: new cases may start; closed: existing cases, late and corrective returns, reprints
             * @enum {string}
             */
            status: "open" | "closed";
            currency: string;
            languages: string[];
            /** Format: date */
            filingDeadline?: string | null;
            /** Format: date-time */
            opensAt?: string | null;
            /** Format: date-time */
            closesAt?: string | null;
        };
        PackUi: {
            /** @example BG */
            country: string;
            taxYear: number;
            packVersion: string;
            /** @description language, then key (`details.pid`) to text */
            messages: {
                [key: string]: {
                    [key: string]: string;
                };
            };
        };
        /** @description A text of the pack, or null when there is none */
        OptionalLocalText: components["schemas"]["LocalText"] | null;
        /** @description A decimal amount with 2 places as a string, or null when it is not known */
        OptionalMoney: string | null;
        /** @description A kind of income (TX23); `expensePercent` are its statutory expenses, `group` the incomes one article taxes together */
        AdvanceTaxKind: {
            code: string;
            name: components["schemas"]["LocalText"];
            group: string;
            groupName: components["schemas"]["LocalText"];
            /** @example 25 */
            expensePercent: string;
            legalRef: string;
        };
        /** @description A quarter and until when its advance tax is declared and paid; `due` is null for a quarter without advance tax by law */
        AdvanceTaxQuarterDate: {
            quarter: number;
            /** @example 2026-Q1 */
            period: string;
            due: components["schemas"]["RuleDueDate"] | null;
        };
        /** @description What the form of the quarterly advance tax asks (`GET .../advance-tax/layout`, TX23) */
        AdvanceTaxLayout: {
            taxYear: number;
            currency: string;
            packVersion: string;
            packChecksum: string;
            kinds: components["schemas"]["AdvanceTaxKind"][];
            quarters: components["schemas"]["AdvanceTaxQuarterDate"][];
            noAdvance: components["schemas"]["LocalText"];
        };
        /** @description Income of one kind received in a quarter (TX23). `kind` is one of the pack's kinds. `payerWithholds`: the payer is an enterprise or self-insured and kept the tax, so it is no part of the person's own advance; `withheld` is what was kept */
        AdvanceTaxIncome: {
            kind: string;
            amount: components["schemas"]["Money"];
            payerWithholds?: boolean;
            withheld?: components["schemas"]["Money"] | null;
            ref?: string | null;
        };
        /** @description One quarter: its incomes, the person's own compulsory `contributions` for its months, the advance tax already `paid` for it. An empty `incomes` says there was no income. Left out, the incomes are not known: the quarter is not computed and not in the answer, only `paid` counts in the sums of the year, and `advance_tax.quarter_missing` names it */
        AdvanceTaxQuarterInput: {
            quarter: number;
            incomes?: components["schemas"]["AdvanceTaxIncome"][];
            contributions?: components["schemas"]["Money"] | null;
            paid?: components["schemas"]["Money"];
        };
        /** @description The quarters of the year so far, each once. No name or identifier: the calculation needs none */
        AdvanceTaxInput: {
            quarters: components["schemas"]["AdvanceTaxQuarterInput"][];
        };
        /** @description One income less its statutory expenses */
        AdvanceTaxLine: {
            kind: string;
            name: components["schemas"]["LocalText"];
            group: string;
            ref: string | null;
            amount: components["schemas"]["Money"];
            expensePercent: string;
            expenses: components["schemas"]["Money"];
            taxable: components["schemas"]["Money"];
            payerWithholds: boolean;
            withheld: components["schemas"]["Money"];
            explanation: components["schemas"]["LocalText"];
            legalRef: string;
        };
        /** @description The tax under one article: `taxable` less `contributions` is `base` */
        AdvanceTaxGroup: {
            group: string;
            name: components["schemas"]["LocalText"];
            taxable: components["schemas"]["Money"];
            contributions: components["schemas"]["Money"];
            base: components["schemas"]["Money"];
            percent: string;
            tax: components["schemas"]["Money"];
            explanation: components["schemas"]["LocalText"];
            legalRef: string;
        };
        /** @description Sums of a quarter, or of the year up to it. `base` and `tax` are the person's own; `withheld` is what payers kept */
        AdvanceTaxSums: {
            income: components["schemas"]["Money"];
            expenses: components["schemas"]["Money"];
            taxable: components["schemas"]["Money"];
            contributions: components["schemas"]["Money"];
            base: components["schemas"]["Money"];
            tax: components["schemas"]["Money"];
            withheld: components["schemas"]["Money"];
            paid: components["schemas"]["Money"];
        };
        /** @description A cell of the form: `part` and `column` of the paper form; `row` is null while the pack does not know its number */
        AdvanceTaxCell: {
            key: string;
            part: string;
            row: string | null;
            column: string | null;
            name: components["schemas"]["LocalText"];
            value: string;
            verify: boolean;
        };
        /** @description A computed quarter. `toPay` and `overpaid` compare the tax with what was paid for the quarter */
        AdvanceTaxQuarter: {
            quarter: number;
            period: string;
            /** @enum {string} */
            status: "OWED" | "NOTHING_OWED" | "NO_ADVANCE_BY_LAW";
            explanation: components["schemas"]["LocalText"];
            lines: components["schemas"]["AdvanceTaxLine"][];
            groups: components["schemas"]["AdvanceTaxGroup"][];
            sums: components["schemas"]["AdvanceTaxSums"];
            yearToDate: components["schemas"]["AdvanceTaxSums"];
            toPay: components["schemas"]["Money"];
            overpaid: components["schemas"]["Money"];
            due: components["schemas"]["RuleDueDate"] | null;
            cells: components["schemas"]["AdvanceTaxCell"][];
        };
        /** @description The form the quarters are declared on. `fileAvailable` is always false and `fileNote` says why, for the person to read */
        AdvanceTaxForm: {
            code: string;
            name: components["schemas"]["LocalText"];
            legalRef: string;
            fileAvailable: boolean;
            fileNote: components["schemas"]["LocalText"];
            filingNote: components["schemas"]["LocalText"];
        };
        /** @description A person's advance tax by quarter (`POST .../advance-tax/compute`, TX23) */
        AdvanceTaxResult: {
            taxYear: number;
            currency: string;
            packVersion: string;
            packChecksum: string;
            blocked: boolean;
            form: components["schemas"]["AdvanceTaxForm"];
            quarters: components["schemas"]["AdvanceTaxQuarter"][];
            findings: components["schemas"]["RuleFinding"][];
            verify: components["schemas"]["RuleNote"][];
            notChecked: components["schemas"]["RuleNote"][];
        };
        /** @description One broken rule of the company tax or the advance tax (TX13, TX23). Says where, never what: `ref` is the caller's id of an entry (or a period), `field` a field of the request. No amount and no name */
        RuleFinding: {
            code: string;
            /** @enum {string} */
            severity: "BLOCKS_FILING" | "WARNING";
            ref: string | null;
            field: string | null;
            text: components["schemas"]["LocalText"];
            legalRef: string | null;
        };
        /** @description An unconfirmed rule that was used, or a check that was not made */
        RuleNote: {
            key: string;
            text: components["schemas"]["LocalText"];
        };
        /** @description A date of the deadline engine: `due` by the act, `effectiveDue` the working day it ends on (null without a holiday calendar) */
        RuleDueDate: {
            ruleKey: string;
            title: components["schemas"]["LocalText"];
            period: string;
            /** Format: date */
            due: string;
            /** Format: date */
            effectiveDue: string | null;
            legalRef: string;
        };
        /** @description TX03: a number to show beside a question or an obligation */
        ObligationAmountHint: {
            key: string;
            title: components["schemas"]["LocalText"];
            /**
             * @description Decimal string: money with 2 decimals, a percentage as it is
             * @example 51130.00
             * @example 19.8
             */
            value: string;
            /**
             * @description The currency code, or `percent`
             * @example EUR
             * @example percent
             */
            unit: string;
            legalRef?: string | null;
            verify: boolean;
        };
        /** @description TX03: one question of the short profile */
        ObligationQuestion: {
            /** @description The key of the answer */
            key: string;
            /**
             * @description `yes_no`: `yes` or `no`; `choice`: one option; `multi_choice`: a list of options, empty = none of them; `date`: an ISO date
             * @enum {string}
             */
            type: "yes_no" | "choice" | "multi_choice" | "date";
            text: components["schemas"]["LocalText"];
            help?: components["schemas"]["OptionalLocalText"];
            /** @description Empty for `yes_no` and `date` */
            options: {
                value: string;
                label: components["schemas"]["LocalText"];
            }[];
            /** @description Ask when one of these earlier questions was answered with one of `any`; empty = always */
            askWhen: {
                question: string;
                any: string[];
            }[];
            /** @description Left out means "no" (a date that has not come), not "not known" */
            optional: boolean;
            amounts: components["schemas"]["ObligationAmountHint"][];
        };
        ObligationQuestions: {
            taxYear: number;
            packVersion: string;
            currency: string;
            languages: string[];
            questions: components["schemas"]["ObligationQuestion"][];
        };
        PersonObligationsRequest: {
            /**
             * Format: date
             * @description The day the answer is for; decides which dates have passed and which amounts are in force
             */
            asOf: string;
            /** @description By question key: `yes` or `no`, an option, a list of options or an ISO date. Leave out what is not answered. */
            answers: {
                [key: string]: unknown;
            };
        };
        ObligationDate: {
            /** @description The `ruleKey` in `deadlines.yaml` */
            ruleKey: string;
            title: components["schemas"]["LocalText"];
            /** @description `2026`, `2026-Q1` or `2026-01`; null for a term from an event */
            period?: string | null;
            /**
             * Format: date
             * @description The statutory date
             */
            due: string;
            /**
             * Format: date
             * @description The working day it ends on
             */
            effectiveDue: string;
            /** @description `effectiveDue` is before `asOf` */
            passed: boolean;
            /** @description A discount or another possibility, not a duty */
            optional: boolean;
        };
        /** @description TX03: the fine for missing the next date, by the amounts in force on the day after it for this kind of person; null = not known */
        PersonObligationPenalty: {
            key: string;
            legalRef: string;
            min?: components["schemas"]["OptionalMoney"];
            max?: components["schemas"]["OptionalMoney"];
            repeatMin?: components["schemas"]["OptionalMoney"];
            repeatMax?: components["schemas"]["OptionalMoney"];
            /** @description The interest that is due, named as `Penalty.interest` of tax-engine.yaml; null when there is none */
            interest?: string | null;
            note?: components["schemas"]["OptionalLocalText"];
            verify: boolean;
        };
        /** @description TX03: one thing a person files, pays or registers */
        PersonObligation: {
            key: string;
            /**
             * @description The code of the skill filing-obligations-by-person, section 2
             * @example A1
             * @example L10
             */
            code: string;
            title: components["schemas"]["LocalText"];
            actions: ("file" | "pay" | "register")[];
            /** @enum {string} */
            authority: "nra" | "bnb" | "nsi" | "municipality" | "registry_agency" | "farm_register" | "employer";
            /** @enum {string} */
            recurrence: "once" | "month" | "quarter" | "year";
            /** @description A choice, not a duty */
            optional: boolean;
            /** @description Why it applies */
            reasons: {
                text: components["schemas"]["LocalText"];
                /** @description The questions whose answers gave the reason */
                questions: string[];
            }[];
            /** @description The first duty that has not passed, else the first possibility; null: none is left or known */
            next?: components["schemas"]["ObligationDate"] | null;
            dates: components["schemas"]["ObligationDate"][];
            /** @description The date question to answer before the dates are known */
            needsDate?: string | null;
            legalRef: string;
            note?: components["schemas"]["OptionalLocalText"];
            documents: {
                docType: string;
                title: components["schemas"]["LocalText"];
                /** @description The product has this document type (`documents.yaml`) */
                known: boolean;
                /** @description False: an open question decides whether it is needed. Documents the answers rule out are not listed */
                certain?: boolean;
            }[];
            amounts: components["schemas"]["ObligationAmountHint"][];
            penalty?: components["schemas"]["PersonObligationPenalty"] | null;
            support: {
                /**
                 * @description What the product does for it today
                 * @enum {string}
                 */
                level: "yes" | "partly" | "no";
                note?: components["schemas"]["OptionalLocalText"];
            };
            /** @description Something in it, a date included, was not checked against the primary source */
            verify: boolean;
        };
        PersonObligations: {
            taxYear: number;
            packVersion: string;
            currency: string;
            /** Format: date */
            asOf: string;
            annualReturn: {
                /**
                 * @description Never "not needed"
                 * @enum {string}
                 */
                status: "required" | "undecided" | "not_found";
                text: components["schemas"]["LocalText"];
            };
            obligations: components["schemas"]["PersonObligation"][];
            /** @description What the answers do not settle yet */
            undecided: {
                key: string;
                title: components["schemas"]["LocalText"];
                /** @description The questions to answer */
                missing: string[];
            }[];
            hints: {
                key: string;
                text: components["schemas"]["LocalText"];
            }[];
        };
        Jurisdictions: {
            jurisdictions: components["schemas"]["PackJurisdiction"][];
            /** @description The newest open year of the default country; null when nothing is open */
            default: null | {
                country: string;
                taxYear: number;
            };
        };
        /** @description The jurisdiction a return is pinned to (CY01): country, tax year and rule pack version, with the pack's currency and languages from its header (rulepacks/<country>/<year>/pack.yaml). Optional while only BG is served: absent means country BG with the record's own taxYear, currency and rulePackVersion. Filled by filing-service since CY09; the BFF adds `languages` from the pack registry when it can read it (CY17), so every case it serves carries the full jurisdiction. */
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
        Case: {
            /** Format: uuid */
            id: string;
            taxYear: number;
            country?: components["schemas"]["Country"];
            jurisdiction?: components["schemas"]["Jurisdiction"];
            /** @description ISO 4217: the rule pack's currency when the case was opened */
            currency: string;
            /** @enum {string} */
            status: "in_progress" | "ready_for_review" | "prepared" | "awaiting_client_approval" | "approved" | "filed" | "abandoned";
            version: number;
            /**
             * @description `corrective` for a correction of a filed return (PV20); absent means `original`
             * @enum {string}
             */
            kind?: "original" | "corrective";
            /**
             * Format: uuid
             * @description The filed return a correction corrects (PV20)
             */
            originalCaseId?: string | null;
            /** @description The frozen version of that return the correction started from (PV20) */
            originalVersion?: number | null;
            /**
             * Format: date-time
             * @description When the taxpayer marked the return filed (PV20)
             */
            filedAt?: string | null;
            /** @description Why the client sent the return back (PV11), until the next status change; absent otherwise */
            statusNote?: string;
            /**
             * Format: uuid
             * @description Who sent the return to the client (N07, filing-service `Case.preparedBy`, an id only); the client screen compares it with the case owner to say "Prepared by your accountant"
             */
            preparedBy?: string | null;
            /**
             * Format: date-time
             * @description When it was sent to the client (N07)
             */
            preparedAt?: string | null;
            /**
             * Format: date-time
             * @description When the client approved it (N07); cleared by any change
             */
            approvedAt?: string | null;
            /** @description Interview and case reads only (filing-service `Case.outcome`, passed through); the stop screen the interview ended in, else null */
            outcome?: components["schemas"]["SavedOutcome"] | null;
        };
        CorrectionState: {
            /** Format: uuid */
            caseId: string;
            /** @enum {string} */
            kind: "original" | "corrective";
            /** Format: uuid */
            originalCaseId?: string | null;
            originalVersion?: number | null;
            /** Format: uuid */
            openCorrectionId?: string | null;
            canStart: boolean;
            /** @enum {string|null} */
            blockedBy?: "case_not_filed" | "correction_already_open" | "not_latest_return" | null;
            /** @enum {string} */
            phase: "replaces_original" | "one_correction" | "nra_procedure" | "unknown";
            noticeRequired: boolean;
            window?: components["schemas"]["CorrectionWindow"] | null;
        };
        /** @description The rule pack correction window of the year: `[verify deadline]` */
        CorrectionWindow: {
            /** Format: date */
            filingDeadline: string;
            /** Format: date */
            correctionLimit: string;
            legalRef: string;
            verify: boolean;
        };
        DocumentRequestCreate: {
            items: {
                docType: string;
                note?: string;
            }[];
        };
        DismissRequestItem: {
            /** @enum {string} */
            reason: "dont_have" | "not_applicable" | "other";
        };
        DocumentRequestItem: {
            /** Format: uuid */
            id: string;
            docType: string;
            note?: string | null;
            /** @enum {string} */
            status: "requested" | "received" | "dismissed";
            /** @enum {string|null} */
            dismissReason?: "dont_have" | "not_applicable" | "other" | null;
            /** Format: uuid */
            receivedDocumentId?: string | null;
            /** Format: date-time */
            updatedAt: string;
        };
        DocumentRequest: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            caseId: string;
            /** Format: uuid */
            requestedBy: string;
            /** @enum {string} */
            status: "open" | "complete" | "cancelled";
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            items: components["schemas"]["DocumentRequestItem"][];
        };
        CaseTimeline: {
            /** @description The case version now */
            caseVersion: number;
            /** @description False when the answers stored now cannot be rebuilt from the history */
            complete: boolean;
            entries: components["schemas"]["TimelineEntry"][];
        };
        TimelineEntry: {
            /** @description Gap-free number per case, from 1 */
            seq: number;
            /** @enum {string} */
            kind: "answer_set" | "answer_cleared" | "answer_obsoleted" | "details_changed" | "document_confirmed" | "document_removed" | "status_changed" | "computation_stored" | "document_requested" | "document_request_cancelled" | "document_request_item_dismissed" | "version_restored" | "correction_started";
            /** Format: date-time */
            at: string;
            /** @description The case version after the change */
            caseVersion?: number;
            /** @description A stable key: question key, `docType:documentId`, `status`, a request id, the restored version; never a personal value */
            subject?: string;
            /** @enum {string} */
            actorRole: "owner" | "delegate" | "staff" | "system";
            /** @description Only on `status_changed` */
            statusFrom?: string;
            /** @description Only on `status_changed` */
            statusTo?: string;
        };
        AnswerDiff: {
            /** @description The question key */
            key: string;
            /** @enum {string} */
            change: "added" | "removed" | "changed";
            /** @description The answer at the earlier version (absent when there was none) */
            before?: unknown;
            /** @description The answer at the later version (absent when there is none) */
            after?: unknown;
        };
        FormRowDiff: {
            /** @description The row code of the year's form model */
            code: string;
            /** @description The row's label as the engine gave it */
            label?: {
                bg: string;
                en: string;
            };
            /** @enum {string} */
            change: "added" | "removed" | "changed";
            /** @description Decimal string */
            before?: string;
            /** @description Decimal string */
            after?: string;
        };
        VersionComparison: {
            from: number;
            to: number;
            complete: boolean;
            answers: components["schemas"]["AnswerDiff"][];
            /** @description Absent when either version has no stored computation */
            formRows?: components["schemas"]["FormRowDiff"][];
            versionsWithoutComputation: number[];
        };
        RestoreRequest: {
            /** @description The earlier case version whose answers apply again */
            version: number;
        };
        RestoreResponse: {
            case: components["schemas"]["Case"];
            fromVersion: number;
            /** @description How many answers were set or marked obsolete */
            changed: number;
        };
        DocumentRequestList: {
            requests: components["schemas"]["DocumentRequest"][];
        };
        SavedOutcome: {
            key: string;
            /** @enum {string} */
            reason: "noReturn" | "notCovered" | "handoff";
            /** @description The question that decided it; "Change my answer" goes there */
            questionKey?: string | null;
            packVersion?: string | null;
        };
        /**
         * @description A server text in each of its languages (CY19): BCP-47 language tag to text, as tax-engine's `LocalText`
         *     (contracts/openapi/tax-engine.yaml). The languages are the rule pack's, the default first; a Bulgarian pack
         *     sends `bg` and `en`. The client shows the person's language, else English, else any.
         * @example {
         *       "bg": "Данък",
         *       "en": "Tax"
         *     }
         */
        LocalText: {
            [key: string]: string;
        };
        EditTarget: {
            /** @enum {string} */
            screen: "interview" | "documents" | "details";
            /** @description Question key, document type or details field */
            key: string;
        };
        /** @description Every amount is optional, a string with at most 2 decimals (no number, no minus). Unknown fields are refused. */
        EstimateRequest: {
            taxYear: number;
            /** @description ISO 3166-1 alpha-2 (CY17), sent to tax-engine in capitals; left out means BG. A country without a pack is 404 `jurisdiction_not_supported`. */
            country?: string;
            /** @example 18000.00 */
            employmentTaxable?: string;
            employmentTaxWithheld?: string;
            freelanceGross?: string;
            rentGross?: string;
            rentTaxPaid?: string;
            children?: number;
            /** @description Counted as a voluntary pension contribution */
            otherReliefs?: string;
        };
        EstimateResponse: {
            currency: string;
            result: components["schemas"]["Money"];
            low: components["schemas"]["Money"];
            high: components["schemas"]["Money"];
            verify: string[];
        };
        HomeView: {
            case: components["schemas"]["Case"] | null;
            stages: {
                /** @enum {string} */
                id: "questions" | "documents" | "details" | "review" | "prepared";
                /** @enum {string} */
                state: "not_started" | "in_progress" | "done";
            }[];
            progress: {
                answered: number;
                total: number;
            } | null;
            missingCount: number;
            /** @description The person's own returns (corrections excluded), one entry per case, in the order filing-service lists them. `status` is the case status; `reason` says why the return is in it, as a stable code the client turns into a sentence (G16). Codes for the latest return use what Home already read (open questions, missing documents or details); other returns are described by their status alone. No amounts and no text. */
            returns?: {
                /** Format: uuid */
                caseId: string;
                /** @enum {string} */
                status: "in_progress" | "ready_for_review" | "prepared" | "awaiting_client_approval" | "approved" | "filed" | "abandoned";
                reason: {
                    /** @enum {string} */
                    code: "questions_open" | "documents_missing" | "details_missing" | "ready_to_review" | "in_progress" | "sent_back" | "review_pending" | "prepared_waiting" | "awaiting_approval" | "approved_to_file" | "filed" | "abandoned";
                    /** @description How many documents or details are missing (`documents_missing`, `details_missing`) */
                    count?: number;
                };
            }[];
            next: {
                /** @enum {string} */
                screen: "interview" | "documents" | "details" | "review" | "prepared";
                /** @description The question, document type or detail to open; absent means where the person left off */
                key?: string;
            };
        };
        MissingPage: {
            case: components["schemas"]["Case"];
            missing: {
                /** @enum {string} */
                kind: "QUESTION" | "DOCUMENT" | "DETAIL";
                key: string;
                reason: components["schemas"]["LocalText"];
                target: components["schemas"]["EditTarget"];
            }[];
        };
        /** @description Decimal string with two places, in the case currency */
        Money: string;
        ReviewLine: {
            /** @description Form row code or step id from the engine */
            code: string;
            label: components["schemas"]["LocalText"];
            value: components["schemas"]["Money"];
            edit?: components["schemas"]["EditTarget"] | null;
        };
        Preparation: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            caseId: string;
            caseVersion: number;
            /** Format: date-time */
            createdAt: string;
        };
        Review: {
            case: components["schemas"]["Case"];
            result: {
                /** @enum {string} */
                kind: "refund" | "pay" | "zero";
                amount: components["schemas"]["Money"];
                discount: {
                    eligible: boolean;
                    amount: components["schemas"]["Money"];
                };
            };
            cards: {
                /** @description `income.EMPLOYMENT`, … , `reliefs`, `tax` */
                id: string;
                title: components["schemas"]["LocalText"];
                lines: components["schemas"]["ReviewLine"][];
            }[];
            warnings: {
                code: string;
                /** @enum {string} */
                severity: "WARNING" | "ERROR";
                text: components["schemas"]["LocalText"];
                ackRequired: boolean;
                blocking: boolean;
                edit?: components["schemas"]["EditTarget"] | null;
            }[];
            verify: string[];
            /**
             * @description What the person's answers led to that this return does not contain: the interview ended in a `handoff`
             *     stop screen. The review lists it as "not included in this return". Empty when the interview did not end in one.
             */
            notIncluded: {
                outcomeKey: string;
                /** @enum {string} */
                reason: "handoff";
                /** @description The outcome's title when the engine still returns the same outcome (best effort), else null */
                title: components["schemas"]["LocalText"] | null;
                /** @description The deciding question, so "Change my answer" opens it; null when none was saved */
                edit: components["schemas"]["EditTarget"] | null;
            }[];
            missingCount: number;
            canPrepare: boolean;
            preparation: components["schemas"]["Preparation"] | null;
            previousPreparations: components["schemas"]["Preparation"][];
        };
        PrepareResult: {
            case: components["schemas"]["Case"];
            preparation: components["schemas"]["Preparation"];
        };
        /**
         * @description A stored answer; its JSON type follows the question type: text (SINGLE, COUNTRY, TEXT, DATE and money as a
         *     decimal string), an integer (NUMBER, PERCENT) or an array of text (MULTI).
         */
        AnswerValue: string | number | string[];
        /** @description Answers by question key */
        AnswerMap: {
            [key: string]: components["schemas"]["AnswerValue"];
        };
        /**
         * @description Today SINGLE, MULTI, MONEY, NUMBER, PERCENT, COUNTRY, TEXT, DATE or IDENTIFIER. Open on purpose, not an enum:
         *     a client that meets a value it does not know renders a TEXT field and sends the raw string.
         * @example SINGLE
         * @example MULTI
         * @example MONEY
         * @example NUMBER
         * @example PERCENT
         * @example COUNTRY
         * @example TEXT
         * @example DATE
         * @example IDENTIFIER
         */
        QuestionType: string;
        /**
         * @description Condition language for "ask this when": `{eq:[key,value]}`, `{in:[key,[values]]}`,
         *     `{includes:[key,value]}`, `{answered:key}`, `{not:cond}`, `{all:[conds]}`, `{any:[conds]}`.
         *     Present on questions and outcomes in the full pack (`GET /questions`); the step's `question` and
         *     `outcome` are the pack's objects as they are, so they carry `when` too (clients ignore it).
         */
        Condition: {
            [key: string]: unknown;
        };
        Option: {
            value: string;
            label: components["schemas"]["LocalText"];
            /** @description Picking it clears the others on a multi-choice question ("None of these") */
            exclusive?: boolean;
        };
        Question: {
            key: string;
            block: string;
            type: components["schemas"]["QuestionType"];
            text: components["schemas"]["LocalText"];
            help?: components["schemas"]["LocalText"];
            /** @description Only SINGLE and MULTI have options (at least two) */
            options?: components["schemas"]["Option"][];
            when?: components["schemas"]["Condition"];
            /** @description Bound for MONEY, NUMBER, PERCENT */
            min?: number;
            max?: number;
            /** @description For TEXT, default 500 */
            maxLength?: number;
            /** @description Only for IDENTIFIER, which of EGN, LNCH, EIK are accepted (all three when absent) */
            kinds?: string[];
            placeholder?: components["schemas"]["LocalText"];
            guide?: components["schemas"]["LocalText"];
            /**
             * @description V35: the pack marks the answer as a category of personal data with its own rule. `health`: special-category
             *     data (Art. 9 GDPR) that filing-service stores and uses only with the person's `health_data` consent, and before
             *     which the client asks for it (V13, behind the flag `consent.health_data`). Absent: an ordinary answer. A client
             *     treats a value it does not know as absent.
             * @example health
             */
            dataCategory?: string;
            /**
             * @description V35, with `dataCategory`: the answers that say "none" and hold no data of the category (option values, or
             *     numbers as strings); a person who declines the consent answers the first. Absent: every answer is data of the
             *     category.
             */
            noneValues?: string[];
        };
        Outcome: {
            key: string;
            when?: components["schemas"]["Condition"];
            needsReturn: boolean;
            /**
             * @description `noReturn`, `notCovered` or `handoff` today (closed set in tax-engine.yaml, open here so a newer server may
             *     send another). Why the interview stops here; the client draws one stop screen per reason (UI 4, screens 9 to 12).
             *     `noReturn`: the person need not file (then `needsReturn` is false). `notCovered`: the situation is
             *     outside what the product supports. `handoff`: supported only with an accountant. The loader refuses
             *     any other value, and a `noReturn` with `needsReturn: true` or another reason with `needsReturn: false`.
             *     A client that meets a value it does not know shows the generic stop screen.
             */
            reason: string;
            title: components["schemas"]["LocalText"];
            text: components["schemas"]["LocalText"];
            /** @description The rule is marked [verify]; the app adds the not-legal-advice line. */
            verify?: boolean;
        };
        Progress: {
            answered: number;
            total: number;
        };
        BlockState: {
            key: string;
            title: components["schemas"]["LocalText"];
            /** @enum {string} */
            state: "done" | "current" | "todo";
            guide?: components["schemas"]["LocalText"];
        };
        InterviewStep: {
            /** @description The next question, or null when the interview is complete */
            question: components["schemas"]["Question"] | null;
            done: boolean;
            /** @description Key of the last applicable, answered question before `question` (Back target) */
            previous: string | null;
            progress: components["schemas"]["Progress"];
            blocks: components["schemas"]["BlockState"][];
            /** @description Stored answers that no longer apply because an earlier answer changed (keys the pack no longer declares are not listed) */
            obsolete: string[];
            packVersion: string;
            /** @description SHA-256 of the rule pack files, as in the computation */
            packChecksum: string;
            /** @description Question format version (1). A client that supports less shows "update the app". */
            schemaVersion: number;
            blockStart: boolean;
            /** @description Only with `view=block` while a question is shown; omitted otherwise (never null) */
            page?: components["schemas"]["BlockPage"];
            /** @description End-of-interview screen. Null while a question is shown. Serialized as null, not omitted. */
            outcome?: components["schemas"]["Outcome"] | null;
            /**
             * @description Only with `outcome`: key of the question that decided it, the last answered question (in pack order)
             *     that the outcome's `when` reads. "Change my answer" goes back to it (`?at=<key>`). Omitted without an outcome.
             */
            outcomeQuestion?: string;
        };
        /** @description Every applicable question of one block, in pack order. filing-service adds `values` to the engine's page. */
        BlockPage: {
            block: string;
            questions: components["schemas"]["Question"][];
            /** @description Added by filing-service, not by tax-engine. Stored answers of the page's questions by key; keys without an answer are absent. */
            values: components["schemas"]["AnswerMap"];
        };
        PutDetailsRequest: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            /** @description ЕГН or ЛНЧ; the masked value from a GET keeps the stored one */
            egn?: string | null;
            /** @description Bulgarian IBAN */
            iban?: string | null;
            address?: string | null;
            phone?: string | null;
            email?: string | null;
            /** @description Computation inputs by key; counts as integers, amounts as decimal strings or numbers */
            details?: {
                [key: string]: string | number;
            };
            /** @enum {string|null} */
            taxResidence?: "BG" | "EU_EEA" | null;
            children?: components["schemas"]["Child"][] | null;
            spouse?: components["schemas"]["Spouse"] | null;
            repairedHome?: components["schemas"]["HomeAddress"] | null;
        };
        /**
         * @description The spouse for the young-family relief (чл. 22а), Appendix 10 Part V т. 3 and т. 6 (DX12b). The personal number is
         *     masked when shown unless revealed. Whether the spouse claims the relief is the answer L7B, not a field here.
         */
        Spouse: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            /** @description ЕГН or ЛНЧ */
            personalId?: string | null;
            /**
             * @description Who signed the mortgage contract (т. 3)
             * @enum {string|null}
             */
            loanSignedBy?: "self" | "spouse" | "both" | null;
        };
        /** @description The address of the repaired home (чл. 22е), Appendix 10 Part VIII т. 3.1 to 3.5 (DX12b); one per return. */
        HomeAddress: {
            /** @description Област (т. 3.1) */
            region?: string | null;
            /** @description Община (т. 3.2) */
            municipality?: string | null;
            /** @description Town or village (т. 3.3) */
            settlement?: string | null;
            postcode?: string | null;
            /** @description Street, number, block, entrance, flat (т. 3.5) */
            street?: string | null;
        };
        /** @description One child of forms 2005 and 2006 (Part II т. 1 to 7). Personal numbers are masked when shown unless revealed. */
        Child: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            /** @description ЕГН or ЛНЧ */
            personalId?: string | null;
            /** Format: date */
            birthDate?: string | null;
            /** @enum {string|null} */
            residence?: "BG" | "EU_EEA" | null;
            /**
             * @description The declarant's role on 31 December, form Part II т. 1 to 6
             * @enum {string|null}
             */
            role?: "parent" | "foster_parent" | "guardian" | "relative_family" | "parent_after_divorce" | "parent_unmarried" | null;
            /** @description Statement т. 6.8 */
            notInStateCare?: boolean | null;
            /** @description 50% or more disability; the child is on form 2006 too */
            disabled?: boolean | null;
            disabilityDecision?: {
                number?: string | null;
                /** Format: date */
                date?: string | null;
                /** Format: date */
                validUntil?: string | null;
            } | null;
            otherParent?: {
                firstName?: string | null;
                middleName?: string | null;
                lastName?: string | null;
                personalId?: string | null;
            } | null;
        };
        DetailsFields: {
            firstName?: string | null;
            middleName?: string | null;
            lastName?: string | null;
            egn?: string | null;
            iban?: string | null;
            address?: string | null;
            phone?: string | null;
            email?: string | null;
            /** @description Keys as in PutDetailsRequest; every value is text ("2", "150.50") */
            details: {
                [key: string]: string;
            };
            taxResidence?: string | null;
            /** @description The children of forms 2005 and 2006; personal numbers masked like `egn` unless revealed */
            children?: components["schemas"]["Child"][];
            /** @description The spouse of Appendix 10 Part V; the personal number masked like `egn` unless revealed */
            spouse?: components["schemas"]["Spouse"] | null;
            repairedHome?: components["schemas"]["HomeAddress"] | null;
        };
        DetailsResponse: {
            case: components["schemas"]["Case"];
            /** @description What is saved; the personal number is masked unless revealed */
            stored: components["schemas"]["DetailsFields"];
            /** @description From confirmed documents, only while nothing is stored */
            suggested?: components["schemas"]["DetailsFields"] | null;
            /** @description The questionnaire answers (S3, L2) that say whether children are expected, added by the BFF; null when they could not be read */
            answers?: components["schemas"]["AnswerMap"] | null;
        };
        InterviewResponse: {
            case: components["schemas"]["Case"];
            /**
             * @description tax-engine `InterviewStep` unchanged (the same schema in tax-engine.yaml), rules in contracts/questions/README.md.
             *     At the end of an interview `step.outcome` carries `reason` (`noReturn`, `notCovered`, `handoff`) and
             *     `step.outcomeQuestion` names the question that decided it; the BFF passes both through untouched.
             */
            step: components["schemas"]["InterviewStep"];
            /** @description Stored answer of the question being revisited, else null */
            currentValue: components["schemas"]["AnswerValue"] | null;
            /** @description All stored answers by question key */
            answers: components["schemas"]["AnswerMap"];
        };
        RequiredDocument: {
            docType: string;
            required: boolean;
            count?: number | null;
            title: components["schemas"]["LocalText"];
            help?: components["schemas"]["LocalText"];
            because: string[];
            /** @description More than `count` may be added (employers, sold properties, donations) */
            repeatable?: boolean;
            labelField?: string;
        };
        /** @enum {string} */
        DocumentStatus: "awaiting_upload" | "uploaded" | "queued" | "reading" | "done" | "needs_review" | "unknown" | "failed" | "rejected";
        DocumentPlacement: {
            /** Format: uuid */
            documentId: string;
            /** @description The type the document is kept under now */
            docType: string;
            /** @description The type the scanner read; absent when it recognised none */
            readType?: string;
        };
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
         * @description document-service `Document` (document.yaml), with the extra keys the page merge adds for this case.
         *     Fields only when `status` is `done` or `needs_review`.
         */
        Document: {
            /** Format: uuid */
            documentId: string;
            caseId?: string;
            taxYear?: number;
            country?: components["schemas"]["Country"];
            status: components["schemas"]["DocumentStatus"];
            docType?: string | null;
            typeHint?: string | null;
            pageCount?: number | null;
            failureReason?: string | null;
            /** Format: date-time */
            createdAt?: string;
            /** Format: date-time */
            updatedAt?: string;
            attempts?: number;
            layout?: string | null;
            fields?: components["schemas"]["Field"][];
            missingRequired?: string[];
            checks?: components["schemas"]["Check"][];
            /**
             * @description Only in the page list
             * @enum {string}
             */
            source?: "SCANNED" | "TYPED";
            /**
             * @description Only in the page list
             * @enum {string}
             */
            proposalStatus?: "proposed" | "confirmed" | "failed";
            /** @description Scanned and confirmed; only in the page list */
            confirmed?: boolean;
            /** @description Typed by hand; only in the page list */
            typed?: boolean;
            /** @description Short name from the type's labelField (an employer or recipient name), when filled in; only in the page list (J08) */
            label?: string;
            /** @description TX21: the type the person put the document under, whatever was read (`docType`); only in the page list, absent until they decided and once its values are stored */
            placedType?: string;
            /** @description TX21: true when the year's rule pack has no such type, so the return takes nothing from the document; only in the page list */
            outsideReturn?: boolean;
            /** @description The proposal's warnings (e.g. year_mismatch); only in the page list, only when there are any */
            warnings?: components["schemas"]["Warning"][];
        };
        /**
         * @description One warning on a proposal. Today one kind, `year_mismatch` with `documentYear` and `caseYear`
         *     (filing-service `Proposals.warningsFor`); a reader ignores a code it does not know.
         */
        Warning: {
            /** @example year_mismatch */
            code: string;
            documentYear?: number;
            caseYear?: number;
        } & {
            [key: string]: unknown;
        };
        /**
         * @description Today one kind: `{"code":"year_mismatch","documentYear":2022,"caseYear":2026}` when the document's
         *     tax year differs from the case's. Empty for `TYPED`.
         */
        Warnings: components["schemas"]["Warning"][];
        /** @description The outcome of one template check on a field (document-service `checks.run_checks`; skipped checks leave no entry) */
        FieldCheck: {
            name: string;
            /** @enum {string} */
            status: "passed" | "failed";
        };
        /**
         * @description A value typed or confirmed for one field, by the field's type: text (text, money as a decimal string, date,
         *     year, eik, egn, iban, choice), a boolean (checkbox) or an integer (year). Null or blank means "nothing typed"
         *     for an optional field.
         */
        FieldInput: string | boolean | number | null;
        /** @description Field key (A-Z a-z 0-9 _ . -, up to 60) to the value */
        FieldInputMap: {
            [key: string]: components["schemas"]["FieldInput"];
        };
        /** @description A stored field value in its stored form (checkbox a boolean, everything else text; money as decimal text) */
        StoredFieldValue: string | boolean;
        /** @description Stored values by field key */
        StoredValueMap: {
            [key: string]: components["schemas"]["StoredFieldValue"];
        };
        DocumentFieldOption: {
            value: string;
            label: components["schemas"]["LocalText"];
        };
        DocumentField: {
            key: string;
            label: components["schemas"]["LocalText"];
            /** @enum {string} */
            type: "text" | "money" | "date" | "year" | "eik" | "egn" | "iban" | "checkbox" | "choice";
            required: boolean;
            /** @description Only for `choice`, the allowed values, each with a label in both languages */
            options?: components["schemas"]["DocumentFieldOption"][];
        };
        DocumentFields: {
            docType: string;
            /** @description True when document-service has a scanner template for this type */
            scanned: boolean;
            fields: components["schemas"]["DocumentField"][];
        };
        /** @description A row of the main form from the stored result (tax-engine `FormRow`, `refs` left out here) */
        FormRow: {
            /** @description Stable code from the year's form.yaml, such as `main.IV.tax_due` */
            code: string;
            formRow?: string | null;
            label: components["schemas"]["LocalText"];
            /** @description A decimal amount with 2 places */
            value: string;
        };
        LinkCase: {
            /** Format: uuid */
            caseId: string;
            taxYear: number;
            country: string;
            currency: string;
            version: number;
            status: string;
            /** Format: date-time */
            preparedAt: string | null;
            /** Format: uuid */
            preparationId: string | null;
            result: null | components["schemas"]["LinkResult"];
            /** @description The main form's rows of the stored result (`code`, `formRow`, `label`, `value`) */
            formRows: components["schemas"]["FormRow"][];
        };
        /** @description Headline values of the stored result, decimal strings; `result` below zero is a refund */
        LinkResult: {
            totalBase?: string | null;
            taxableBase?: string | null;
            taxDue?: string | null;
            withheld?: string | null;
            credits?: string | null;
            advancePaid?: string | null;
            result?: string | null;
        };
        DocumentText: {
            /** Format: uuid */
            documentId: string;
            /** @description Version of this shape */
            version: number;
            /** @enum {string} */
            source: "ocr" | "text_layer";
            /** @description Every line read, page by page, top to bottom */
            lines: components["schemas"]["TextLine"][];
            /** @description The values recognised in the lines, in reading order */
            found: components["schemas"]["FoundValue"][];
        };
        TextLine: {
            /** @description Zero-based */
            page: number;
            text: string;
            confidence: number;
            /** @description x0, y0, x1, y1 relative to the page image (0 to 1) */
            bbox: number[];
        };
        FoundValue: {
            /** @description `amount`, `date`, `iban`, or an identifier type of the country (`egn`, `eik`, `personal_id`) */
            kind: string;
            /** @description Normalised: an amount as decimal text, a date as YYYY-MM-DD */
            value: string;
            /** @description The words left of the value or right above it; empty when there are none */
            label: string;
            confidence: number;
            page: number;
            bbox: number[] | null;
        };
        DocumentValues: {
            /** Format: uuid */
            documentId: string;
            docType: string;
            /** @enum {string} */
            source: "SCANNED" | "TYPED";
            /** @description Stored values by field key, in the stored form (money as decimal text) */
            values: components["schemas"]["StoredValueMap"];
        };
        CaseDocument: {
            /** Format: uuid */
            documentId: string;
            docType?: string;
            /** @enum {string} */
            source: "SCANNED" | "TYPED";
            /** @enum {string} */
            status: "proposed" | "confirmed" | "failed";
            warnings: components["schemas"]["Warnings"];
            /**
             * Format: date-time
             * @description When the entry last changed
             */
            at: string;
            /**
             * @description A short name for the document, the stored value of its type's `labelField` ("Acme Ltd"). The only
             *     field value the list carries; absent when the type has none or it is not filled in (J08).
             */
            label?: string;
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
            checks?: components["schemas"]["FieldCheck"][];
            /**
             * @description Present only on a field read from a barcode or QR code (flag `document.barcodes`, K09); absent on text-layer and OCR fields. Key `barcode.<kind>.<field>`.
             * @enum {string}
             */
            source?: "barcode";
        };
        /** @description One template check over the extracted fields (document-service `CheckOutcome.to_dict`) */
        Check: {
            name: string;
            /** @enum {string} */
            status: "passed" | "failed" | "skipped";
            /** @description Keys of the fields the check reads */
            fields: string[];
            /** @enum {string} */
            on_fail: "flag" | "reject";
            /** @description The left side as a decimal, when the check ran */
            left?: string | null;
            right?: string | null;
            /** @description Why it was skipped; empty otherwise */
            message: string;
        };
        DocumentsPage: {
            required: components["schemas"]["RequiredDocument"][];
            documents: components["schemas"]["Document"][];
            /** @description One of the two services did not answer; the other half is shown */
            partial?: boolean;
        };
        CreateDocument: {
            /** @description Sent to document-service as `typeHint` */
            docTypeHint?: string;
            /** @enum {string} */
            contentType: "application/pdf" | "image/jpeg" | "image/png";
            size: number;
            filename: string;
        };
        UploadTicket: {
            /** Format: uuid */
            documentId: string;
            /**
             * Format: uri
             * @description Pre-signed PUT URL to the object store
             */
            uploadUrl: string;
            /** @constant */
            method: "PUT";
            /** @description Headers the PUT must send exactly */
            headers: {
                [key: string]: string;
            };
            /** @constant */
            expiresInSeconds: 600;
        };
        /** @description filing-service `Proposal` (filing.yaml), unchanged */
        Proposal: {
            /** Format: uuid */
            documentId: string;
            /** @enum {string} */
            status: "pending" | "confirmed" | "discarded" | "failed";
            docType: string;
            reason?: string;
            /** Format: date-time */
            receivedAt?: string;
            fields: {
                key: string;
                label: components["schemas"]["LocalText"];
                /** @description text, money, percent, number, date, year, eik, egn, iban, checkbox or choice; anything else is a text input */
                type: string;
                required: boolean;
                /** @description Only for `choice`, the allowed values */
                options?: components["schemas"]["DocumentFieldOption"][];
                value?: string | boolean;
                confidence: number;
                page?: number;
                bbox?: number[];
                checks?: components["schemas"]["FieldCheck"][];
            }[];
            warnings: components["schemas"]["Warnings"];
        };
        BrokerImport: {
            /** @constant */
            layout: "neutral_csv_v1";
            /** @constant */
            docType: "broker_statement";
            count: number;
            /** @description Documents new with this import (0 for a file imported before) */
            created: number;
            documents: {
                /** Format: uuid */
                documentId: string;
                row: number;
            }[];
        };
        BrokerCsvIssue: {
            /** @description The file line (1 is the header, 0 the whole file) */
            row: number;
            /** @description The column name, or empty */
            column: string;
            code: string;
        };
        BrokerCsvInvalidProblem: components["schemas"]["Problem"] & {
            /** @constant */
            code?: "broker_csv_invalid";
            issues: components["schemas"]["BrokerCsvIssue"][];
        };
        ConfirmManyResult: {
            case: components["schemas"]["Case"];
            confirmed: string[];
            alreadyConfirmed: string[];
            waiting: string[];
            refused: {
                /** Format: uuid */
                documentId: string;
                code: string;
                field?: string;
            }[];
        };
        Items: {
            case: components["schemas"]["Case"];
            /** Format: uuid */
            documentId: string;
            docType: string;
            /** @description The document id, or `typed` */
            source: string;
            items: {
                key: string;
                value?: unknown;
            }[];
        };
        FlagRule: {
            everyone: boolean;
            percentage: number | null;
            allowList: string[];
            roles: string[];
            variant: string | null;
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
        AdminFlagList: {
            environment: string;
            flags: {
                flag: components["schemas"]["FlagState"];
                effective: components["schemas"]["FlagValue"];
                updatedBy?: string | null;
                /** Format: date-time */
                updatedAt?: string | null;
            }[];
        };
        FlagChange: {
            id: number;
            changedBy: string;
            /** Format: date-time */
            changedAt: string;
            oldRule?: components["schemas"]["FlagRule"] | null;
            newRule?: components["schemas"]["FlagRule"] | null;
        };
        AdminUser: {
            /** Format: uuid */
            id: string;
            email: string;
            /** @enum {string} */
            status: "active" | "unverified" | "locked" | "deletion_requested";
            roles: ("TAX_USER" | "ACCOUNTANT" | "SUPPORT" | "ADMIN" | "ANALYST")[];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            lastSignInAt: string | null;
            mfaEnabled: boolean;
            /** @description identity-service's sign-in methods of the account (GS12), passed through; never a Google subject id */
            signInMethods?: ("password" | "google")[];
        };
        /**
         * @description draft: not served; open: served, new cases; closed: served for existing cases and reprints; retired: final
         * @enum {string}
         */
        AdminPackStatus: "draft" | "open" | "closed" | "retired";
        AdminRegisteredPack: {
            /** Format: uuid */
            id: string;
            country: string;
            taxYear: number;
            packVersion: string;
            checksum: string;
            status: components["schemas"]["AdminPackStatus"];
            effectiveStatus: components["schemas"]["AdminPackStatus"];
            served: boolean;
            /** @enum {string} */
            source: "image" | "bundle";
            /** Format: date-time */
            opensAt: string | null;
            /** Format: date-time */
            closesAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            statusChangedAt: string;
            publishedBy: string | null;
            /** Format: date-time */
            publishedAt: string | null;
            approvedBy: string | null;
            /** Format: date-time */
            approvedAt: string | null;
        };
        AdminPackChange: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            packId: string;
            country: string;
            taxYear: number;
            packVersion: string;
            /** @enum {string} */
            kind: "publish" | "status";
            fromStatus: components["schemas"]["AdminPackStatus"];
            toStatus: components["schemas"]["AdminPackStatus"];
            /** Format: date-time */
            opensAt: string | null;
            /** Format: date-time */
            closesAt: string | null;
            requestedBy: string;
            /** Format: date-time */
            requestedAt: string;
            /** @enum {string} */
            state: "pending" | "approved" | "rejected";
            decidedBy: string | null;
            /** Format: date-time */
            decidedAt: string | null;
        };
        AdminReleasedVersion: {
            country: string;
            taxYear: number;
            packVersion: string;
            checksum: string;
        };
        AdminPackRegistry: {
            packs: components["schemas"]["AdminRegisteredPack"][];
            changes: components["schemas"]["AdminPackChange"][];
            released: components["schemas"]["AdminReleasedVersion"][];
        };
        AdminPublishReleasedRequest: {
            country: string;
            taxYear: number;
            packVersion: string;
            /** Format: date-time */
            opensAt?: string | null;
            /** Format: date-time */
            closesAt?: string | null;
        };
        AdminPublishUploadRequest: {
            /** @description Zip of the pack files, base64 */
            bundle: string;
            /** Format: date-time */
            opensAt?: string | null;
            /** Format: date-time */
            closesAt?: string | null;
        };
        AdminPackStatusRequest: {
            status: components["schemas"]["AdminPackStatus"];
            /** Format: date-time */
            opensAt?: string | null;
            /** Format: date-time */
            closesAt?: string | null;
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
            /** @description The HTML mail; shown in a sandboxed frame */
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
        AdminAuditPage: {
            items: components["schemas"]["AdminAuditEntry"][];
            nextCursor: string | null;
        };
        AdminAuditEntry: {
            /** Format: uuid */
            decisionId: string;
            /** Format: date-time */
            time: string;
            actor: {
                relationship: string | null;
                /** @description The staff role (ADMIN, SUPPORT, ANALYST) */
                bundle: string | null;
                /** @description Opaque staff id (token `act.sub`, else `sub`) */
                id: string;
            };
            service: string;
            permission: string;
            resourceType: string;
            /** @enum {string} */
            result: "allow" | "deny";
            /** Format: uuid */
            clientId?: string | null;
        };
        /** @description billing-service's `StaffPlanPurchasePage` as it is (V40) */
        AdminPlanPurchasePage: {
            items: components["schemas"]["AdminPlanPurchase"][];
            nextCursor: string | null;
        };
        /** @description A paid plan purchase as staff see it (V40); ids, amounts, dates and statuses only */
        AdminPlanPurchase: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            accountId: string;
            planKey: string;
            price: components["schemas"]["PlanMoney"];
            /** @description `active` or `withdrawn` (an open enum) */
            status: string;
            /** Format: date-time */
            concludedAt: string;
            /** Format: date-time */
            withdrawnAt?: string;
            refund?: components["schemas"]["PlanMoney"];
            /** @description `owed`, `paid` or `failed` (an open enum) */
            refundStatus?: string;
            /** Format: date-time */
            refundPaidAt?: string;
            refundReference?: string;
        };
        AdminRefundPaymentInput: {
            /**
             * @description The bank's or provider's reference of the payment back (no free text)
             * @example TRF-2027-0001
             */
            reference: string;
        };
        SystemVersions: {
            /** @example prod */
            environment: string;
            /** @description True when reachable services run different builds */
            drift: boolean;
            services: {
                /** @example filing-service */
                service: string;
                /** @enum {string} */
                status: "up" | "unreachable";
                /** @description Empty when unreachable */
                version: string;
                /** @description Empty when unreachable */
                commit: string;
                /** @description Empty when unreachable */
                builtAt: string;
                drift: boolean;
            }[];
        };
        UsageSummary: {
            /** @description Keys today, 7d, 30d; each maps metric name to count */
            periods: {
                [key: string]: {
                    [key: string]: number;
                };
            };
            /** @description Passed on from admin-service unchanged; missing only from an admin-service older than OP03. */
            analytics?: components["schemas"]["UsageAnalytics"];
        };
        PageViewRequest: {
            /**
             * @description A route template such as `/cases/[id]`; never a real address, id, query string or fragment
             * @example /
             * @example /cases/[id]
             * @example /firm/clients/[id]/documents
             */
            route: string;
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
        /** @description Refused by the permission check (`code` a deny reason) or a missing CSRF token (`csrf_token_invalid`) */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["DenyProblem"];
            };
        };
        /** @description `client_update_required`: the app is older than the minimum for its platform (`X-Client-Version`, `X-Client-Platform`); update it */
        ClientUpdateRequired: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Error (problem details with a stable `code` and `requestId`) */
        Problem: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `case_changed`: someone else changed this return; reload the step */
        CaseChanged: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `session_refresh_busy`: the session is alive but its access token could not be renewed right now (another replica is renewing it, or identity-service is unavailable); the session is kept, retry shortly */
        SessionRefreshBusy: {
            headers: {
                /** @description Seconds */
                "Retry-After"?: number;
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        /** @description A client-made UUID, passed on to the service so a retry registers nothing new */
        OptionalIdempotencyKey: string;
        /**
         * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
         *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
         */
        CsrfToken: string;
        /** @description `block` adds `step.page` (every applicable question of the current question's block, with the stored answer of each in `page.values`) for clients that show a block per page. Any other value is ignored. */
        View: "block";
        /**
         * @description The app's semantic version. Older than the platform's minimum is 426 `client_update_required`.
         *     Absent or not a semantic version: not checked. Applies to every `/api/v1` route except
         *     health, flags and version.
         */
        ClientVersion: string;
        /** @description `ios`, `android` or `web`; selects the minimum version. Anything else: not checked. */
        ClientPlatform: "ios" | "android" | "web";
        /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
        IfMatch: string;
        /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
        CaseId: string;
        DocumentId: string;
        Environment: "dev" | "staging" | "prod";
        /** @description Flag key, `area.name` */
        FlagKey: string;
        UserId: string;
        /** @description First calendar day (inclusive), `YYYY-MM-DD` */
        From: string;
        /** @description Last calendar day (inclusive); the range is at most 366 days */
        To: string;
        /** @description Limits metrics that have a tax year to it */
        TaxYear: number;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    health: {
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
                content: {
                    "application/json": {
                        /** @constant */
                        status: "UP";
                    };
                };
            };
            404: components["responses"]["Problem"];
        };
    };
    deepHealth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Up, database included */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status: "UP";
                    };
                };
            };
            429: components["responses"]["Problem"];
            /** @description A dependency is down */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status: "DOWN";
                    };
                };
            };
        };
    };
    getFlags: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Flag values and the snapshot revision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientFlags"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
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
            502: components["responses"]["Problem"];
        };
    };
    getLegalDocument: {
        parameters: {
            query?: {
                lang?: "bg" | "en";
            };
            header?: {
                "If-None-Match"?: string;
            };
            path: {
                document: "terms" | "privacy" | "cookies" | "accountant-terms" | "data-processing-addendum";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The document */
            200: {
                headers: {
                    ETag?: string;
                    /** @description `public, max-age=300, must-revalidate` */
                    "Cache-Control"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LegalDocument"];
                };
            };
            /** @description Not modified */
            304: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    estimate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EstimateRequest"];
            };
        };
        responses: {
            /** @description The estimate */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EstimateResponse"];
                };
            };
            /** @description `validation_failed` here, or an engine refusal such as `invalid_amount` or `tax_year_required` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `year_not_supported` (no rule pack for the year) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `rate_limited` */
            429: {
                headers: {
                    /** @description Seconds until the next window */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
        };
    };
    recordPageView: {
        parameters: {
            query?: never;
            header?: {
                /** @description `1` turns sending off for this request */
                DNT?: string;
                /** @description `1` (Global Privacy Control) turns sending off for this request */
                "Sec-GPC"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PageViewRequest"];
            };
        };
        responses: {
            /** @description Accepted: counted, or nothing sent because it is off, not configured or not wanted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description `validation_failed`: not a route template, or another field than `route` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `rate_limited` */
            429: {
                headers: {
                    /** @description Seconds until the next window */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getHome: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The home view */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HomeView"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    login: {
        parameters: {
            query?: {
                /** @description V42: after sign-in return to `/account?confirmation=<id>`, the stored confirmation of a plan purchase; anything but a UUID is ignored */
                confirmation?: string;
                /** @description The app's language, passed on to the authorize request as OIDC `ui_locales` so the sign-in page opens in it. A value other than `bg` or `en` is left out (the sign-in page then follows Accept-Language). */
                ui_locales?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Redirect to the authorize endpoint */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Problem"];
        };
    };
    loginCallback: {
        parameters: {
            query: {
                code: string;
                state: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signed in; redirect to the web app. Sets the session cookie. */
            302: {
                headers: {
                    "Set-Cookie"?: string;
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description `login_state_invalid` (missing, mismatched or used state) or `login_failed` (code exchange failed) */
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
    logout: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signed out; the cookie is cleared */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    register: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegisterRequest"];
            };
        };
        responses: {
            /** @description Verification link sent */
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
            /** @description `validation_failed`, `weak_password` or `terms_not_accepted` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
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
                "application/json": {
                    code: string;
                    /** Format: email */
                    email: string;
                    password: string;
                    acceptTerms: boolean;
                };
            };
        };
        responses: {
            /** @description The account exists; sign in */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status: "claimed";
                    };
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
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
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
            /** @description Verified */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description `validation_failed` or `invalid_or_expired_link` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
        };
    };
    requestPasswordReset: {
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
            /** @description `validation_failed`: not an e-mail address */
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
            /** @description `validation_failed`, `invalid_token` (unknown, used or expired link) or `weak_password` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
        };
    };
    getMe: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description The app's semantic version. Older than the platform's minimum is 426 `client_update_required`.
                 *     Absent or not a semantic version: not checked. Applies to every `/api/v1` route except
                 *     health, flags and version.
                 */
                "X-Client-Version"?: components["parameters"]["ClientVersion"];
                /** @description `ios`, `android` or `web`; selects the minimum version. Anything else: not checked. */
                "X-Client-Platform"?: components["parameters"]["ClientPlatform"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Me"];
                };
            };
            401: components["responses"]["Problem"];
            426: components["responses"]["ClientUpdateRequired"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getBootstrap: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description The app's semantic version. Older than the platform's minimum is 426 `client_update_required`.
                 *     Absent or not a semantic version: not checked. Applies to every `/api/v1` route except
                 *     health, flags and version.
                 */
                "X-Client-Version"?: components["parameters"]["ClientVersion"];
                /** @description `ios`, `android` or `web`; selects the minimum version. Anything else: not checked. */
                "X-Client-Platform"?: components["parameters"]["ClientPlatform"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The parts, each ok, none or unavailable */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Bootstrap"];
                };
            };
            401: components["responses"]["Problem"];
            426: components["responses"]["ClientUpdateRequired"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    listJurisdictions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The jurisdictions */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Jurisdictions"];
                };
            };
            401: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            /** @description `engine_unavailable`: the pack registry could not be read */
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
    getJurisdictionUi: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                country: string;
                year: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The wording */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PackUi"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    getObligationQuestions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                country: string;
                year: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The questions, in the order to ask */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObligationQuestions"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            /** @description `jurisdiction_not_open`: the pack is not open for this person */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    getPersonObligations: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                country: string;
                year: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "asOf": "2027-01-10",
                 *       "answers": {
                 *         "resident": "yes",
                 *         "work": [
                 *           "employed"
                 *         ],
                 *         "employer_settled": "all",
                 *         "relief_missed": "no"
                 *       }
                 *     }
                 */
                "application/json": components["schemas"]["PersonObligationsRequest"];
            };
        };
        responses: {
            /** @description The obligations, the next date first, those without a date last */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PersonObligations"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            /** @description `jurisdiction_not_open`: the pack is not open for this person */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    getAdvanceTaxLayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                country: string;
                year: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The kinds of income and the quarters */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdvanceTaxLayout"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            /** @description `jurisdiction_not_open`: the pack is not open for this person */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    computeAdvanceTax: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                country: string;
                year: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "quarters": [
                 *         {
                 *           "quarter": 1,
                 *           "incomes": [
                 *             {
                 *               "kind": "306",
                 *               "amount": "3000.00"
                 *             }
                 *           ],
                 *           "contributions": "600.00"
                 *         }
                 *       ]
                 *     }
                 */
                "application/json": components["schemas"]["AdvanceTaxInput"];
            };
        };
        responses: {
            /** @description The computed quarters */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdvanceTaxResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            /** @description `jurisdiction_not_open`: the pack is not open for this person */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    listDocumentTypes: {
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    listCases: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cases */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"][];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    createCase: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["CreateCaseRequest"];
            };
        };
        responses: {
            /** @description The case */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            /** @description `validation_failed` (year outside 2020-2100, country not two letters), `tax_year_not_supported` or `jurisdiction_not_supported` (CY09) */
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
            404: components["responses"]["Problem"];
            /** @description `jurisdiction_not_open`: the year is closed for new cases, or nothing is open (CY09) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            /** @description `engine_unavailable` (the pack registry could not be read, try again) or the session refresh is busy */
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
    getCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The case */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    deleteCase: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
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
            404: components["responses"]["Problem"];
            /** @description `case_not_deletable`, `case_held_by_workspace` or `case_changed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            /** @description `audit_unavailable`: nothing was deleted (or `session_refresh_busy`) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            504: components["responses"]["Problem"];
        };
    };
    getInterview: {
        parameters: {
            query?: {
                /** @description Question key to revisit (Back). A value that is not a plausible key is dropped, not an error. */
                at?: string;
                /** @description `block` adds `step.page` (every applicable question of the current question's block, with the stored answer of each in `page.values`) for clients that show a block per page. Any other value is ignored. */
                view?: components["parameters"]["View"];
            };
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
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
                    "application/json": components["schemas"]["InterviewResponse"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    putAnswer: {
        parameters: {
            query?: {
                /** @description `block` adds `step.page` (every applicable question of the current question's block, with the stored answer of each in `page.values`) for clients that show a block per page. Any other value is ignored. */
                view?: components["parameters"]["View"];
            };
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                key: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The answer; JSON type follows the question type (money as decimal string) */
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
                    "application/json": components["schemas"]["InterviewResponse"];
                };
            };
            /**
             * @description `validation_failed` (body shape), or the refusal code from tax-engine through filing-service
             *     (`unknown_question`, `required`, `not_an_option`, `too_large`, `not_a_date`, ...). The client keeps the
             *     user on the question and maps the code to text.
             */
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
            404: components["responses"]["Problem"];
            409: components["responses"]["CaseChanged"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getDocumentsPage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Required documents and the documents of the case */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentsPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    createDocument: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateDocument"];
            };
        };
        responses: {
            /** @description Upload ticket (valid 10 minutes) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UploadTicket"];
                };
            };
            /** @description `validation_failed`, or document-service's `unsupported_content_type` (also a file name of another or an active type, P08) / `file_too_large` */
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
            404: components["responses"]["Problem"];
            /** @description `file_too_large`: the declared size is past 20 MB; refused by the BFF before any upstream call (P08) */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getRequiredDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description tax-engine's `RequiredDocument` list (see tax-engine.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: components["schemas"]["RequiredDocument"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getDocument: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The document (see document.yaml `Document`) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Document"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    deleteDocument: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The values were removed; the case with its new version (filing.yaml `Case`) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            /** @description Deleted (nothing was stored in filing-service) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_changed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    completeUpload: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Queued, or already past that */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        documentId: string;
                        status: components["schemas"]["DocumentStatus"];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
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
            /** @description `file_too_large`: the stored object is past 20 MB; rejected unread and deleted (P08) */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description The object was rejected and deleted: `size_mismatch`, `unsupported_file_type`, `unreadable_file`, `too_many_pages`, `malware_detected`, `polyglot_file`, `active_content` (P08; a stored object past the limit is 413 `file_too_large`; document-service's 503 `malware_scan_unavailable` arrives as 502 `upstream_error`: call complete again) */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getPageImage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
                file: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description PNG */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/png": string;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            /** @description `page_not_found` (name not `<n>.png`) or the service's `document_not_found` / `page_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getProposal: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description filing-service `Proposal` (see filing.yaml) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Proposal"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    confirmProposal: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Field key (A-Z a-z 0-9 _ . -, up to 60) to the confirmed value */
                    fields: components["schemas"]["FieldInputMap"];
                };
            };
        };
        responses: {
            /** @description Stored items and the case with its new version */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Items"];
                };
            };
            /** @description `validation_failed`, or a field problem from filing-service (`invalid_money`, `invalid_iban`, `required`, ...; `detail` is the field key) */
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
            404: components["responses"]["Problem"];
            /** @description `proposal_already_confirmed`, `proposal_not_confirmable` or `case_changed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    importBrokerCsv: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "text/csv": string;
            };
        };
        responses: {
            /** @description One document per row (`Cache-Control no-store`) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BrokerImport"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            413: components["responses"]["Problem"];
            415: components["responses"]["Problem"];
            /** @description `broker_csv_invalid`: the file is refused as a whole */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["BrokerCsvInvalidProblem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    brokerCsvTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The template, `Content-Disposition attachment` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
                };
            };
            502: components["responses"]["Problem"];
        };
    };
    confirmManyProposals: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    documentIds: string[];
                };
            };
        };
        responses: {
            /** @description What was confirmed and what was left */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConfirmManyResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_changed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getDocumentFields: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                docType: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description tax-engine `DocumentFields`, relayed by filing-service */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentFields"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            /** @description `document_type_unknown` (also for a malformed type or case id) or `case_not_found` */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getDocumentValues: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The stored values (filing.yaml `DocumentValues`) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentValues"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getDocumentText: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The recognised text (document.yaml `DocumentText`) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentText"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    enterDocumentManually: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    docType: string;
                    fields: components["schemas"]["FieldInputMap"];
                };
            };
        };
        responses: {
            /** @description Stored items and the case with its new version */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Items"];
                };
            };
            /** @description `validation_failed` or a field problem from filing-service */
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
            404: components["responses"]["Problem"];
            /** @description `proposal_already_confirmed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    placeDocument: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                documentId: components["parameters"]["DocumentId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example sb_45_1 */
                    docType: string;
                };
            };
        };
        responses: {
            /** @description Where the document is now */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentPlacement"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `proposal_already_confirmed`: values of this document are in the return; remove it first */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getDetails: {
        parameters: {
            query?: {
                reveal?: "egn";
            };
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The details (`DetailsResponse`, as filing-service sends it) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DetailsResponse"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    putDetails: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PutDetailsRequest"];
            };
        };
        responses: {
            /** @description The saved details and the case */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DetailsResponse"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["CaseChanged"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    getMissing: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing entries in the engine's order, then filing's own */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MissingPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            /** @description `session_refresh_busy` (the session is kept, retry shortly) or the service is unavailable */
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
    getReview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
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
                    "application/json": components["schemas"]["Review"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            /** @description `session_refresh_busy` (the session is kept, retry shortly) or the service is unavailable */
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
    prepareReturn: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Codes of the WARNING issues the user has read and accepted on the review screen */
                    acknowledged: string[];
                };
            };
        };
        responses: {
            /** @description This version was already prepared; returned unchanged */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PrepareResult"];
                };
            };
            /** @description Prepared (or the existing preparation of this version, 200) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PrepareResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_changed`, `case_not_complete`, `warnings_not_acknowledged`, `illegal_transition` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            422: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    listDocumentRequests: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The requests, newest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentRequestList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    createDocumentRequest: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DocumentRequestCreate"];
            };
        };
        responses: {
            /** @description The request */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    dismissDocumentRequestItem: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                requestId: string;
                itemId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DismissRequestItem"];
            };
        };
        responses: {
            /** @description The request after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DocumentRequest"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    cancelDocumentRequest: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                requestId: string;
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
                    "application/json": components["schemas"]["DocumentRequest"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getCaseHistory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The timeline, oldest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaseTimeline"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    compareCaseVersions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                from: number;
                to: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The differences */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VersionComparison"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    restoreCaseVersion: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RestoreRequest"];
            };
        };
        responses: {
            /** @description The case after the restore */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RestoreResponse"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    markFiled: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The case, now `filed` (same version) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    startCorrection: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The corrective case */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getCorrectionState: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The correction state */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorrectionState"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    sendToClient: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The case, now `awaiting_client_approval` (same version) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_changed`, `case_not_complete`, `illegal_transition` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    approveReturn: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The case, now `approved` (same version) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_changed`, `illegal_transition` (the case is not awaiting approval) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    sendBackReturn: {
        parameters: {
            query?: never;
            header?: {
                /** @description The case `version` the client last saw, e.g. `"7"`. Passed to filing-service; a mismatch is 409 `case_changed`. */
                "If-Match"?: components["parameters"]["IfMatch"];
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /** @description Why the client sends it back */
                    note?: string;
                };
            };
        };
        responses: {
            /** @description The case, now `in_progress`, with the note in `statusNote` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `case_changed`, `illegal_transition` (the case is not awaiting approval) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    downloadPreparedPdf: {
        parameters: {
            query?: {
                inline?: "1";
            };
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
                preparationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description PDF */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/pdf": string;
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminLogin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Redirect to the authorize endpoint */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Problem"];
        };
    };
    adminLoginCallback: {
        parameters: {
            query: {
                code: string;
                state: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Redirect to the admin app (signed in, or with `signin_error`) */
            302: {
                headers: {
                    "Set-Cookie"?: string;
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description `login_state_invalid` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            404: components["responses"]["Problem"];
        };
    };
    adminMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The admin session */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminMe"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminLogout: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signed out; the cookie is cleared */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminListFlags: {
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminUpdateFlag: {
        parameters: {
            query?: {
                environment?: components["parameters"]["Environment"];
            };
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            /** @description `flag_not_found` (or the admin gate's `not_found`) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminFlagHistory: {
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminEvaluateFlag: {
        parameters: {
            query?: {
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
                    "application/json": {
                        key: string;
                        environment: string;
                        value: components["schemas"]["FlagValue"];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminFindUser: {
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminUserSessions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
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
                        sessions: {
                            id: string;
                            /** Format: date-time */
                            createdAt: string;
                            /** Format: date-time */
                            lastSeenAt: string;
                        }[];
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminSetRoles: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["UserId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    roles: string[];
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `cannot_remove_own_admin` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminUserAction: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: components["parameters"]["UserId"];
                action: "lock" | "unlock" | "resend-verification" | "sign-out-everywhere";
            };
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
            404: components["responses"]["Problem"];
            /** @description `cannot_lock_self` or `already_verified` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminListAccountants: {
        parameters: {
            query?: {
                status?: "pending" | "verified" | "rejected" | "suspended";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The profiles, oldest submission first */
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminDecideAccountant: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                userId: string;
                decision: "approve" | "reject" | "suspend";
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    reason?: "registration_not_found" | "identity_mismatch" | "not_an_accountant" | "incomplete" | "misconduct" | "requested_by_user" | "other";
                };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `transition_not_allowed` or `cannot_decide_own_profile` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminRequestBreakGlass: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BreakGlassRequestBody"];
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminMyBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Newest first, at most 50 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["BreakGlassSession"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminPendingBreakGlass: {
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
                    "application/json": {
                        items: components["schemas"]["BreakGlassSession"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminActiveBreakGlass: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The open session */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassOpen"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminOpenBreakGlass: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The open session */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassOpen"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminEndBreakGlass: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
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
            /** @description Already over at identity; the BFF dropped the token */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminDecideBreakGlass: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
                decision: "approve" | "reject";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request after the decision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassSession"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminBreakGlassCases: {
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
            /** @description filing `listCases`, as filing answers it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"][];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminBreakGlassCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                caseId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description filing `Case` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Case"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminBreakGlassAnswers: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                caseId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Case and stored answers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakGlassAnswers"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminBreakGlassDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                caseId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description filing `listCaseDocuments` (`documents`), never field values */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: components["schemas"]["CaseDocument"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminUsageSummary: {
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminUsageDaily: {
        parameters: {
            query: {
                /** @description First calendar day (inclusive), `YYYY-MM-DD` */
                from: components["parameters"]["From"];
                /** @description Last calendar day (inclusive); the range is at most 366 days */
                to: components["parameters"]["To"];
                /** @description Limits metrics that have a tax year to it */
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminUsageFunnel: {
        parameters: {
            query: {
                /** @description First calendar day (inclusive), `YYYY-MM-DD` */
                from: components["parameters"]["From"];
                /** @description Last calendar day (inclusive); the range is at most 366 days */
                to: components["parameters"]["To"];
                /** @description Limits metrics that have a tax year to it */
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    listAccountSessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["AccountSessions"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    signOutAccountSession: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signed out */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    signOutAccountEverywhere: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    signOutAccountOtherSessions: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Other devices signed out */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ended: number;
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    reauthenticateAccount: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    changeAccountPassword: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            /** @description Changed; how many other devices were signed out */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EndedCount"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    requestAccountEmailChange: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    confirmAccountEmailChange: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            /** @description Changed; how many other devices were signed out */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EndedCount"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getAccountPhone: {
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
                    "application/json": components["schemas"]["AccountPhoneStatus"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    setAccountPhone: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description E.164, for example +359000000001 */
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
                    "application/json": components["schemas"]["AccountPhoneCodeSent"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    removeAccountPhone: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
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
            502: components["responses"]["Problem"];
        };
    };
    resendAccountPhoneCode: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
                    "application/json": components["schemas"]["AccountPhoneCodeSent"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    confirmAccountPhone: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
                    "application/json": components["schemas"]["AccountPhoneStatus"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getAccountantProfile: {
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    submitAccountantProfile: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    displayName: string;
                    registrationNumber?: string | null;
                    /** @description V46, the accountant terms (`accountant-terms`) at the version shown; needed while none is on record */
                    acceptances?: components["schemas"]["AcceptedDocument"][];
                };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getAccountantAcceptances: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The accountant terms with the newest acceptance */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LegalAcceptances"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    acceptAccountantTerms: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LegalAcceptanceRequest"];
            };
        };
        responses: {
            /** @description The accountant terms with the newest acceptance */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LegalAcceptances"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getAccountTier: {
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    requestAccountantTier: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    displayName: string;
                    registrationNumber?: string | null;
                    /** @description V46, the accountant terms (`accountant-terms`) at the version shown; needed while none is on record */
                    acceptances?: components["schemas"]["AcceptedDocument"][];
                };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    downgradeToPersonal: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getAccountEmail: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The address */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountEmail"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    listAccountConsents: {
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    decideAccountConsent: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    listAccountSignInMethods: {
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    startAccountGoogleLink: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    unlinkAccountGoogle: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    deleteAccount: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The current password; left out only by an account without one */
                    password?: string;
                };
            };
        };
        responses: {
            /** @description Erasure started */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        status?: "erasure_started";
                        /** Format: date-time */
                        deletedAt?: string;
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            /** @description A deny reason (`owner_in_person_required` for a delegate), `csrf_token_invalid`, `wrong_password` or `reauthentication_required` */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["DenyProblem"] | components["schemas"]["Problem"];
                };
            };
            409: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    startAccountReauthentication: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    exportMyData: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The file, as an attachment named `taxfiller-export-<date>.json` */
            200: {
                headers: {
                    /** @description attachment; filename="taxfiller-export-2026-11-24.json" */
                    "Content-Disposition"?: string;
                    /** @description Sent only when the documents part says `complete: false`: the file does not hold everything for every document */
                    "X-Export-Short"?: "true";
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountExportFile"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            429: components["responses"]["Problem"];
            /** @description A part could not be read; no file */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"] & {
                        parts?: ("identity" | "filing" | "documents" | "submission" | "notifications" | "support" | "billing")[];
                    };
                };
            };
        };
    };
    listMyDataAccess: {
        parameters: {
            query?: {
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
                    "application/json": components["schemas"]["DataAccessPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    listPlans: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The plans on offer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanOfferList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    getPlanTerms: {
        parameters: {
            query?: {
                language?: "bg" | "en";
            };
            header?: never;
            path: {
                key: string;
                version: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The plan's own terms at the version sold (V42) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanTermsText"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    checkPlansBeforeClosing: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description What still runs or is owed before the account is deleted (V42) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanClosingCheck"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    getPlanConfirmation: {
        parameters: {
            query?: {
                language?: "bg" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The stored confirmation of the contract (V42) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanConfirmation"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    endPlanContract: {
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
            /** @description End the contract of a paid plan (V42) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchase"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    listPlanPurchases: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The purchases */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchaseList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    purchasePlan: {
        parameters: {
            query?: never;
            header?: {
                /** @description A client-made UUID, passed on to the service so a retry registers nothing new */
                "Idempotency-Key"?: components["parameters"]["OptionalIdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlanPurchaseInput"];
            };
        };
        responses: {
            /** @description The purchase */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchase"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    checkoutPlanPurchase: {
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
            /** @description Where to pay */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanCheckoutLink"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    withdrawFromPlan: {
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
                "application/json": components["schemas"]["PlanWithdrawalInput"];
            };
        };
        responses: {
            /** @description The purchase, withdrawn */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchase"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            504: components["responses"]["Problem"];
        };
    };
    getAccountNotificationPreferences: {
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
                    "application/json": components["schemas"]["AccountNotificationPreferences"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    updateAccountNotificationPreferences: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountNotificationPreferencesUpdate"];
            };
        };
        responses: {
            /** @description The settings after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountNotificationPreferences"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    getAccountEmailPreferences: {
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
                    "application/json": components["schemas"]["AccountEmailPreferences"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    updateAccountEmailPreferences: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountEmailPreferencesUpdate"];
            };
        };
        responses: {
            /** @description The categories after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountEmailPreferences"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getAccountTextSettings: {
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
                    "application/json": components["schemas"]["AccountTextSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    updateAccountTextSettings: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountTextSettingsUpdate"];
            };
        };
        responses: {
            /** @description The settings after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountTextSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    getAccountNotificationControls: {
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
                    "application/json": components["schemas"]["AccountNotificationControls"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    setAccountNotificationUrgentOnly: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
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
                    "application/json": components["schemas"]["AccountNotificationControls"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    muteAccountNotificationSource: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountNotificationMuteRequest"];
            };
        };
        responses: {
            /** @description The controls after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountNotificationControls"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    unmuteAccountNotificationSource: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    listAccountNotificationDevices: {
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
                    "application/json": components["schemas"]["AccountNotificationDevices"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    registerAccountNotificationDevice: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountNotificationDeviceInput"];
            };
        };
        responses: {
            /** @description The device (seen before) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountNotificationDevice"];
                };
            };
            /** @description The device */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountNotificationDevice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    removeAccountNotificationDevice: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            502: components["responses"]["Problem"];
        };
    };
    listAccountNotificationInbox: {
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
                    "application/json": components["schemas"]["AccountNotificationInbox"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    markAccountNotificationRead: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            502: components["responses"]["Problem"];
        };
    };
    listDelegations: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's delegations (identity.yaml `MyDelegations`) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyDelegations"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    createDelegationInvitation: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    cancelDelegationInvitation: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    acceptDelegationInvitation: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    acceptFirmInvitation: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            /** @description The new membership */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description identity-service's member record, passed on */
                        member: {
                            [key: string]: unknown;
                        };
                        tokenRefreshed: boolean;
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    acceptPortalInvitation: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            /** @description Accepted */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        firmId: string;
                        /** @description The person is a portal contact of the firm now */
                        ready: boolean;
                        /** @description The firm is the active one of the person's next token */
                        active: boolean;
                        tokenRefreshed: boolean;
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    publicPortalBranding: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                firmId: string;
            };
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    publicFirmPage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicFirmPage"];
                };
            };
            404: components["responses"]["Problem"];
            /** @description `rate_limited` */
            429: {
                headers: {
                    /** @description Seconds until the next window */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
        };
    };
    publicFirmSlug: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                firmId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The page's address */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        slug: string;
                    };
                };
            };
            404: components["responses"]["Problem"];
            /** @description `rate_limited` */
            429: {
                headers: {
                    /** @description Seconds until the next window */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
        };
    };
    firmPageSignUp: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmSignUpRequest"];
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
            /** @description `validation_failed`, `weak_password`, `terms_not_accepted` or `invalid_origin` */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            404: components["responses"]["Problem"];
            /** @description `rate_limited` */
            429: {
                headers: {
                    /** @description Seconds until the next window */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
        };
    };
    firmPageJoin: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /** @description The optional tick for the firm's news */
                    newsConsent?: boolean;
                };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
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
            /** @description The workspaces */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Workspace"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    switchWorkspace: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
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
                    firmId: string;
                };
            };
        };
        responses: {
            /** @description Switched */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        firmId: string;
                        tokenRefreshed: boolean;
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    listAccountantWorkspaces: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The workspaces */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["AccountantWorkspace"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    switchBackFromClient: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": Record<string, unknown>;
            };
        };
        responses: {
            /** @description Back to the own account */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
    getAccountantWorkspace: {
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
                    "application/json": components["schemas"]["AccountantWorkspace"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    getAccountantWorkspaceSlots: {
        parameters: {
            query: {
                /** @description The tax year */
                season: number;
                taxpayerId?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The slots */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkspaceSlots"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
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
                    "application/json": {
                        items: components["schemas"]["ManagedClient"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    createManagedClient: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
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
                "application/json": {
                    displayName: string;
                    /**
                     * Format: email
                     * @description Contact address for the claim link (optional)
                     */
                    email?: string;
                };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    inviteManagedClient: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
                taxpayerId: string;
            };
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
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    archiveManagedClient: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
                taxpayerId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": Record<string, unknown>;
            };
        };
        responses: {
            /** @description Archived */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ManagedClient"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    unarchiveManagedClient: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
                taxpayerId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": Record<string, unknown>;
            };
        };
        responses: {
            /** @description Active again */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ManagedClient"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    switchToManagedClient: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
                taxpayerId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": Record<string, unknown>;
            };
        };
        responses: {
            /** @description Now acting for the client */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Acting"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            501: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    exportManagedClient: {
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
            /** @description The file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountExportFile"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            501: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    createDocumentHandoff: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The code */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        code: string;
                        /** Format: date-time */
                        expiresAt: string;
                        link: string;
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    sendClientApprovalLink: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Link sent; identity's link record (no token) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApprovalLinkRecord"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    listClientApprovalLinks: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Case id. A value that is not a UUID is 404 `case_not_found` (or `document_not_found`, `page_not_found` where the route has a document). */
                id: components["parameters"]["CaseId"];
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
                    "application/json": {
                        items: components["schemas"]["ApprovalLinkRecord"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    answerMeetingLink: {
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
            /** @description Recorded */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        meetingId: string;
                        /** @enum {string} */
                        response: "accepted" | "declined" | "tentative";
                    };
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
        };
    };
    viewEmailUnsubscribeLink: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EmailUnsubscribeLink"];
            };
        };
        responses: {
            /** @description The category of the link and whether the account still gets it */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailUnsubscribe"];
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    confirmEmailUnsubscribeLink: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EmailUnsubscribeLink"];
            };
        };
        responses: {
            /** @description Unsubscribed (also when it already was) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailUnsubscribe"];
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    openApprovalLinkPage: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalLinkTokenBody"];
            };
        };
        responses: {
            /** @description The link state */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        expiresAt: string;
                        codeSent: boolean;
                    };
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
        };
    };
    sendApprovalLinkCode: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalLinkTokenBody"];
            };
        };
        responses: {
            /** @description Code sent */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        codeExpiresAt: string;
                    };
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
        };
    };
    verifyApprovalLinkCode: {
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
                    code: string;
                };
            };
        };
        responses: {
            /** @description Verified; the cookie is set */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        expiresAt: string;
                    };
                };
            };
            400: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
        };
    };
    getApprovalLinkCase: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The bound return */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkCase"];
                };
            };
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    decideApprovalLink: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    decision: "approve" | "decline";
                    reason?: string;
                };
            };
        };
        responses: {
            /** @description Decided */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        caseId: string;
                        /** @enum {string} */
                        decision: "approve" | "decline";
                        status: string;
                        version: number;
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["Problem"];
            410: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    redeemDocumentHandoff: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            /** @description The case to continue the upload for */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uuid */
                        caseId: string;
                    };
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
        };
    };
    revokeDelegation: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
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
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    listMyClients: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Clients */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        clients: components["schemas"]["ClientEntry"][];
                    };
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
        };
    };
    openClientSession: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                grantId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Now acting for the client */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Acting"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    closeClientSession: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                grantId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Back to the own account */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
        };
    };
    adminPackRegistry: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The registry */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPackRegistry"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminPublishReleasedPack: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminPublishReleasedRequest"];
            };
        };
        responses: {
            /** @description The change */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPackChange"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminPublishUploadedPack: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminPublishUploadRequest"];
            };
        };
        responses: {
            /** @description The change */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPackChange"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminRequestPackStatus: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                packId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminPackStatusRequest"];
            };
        };
        responses: {
            /** @description The change */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPackChange"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminDecidePackChange: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                changeId: string;
                decision: "approve" | "reject";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPackChange"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminListEmailTemplates: {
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminPreviewEmailTemplate: {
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminTestSendEmailTemplate: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            409: components["responses"]["Problem"];
            429: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    listHelpArticles: {
        parameters: {
            query?: {
                /** @description Language of the articles; `bg` when absent */
                lang?: "bg" | "en";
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
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    getHelpArticle: {
        parameters: {
            query?: {
                /** @description Language of the articles; `bg` when absent */
                lang?: "bg" | "en";
            };
            header?: never;
            path: {
                slug: string;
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
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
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
            502: components["responses"]["Problem"];
        };
    };
    createSupportRequest: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            502: components["responses"]["Problem"];
        };
    };
    getOwnSupportRequest: {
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
                    "application/json": components["schemas"]["SupportRequest"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
        };
    };
    adminListHelpArticles: {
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminCreateHelpArticle: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminGetHelpArticle: {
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminUpdateHelpArticle: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminPublishHelpArticle: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminUnpublishHelpArticle: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminListSupportRequests: {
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminGetSupportRequest: {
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
                    "application/json": components["schemas"]["AdminSupportRequest"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminReplyToSupportRequest: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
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
                "application/json": components["schemas"]["SupportReplyBody"];
            };
        };
        responses: {
            /** @description The request with the answer */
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminCloseSupportRequest: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                id: string;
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
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminListStaffActions: {
        parameters: {
            query?: {
                staffId?: string;
                permission?: string;
                cursor?: string;
                limit?: number;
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
                    "application/json": components["schemas"]["AdminAuditPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminListFirmErasures: {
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminGetFirmErasure: {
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
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminListPlanRefundsWaiting: {
        parameters: {
            query?: {
                cursor?: string;
                limit?: number;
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
                    "application/json": components["schemas"]["AdminPlanPurchasePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminListAccountPlanPurchases: {
        parameters: {
            query?: {
                cursor?: string;
                limit?: number;
            };
            header?: never;
            path: {
                accountId: string;
            };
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
                    "application/json": components["schemas"]["AdminPlanPurchasePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminRecordPlanRefundPaid: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Required for a cookie session on non-safe methods (value from `GET /api/v1/me` or `GET /api/admin/me`,
                 *     `csrfToken`); else 403 `csrf_token_invalid`. Not needed with a bearer token.
                 */
                "X-CSRF-Token"?: components["parameters"]["CsrfToken"];
            };
            path: {
                accountId: string;
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminRefundPaymentInput"];
            };
        };
        responses: {
            /** @description Recorded paid */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            /** @description `no_refund_owed` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
        };
    };
    adminSystemVersions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["SystemVersions"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["Problem"];
            503: components["responses"]["SessionRefreshBusy"];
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
