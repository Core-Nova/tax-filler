# Session security review, December 2026 (P09)

Scope: the BFF (`apps/bff`, taxpayer and admin sessions) and identity-service (its browser session, the refresh
tokens it issues). Each check names what was looked at, the result and, where something was wrong, the fix and the test
that now holds it. Deployment values are from `deploy/k8s/base` and the generated overlays.

## Cookie flags per environment

| Cookie                | Where set                 | Local (http)                             | Cluster (`local-vm`, `dev`, `staging`, `prod`; TLS)                       |
| --------------------- | ------------------------- | ---------------------------------------- | ------------------------------------------------------------------------- |
| BFF session           | `app.ts` `cookieOptions`  | `tf_session`; HttpOnly; Lax; Path=/      | `__Host-tf_session`; Secure; HttpOnly; Lax; Path=/ (`COOKIE_SECURE=true`) |
| BFF sign-in binding   | `app.ts` (`tf_login`)     | HttpOnly; Lax; Path=/api/v1/auth; 10 min | same, plus Secure                                                         |
| Admin session         | `routes/adminAuth.ts`     | `tf_admin`; HttpOnly; Lax; Path=/        | `__Host-tf_admin`; Secure; HttpOnly; Lax; Path=/                          |
| Admin sign-in binding | `routes/adminAuth.ts`     | HttpOnly; Lax; Path=/api/admin/auth      | same, plus Secure                                                         |
| identity session      | `SessionCookieCustomizer` | `identity_session`; HttpOnly; Lax        | `__Host-identity`; Secure; HttpOnly; Lax (`IDENTITY_COOKIE_*`)            |

**Result: correct.** `__Host-` is used wherever the cookie is Secure and Path=/; the binding cookies cannot take it
(their path is narrower on purpose) and carry no session. SameSite=Lax rather than Strict is needed: the first request
after the redirect back from identity is a cross-site top-level navigation. **Fixed:** identity started silently with a
`__Host-` name and a cookie that was not Secure (browsers drop such a cookie, so every sign-in would fail without a
message); it now refuses to start (`SecurityHeadersTest`, "a __Host- cookie name needs a Secure cookie").

## CSRF on every changing route

The BFF checks `x-csrf-token` against the session's token in its global `preHandler` for every method other than GET,
HEAD and OPTIONS, unless the request carries a bearer token (the mobile app; no ambient credential) or the path is one
of five anonymous POSTs. The admin routes check it in their own hook. identity's own pages use Spring's form token.

**Result: correct, now guarded by a test.** `apps/bff/test/csrfRoutes.test.ts` builds the BFF with every optional part
wired, collects the real route table through Fastify's `onRoute` hook, and sends each POST, PUT, PATCH and DELETE route
a request with a live cookie session (taxpayer or admin) and no token. Every route must answer 403 `csrf_token_invalid`
except the listed anonymous ones (register, verify e-mail, both password-reset steps, the anonymous estimate), each with
its reason; the list must match exactly, so a new unchecked route or a stale entry fails. There are no webhooks in the BFF
today; a signed webhook would go on that list with "signature checked" and its own signature test. Checked by mutation:
adding `/api/v1/account/deletion` to the anonymous set makes the test fail.

## Session fixation

**BFF: correct.** The callback creates a new random id (32 bytes) and deletes the session of any cookie the browser
brought; a planted id is never adopted (`app.test.ts`, "issues a new session id at every sign-in"). The admin callback does
the same.

**identity: correct for the form and Google, hardened elsewhere.** Spring's session fixation protection changes the id on
the form login and on `oauth2Login`. Sign-ins identity stores itself (`AccountAuthentications.store`: after the Google
terms page, after a link proof) now call `changeSessionId()` too. `SessionSecurityTest` checks the id changes on a password
sign-in and on a Google sign-in.

## Sign-out, sign out everywhere, concurrent sessions

Concurrent sessions are allowed (one per device); identity lists them under "Your devices" and the access token's `sid`
says which one a token belongs to.

**Found:** "sign out everywhere" revoked identity's refresh tokens but ended only the BFF session of the device that asked;
the other devices' BFF sessions kept working until their access token ran out (up to 10 minutes) and the refresh failed.
"Sign out" of one device from the list did the same for that device, and account deletion ended only the current BFF
session. Plain "Sign out" ended the BFF session but left identity's entry and refresh token alive (unusable, since only the
deleted BFF session held it, but still listed under "Your devices").

**Fixed:** the session stores keep a per-person index (`SessionStore.sessionsOf`; Redis set `user:<id>` beside the
session keys, cleaned on delete and on read) and the callback stores identity's `sid` with the session (never sent to the
browser). Sign out everywhere and account deletion end every BFF session of the person; signing out one device ends the BFF
sessions of that `sid`; "Sign out" also revokes identity's session of that sign-in (tried twice since 2026-12-15; the BFF
session goes either way). Tests: `account.test.ts` ("P09: ending sessions ...", 5 tests), `app.test.ts` (the `sid` is kept and not
exposed; the Redis index lists and forgets).

**Found:** identity's own browser session outlived the sign-in (30 idle minutes, Tomcat default). After "Sign out" on a
shared computer the next "Sign in" passed silently on that cookie and signed the previous person in again without a
password; after "sign out everywhere" any device with a live identity cookie could do the same.

