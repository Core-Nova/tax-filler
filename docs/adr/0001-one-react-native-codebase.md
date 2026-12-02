# ADR 0001: One React Native codebase for phone and web

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** project owner
- **Design doc:** to-do items MB01 to MB06, PV16, Q07, GQ ("UI · To-do")

## Context

Filers use the product on a phone and on a computer. Accountants use the same screens on a computer, and
need a few more of them. The client in `apps/client` is already one React Native (Expo) codebase that builds
for web through react-native-web. Native Kotlin or Swift apps would mean a second copy of every screen, the
question renderer and the form rules, and a second release process. The team is small.

## Decision

The phone app is the same React Native code as the web app: `apps/client`, Expo SDK 58 with Expo Router,
React 19, React Native 0.88 and react-native-web. There are no separate Kotlin or Swift Android and iOS
apps, and no separate web app.

The rules that follow from it:

- **Shared screens.** Routes live in `src/app/` (Expo Router, one file per route; `interview/[key].tsx` is
  one route for every question). Screens, hooks and models live in `src/features/<feature>/`. Tax rules and
  form rows come from the BFF and the tax-engine, never from the client.
- **Platform files only in the adapter layer.** Platform differences go in `*.native.ts(x)` or `*.web.ts(x)`
  files that implement one interface. Today there are three such pairs: `features/account/api/saveFile`,
  `features/questionnaire/api/connectivity` and `features/questionnaire/api/persistentStore`. Some checks are
  still written inline (`Platform.OS === 'web'` in `src/providers.tsx`); they move into the adapter layer
  when it exists. Planned in MB02: `src/platform/` with secure storage, camera, files, share, biometrics and
  haptics, each with a web and a native implementation and a test double.
- **Test stubs.** `test/stubs/` replaces the native-only packages (`react-native-svg`,
  `react-native-safe-area-context`) when the component tests run under Node.

## Sessions

- **Web.** The browser signs in through the BFF: `window.location.assign(loginUrl)`, the BFF redirects to
  identity-service and back. The session is a cookie. Every request sends `credentials: 'include'`; changing
  requests also send the CSRF token that `/me` returns, in `x-csrf-token`. The BFF rejects a wrong token with
  `csrf_token_invalid`.
- **Phone (MB03, G10).** The app uses OAuth code flow with PKCE against identity-service, client
  `taxfiller-mobile` (public client). The refresh token is kept only in the platform keystore (secure store).
  The access token is kept in memory. The BFF accepts `Authorization: Bearer` tokens (`apps/bff/src/app.ts`).
  Endpoints that need a cookie session refuse a bearer caller with `session_required`, so the phone uses only
  the endpoints that allow bearer tokens.
- **Today.** Native sign-in is not built. On a phone, `signIn` does nothing (`src/providers.tsx`), and the
  account export shows a note until tokens exist (TODO in `Screens.tsx`).

## Deep links

The URL scheme is `taxfiller`, set in `apps/client/app.json` (`expo.scheme`). Expo Router maps each route to
a URL, so `taxfiller://interview/<key>` opens the same screen as the web address. No deep-link handler has
been written yet. Deep links carry no personal or tax data: no names, identifiers or amounts in the URL.

## Offline (MB06)

Only answers the filer has given are queued on the device. The queue runs in `AnswerQueue`, over one
`KeyValueStore`: `localStorage` on web, AsyncStorage on native. Connectivity comes from `navigator.onLine` on
web and NetInfo on native. The queue retries when the connection returns, and the "Saved" indicator shows the
state. Sign-out clears the queue, so tax data does not stay on a shared device. Open point for MB06: the native
queue is not encrypted at rest. It either moves to an encrypted store or is limited to values that are not
personal.

## What never runs on the phone

- The admin panel (`apps/admin`) and its admin-service API: web only, on `admin.<env host>`, with the address
  allow list in production.
- Bulk work across many clients for accountants: web only. The phone shows one case at a time, with the
  acting-for banner. (Proposed rule; to be confirmed by the owner before MB04.)

## Testing

- **Component and logic tests** in Vitest, rendering real components through react-native-web
  (`vitest.config.ts`; `test/render.tsx`, `test/dom.tsx`).
- **Phone-size end-to-end tests** in Playwright against the web build, at phone widths (`packages/e2e`).
- **A real phone** over the LAN with Expo Go or a development build (MB04). The Windows host has no Android SDK
  or emulator, and iOS builds are not possible on Windows, so this is the only native check until an emulator
  or a Mac is set up.
- **Maestro** for native end-to-end flows (camera, biometrics, deep links) comes later (Q07).

## Release

- Builds with EAS Build, one profile per environment (`development`, `preview`, `production`), once the
  profiles are added to the repository. No `eas.json` exists yet.
- Over-the-air updates through EAS Update, one channel per environment. An update is offered only when the
  phone's version is at or above the minimum version the BFF reports (PV16). Changes to the native shell (a new
  native module, a new permission) need a store build, not an update.
- Nothing is uploaded to Expo's cloud (builds, updates, project) without the owner's approval.

## GraphQL

GraphQL is being evaluated separately (phase GQ). Until that decision is made, the client calls the BFF over
REST (`contracts/openapi/bff.yaml`). This ADR does not depend on the outcome.

## Consequences

- One set of screens, rules and tests for both targets. A fix to a question or a validator reaches the phone
  and the web in the same change.
- Platform code is confined to a few adapter files. Native-only behaviour (camera edge detection, keystore,
  biometrics) must be written and tested twice, once per platform, behind the same interface.
- Phone testing depends on a real device on the LAN until an emulator or a Mac is available.
- Expo's managed workflow sets the limits: a native module that Expo does not ship needs a development build,
  and the store review applies to every native change.
- Over-the-air updates can change screens without a store review, so the minimum-version check and the
  per-environment channels are required before the first public release.

## Alternatives considered

- **Native Kotlin (Android) and Swift (iOS) apps.** Best platform feel and direct access to every native API.
  Rejected: two more codebases that must match the same question rules and contract, two release pipelines,
  and a team too small for that.
- **Flutter.** One codebase for phone with its own widget tree. Rejected: the web app already runs on React
  Native for Web, so Flutter would mean a third UI stack or a rewrite of the web app, and the existing
  component tests would not carry over.
- **Progressive web app only.** One codebase with no store release. Rejected: no secure keystore for the
  refresh token, no biometric re-authentication, weaker camera control for document capture, and limited
  offline storage and background work on iOS.
