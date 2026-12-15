# ADR 0002: Sign in with Google through identity-service

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** project owner
- **Design doc:** phase GS ("Sign in with Google"), assumptions A-GS-1 to A-GS-5 ("UI · To-do", "Assumptions")

## Context

Many people who file a return already have a Google account and would rather not make a new password. The
platform has one sign-in system: identity-service (Spring Authorization Server) issues our own access, refresh and
ID tokens, and every other service trusts only those. Adding a second token issuer, or letting Google tokens travel
through the system, would multiply what each service has to check and would hand Google's account model (e-mail
addresses that can change, many addresses per account) to our authorization code.

## Decision

Google is an **OpenID Connect provider of identity-service**, nothing more. The person picks "Sign in with Google"
on identity-service's own sign-in page; identity-service runs the flow as an OAuth 2.0 client (Spring Security
`oauth2Login`), decides which of our accounts this is and then continues the ordinary authorization-code flow of
our own clients, which issues **our** tokens. No other component sees a Google token (A-GS-1).

- **Flow:** authorization code with PKCE (S256), `state` and `nonce`, scopes `openid email` (no `profile`: the name is not used). The redirect
  URI is fixed: `<IDENTITY_ISSUER>/login/oauth2/code/google`, never built from the request's host.
- **ID token:** validated by identity-service: signature with a key from the provider's JWKS (`jwks_uri` from the
  discovery document), `iss` (Google issues `https://accounts.google.com` or `accounts.google.com`, both accepted
  for that issuer only), `aud` equal to our client id (and `azp`, when present), `exp` and `iat`, and `nonce` equal
  to the one stored with the authorization request. The userinfo endpoint is not called: everything we take is in
  the ID token. Only `email_verified = true` is accepted.
- **What is taken (A-GS-4):** `sub` and the address. The display name is not stored (there is no name column);
  nothing else is read.
- **Accounts are linked by `(provider, sub)`, never by address (A-GS-2).** Google itself says `sub` never
  changes and the address may [Google OpenID Connect guide]. A known `sub` signs in to its account. An unknown `sub`
  whose verified address matches an account is **not** merged: the person proves that account once by signing in
  with its password in the same browser session (interim state: 10 minutes, kept only in the server-side session,
  used once), and only then is the link made. An unknown `sub` with no matching address makes a new account after
  the person accepts the terms on identity's own page; its address is counted verified.
- **Google replaces the password, not the second factor (A-GS-3).** After Google, the account goes through the
  same second-factor pages and rules as after a password. Staff accounts and the admin client cannot use Google.
- **Flag:** `identity.google_sign_in`, default off (A-GS-5). Off, or without a client id, the Google paths answer
  404 and no button is shown.

### What is stored

One row per linked outside account in `external_identity` (V13): our account id, the provider (`google`), the
provider's subject id, and when it was linked. Unique `(provider, subject)` and unique `(account, provider)`. Account
deletion removes it. **Not stored:** Google's access, refresh or ID tokens (the authorized-client repository is a
no-op), the Google address apart from what becomes the account's own address when a new account is made, the name,
the picture, the hosted domain.

### When the Google address changes

The link is keyed on `sub` only. If the address of a linked Google account changes, or stops being verified at
Google, **our account's address is not changed**: it is the account's own, changed only through our own flow. A
sign-in through a linked `sub` whose ID token says `email_verified = false` is refused (the person can still use the
password, if any). A new account's address is the Google address at the moment it was made.

### Threat model