**Fixed first (P09, superseded):** identity ended its browser session as soon as the authorization endpoint handed the
client its code (`SignInSessionEnd`): no single sign-on, every sign-in and every Google link from the account page asked
for the password.

**Owner's decision (2026-12-15): single sign-on comes back at identity**, with the protection kept where it matters. The
identity session lives on after the code again (Spring Authorization Server's default answer; 30 idle minutes), so a new
BFF sign-in or a Google link from the account page needs no password while it lives. **Fixed now:**

- identity's HTTP session carries a sign-in mark: the account, when it signed in, and every authorization (`sid`) it
  handed a code for. `BrowserSessionGuardFilter` runs before the security context is read, in both filter chains, and
  invalidates the session when one of those authorizations no longer exists, when every session of the person was ended
  after the mark, or when the account is locked, deleted or gone. `/oauth2/authorize` then sends to the sign-in page.
- **"Sign out"** in the app ends identity's session of that sign-in by its `sid` (as before, now tried a second time when
  identity does not answer or fails); from then on identity refuses the browser session that handed out that `sid`. The
  refusal is identity's own check on every request, not a step the browser has to take, so it holds when the tab is closed
  right after "Sign out" and for any client that ends the `sid`.
- **Sign out everywhere, ending all sessions of a person** (account deletion, admin lock and admin sign out everywhere,
  password reset, a lost role, a removed member: every `UserSessions.revokeAll`) also writes `browser_session_cutoff`
  (V15): every identity browser session of that person signed in before then is refused, including one that signed in
  and never fetched its code. One device signed out from "Your devices" ends the identity browser session that handed out
  that `sid`. A locked or deleted account's browser session is refused whatever the times say.
- **Not chosen: RP-initiated logout** (sending the browser through identity's `/connect/logout` after "Sign out"). It
  would need the ID token kept in every BFF session, Spring Authorization Server's own session registry (its `sid` is not
  ours: ours is the authorization id), a full-page round trip in place of today's in-app sign-out, and it would still
  depend on the browser following the redirect. The server-side refusal above covers the same case without any of that.
- **Staff get no single sign-on** (found with the change above, fixed the same day): a code for the admin client
  (`taxfiller-admin`) ends identity's browser session right after it is issued, and a session that already handed codes to
  another client is ended when it asks for an admin code. Every admin sign-in therefore asks for the password and the
  second factor, and the admin panel's sign-out (which ends only the admin BFF session; it keeps no `sid`) leaves nothing
  at identity to sign the next person in. Other clients keep single sign-on. Test: `StaffSignInTest`, "staff get no single
  sign-on into the admin client, while a user client keeps it in the same browser".

Tests: `SessionSecurityTest` ("single sign-on works within the identity session"; "after Sign out the identity session of
that sign-in is refused and the sign-in page asks again"; "sign out everywhere ends every identity session of the person,
with or without a code"; "a locked account's identity session gets no new code"), `AccountReauthenticationTest` (after a deletion the browser's identity session hands out no code), `account.test.ts` (sign-out tries
identity twice, a 404 is final), e2e `auth.spec.ts` (after "Sign out" the next "Sign in" stops at the password) and
`google-sign-in.spec.ts` tests 7 and the axe walk (the link page opens on the live identity session, no password).

**Not changed:** admin actions on a user (lock, role change) revoke identity's tokens; that user's BFF sessions end at the
next refresh (at most one access token lifetime, 10 minutes), because the admin routes do not reach the taxpayer session
store. Acceptable for now; ending them at once would mean the same `sessionsOf` call from the admin user routes.

## Idle and absolute timeouts

| Session          | Idle                                                                   | Absolute                                | Test                                                                        |
| ---------------- | ---------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------- |
| BFF taxpayer     | 30 min (`SESSION_IDLE_MINUTES`, store TTL)                             | 12 h (`SESSION_MAX_HOURS`, `createdAt`) | `app.test.ts`, "expires after the idle time and after the maximum lifetime" |
| BFF admin        | 15 min (`ADMIN_SESSION_IDLE_MINUTES`)                                  | 8 h (`ADMIN_SESSION_MAX_HOURS`)         | `admin.test.ts`, "ends after 15 idle minutes and after 8 hours" (new)       |
| identity browser | 30 min (Tomcat default); refused once its sign-in is ended (see above) | none (ends with its sign-in)            | `SessionSecurityTest`                                                       |
| Refresh token    | rotated on every use, reuse ends the chain                             | identity client settings                | `RefreshTokenReuseTest`                                                     |

**Result: correct.** The admin timeouts had no test; one was added.

## Open points

- identity runs 2 replicas in prod with in-memory HTTP sessions and no session affinity. With single sign-on back the
  session spans several sign-ins, and a sign-in whose steps land on different replicas fails (saved request, CSRF form
  token and Google state are per replica); a second sign-in on the other replica asks for the password. Needs sticky
  routing at the ingress or a shared session store before prod takes traffic. The refusal itself is shared (it reads the
  database), so no replica serves an ended sign-in.
- Google has no `prompt=login`; the deletion proof of a Google-only account uses `prompt=select_account`, so an open
  Google session in that browser passes with one click (`[verify]` whether Google honours `max_age`).