| Threat                                                                                                                                   | Defence                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Takeover by linking**: someone controls a Google account carrying the victim's address (a non-Gmail address added to a Google account) | A matching address never links by itself; the link needs a full sign-in to the existing account (password and, where set, second factor) in the same browser session. The owner gets a security e-mail on every link and unlink      |
| **Linking CSRF**: an attacker makes the victim's browser finish a link to the attacker's account                                         | Linking from the account page needs a one-time ticket (10 minutes, single use, stored as SHA-256) _and_ an identity session of the same account in that browser, and a form post with a CSRF token before the browser goes to Google |
| **Login CSRF**: the victim's browser is made to complete the attacker's Google sign-in                                                   | `state` is bound to the browser session (the authorization request is kept in the server-side session); a callback without the matching stored request is refused                                                                    |
| **Mix-up**                                                                                                                               | One provider only; the redirect URI is fixed per registration; `iss` and `aud` of the ID token are checked; the discovery document's issuer must equal the configured one                                                            |
| **Replay** of a code or an ID token                                                                                                      | PKCE (the code is useless without the verifier kept in the session), `nonce` checked, the stored authorization request is removed on first use, `exp` checked                                                                        |
| **Open redirect**                                                                                                                        | No return address is taken from the request; after sign-in the browser goes to the request saved by identity-service before the flow (our own authorize endpoint) or to a fixed page                                                 |
| **A Google account whose address changes**                                                                                               | Link keyed on `sub`; our address is never rewritten from Google                                                                                                                                                                      |
| **Staff using an unmanaged identity**                                                                                                    | Staff roles and the admin client are refused for Google sign-in, before and after the callback, and again when a token is issued                                                                                                     |

## Consequences

- People can sign in without a password; such an account has no password until the person sets one through the
  password reset, and it cannot unlink Google until it has one.
- identity-service needs outbound HTTPS to Google (discovery, token, JWKS) and a client in the owner's Google Cloud
  project (client id and secret as environment variables `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`).
- Tests use an in-process fake provider; the dev stack can use an optional mock OIDC container. Real Google is
  never called in tests.

## Follow-ups

- **Deleting an account without a password (done 2026-12-15).** Account deletion asks for the current password, which a
  Google-made account does not have. Chosen: a fresh sign-in of the **linked Google account**, recorded by identity-service. The
  owner asks for a one-use ticket with their own token (`POST /v1/users/me/reauthentication`, bound to the token's `sid`), opens
  `/login/google/confirm`, posts the form (CSRF) and signs in at Google (`prompt=select_account`). The proof is recorded only when
  Google's `sub` is the one linked to that account and `email_verified` is true; it lives 5 minutes, is taken once, and only
  by a `DELETE /v1/users/me` from the same session. The browser's identity sign-in is put back unchanged: the round trip signs
  nobody in. Rejected: an **e-mail confirmation link**. It would turn the synchronous deletion into a two-step asynchronous one,
  need a new notification-service template, and prove only control of the mailbox (already the basis of the password reset),
  not of the sign-in method the account actually uses. Google may let an open Google session pass without a new password;
  the account chooser is the person's deliberate act, and the proof is bound to the session that asked [verify whether Google
  honours `max_age` for a stricter check].
- **Linking from the account page needs the password each time (2026-12-15, P09) — reverted the same day.** P09 ended
  identity's browser session once the client had its code, so the "identity session of the same account" that the
  account-page link requires was always a fresh password sign-in. **Owner's decision (2026-12-15): single sign-on stays at
  identity.** The link page opens on the live identity session again (no password while it lives, 30 idle minutes); the
  ticket and the CSRF form post are unchanged. What P09 protected is kept another way: identity's browser session remembers
  the sessions (`sid`) it handed codes for and when it signed in, and is refused as soon as one of those ends ("Sign out" in
  the app) or every session of the person ends (sign out everywhere, deletion, admin lock), so the next sign-in asks for the
  password (`docs/security/session-review-2026-12.md`, identity `SKILL.md`).

## Alternatives considered

- **Let the BFF or the apps talk to Google directly** and accept Google ID tokens downstream: two issuers to check in
  every service and Google tokens in more places. Rejected (A-GS-1).
- **Link automatically on a verified matching address:** convenient, but a verified address at Google does not
  prove control of our account. Rejected (A-GS-2).
- **Google as a second factor or instead of it:** Google's own second step is outside our control and not visible
  in the ID token in a form we can rely on. Rejected (A-GS-3).

## [verify]

- Whether Google honours PKCE together with a client secret for a web-server client: the discovery document lists
  `S256`; the web-server guide does not say it. [verify]
- Whether the authorization response carries `iss` (RFC 9207): not stated by Google. [verify]
- `name` is "never guaranteed"; we do not use it.
