# apps/client

Expo (React Native) app for iOS, Android and web, one codebase. Rules and contract: [SKILL.md](SKILL.md).

## Run on macOS, Linux or Windows

Web on port **8082**. Needs Node 22 and pnpm, `pnpm install` at the root, and the BFF on :8080 (`pnpm dev:stack` starts
both). Never set `CI=1` for the web app: Expo then stops watching files.

| Goal                         | Command                                                                                                                           | Where                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Web app                      | `pnpm --filter @taxfiller/client web`                                                                                             | any OS                                     |
| iOS simulator                | `pnpm --filter @taxfiller/client ios`                                                                                             | macOS with Xcode only                      |
| Android emulator             | `pnpm --filter @taxfiller/client android`                                                                                         | any OS with Android Studio and an emulator |
| Real phone                   | `pnpm mobile:dev` (see [Real phone](#real-phone-without-the-android-sdk) below)                                                   | any OS                                     |
| Tests and type check         | `pnpm --filter @taxfiller/client test`, `pnpm --filter @taxfiller/client typecheck`                                               | any OS                                     |
| Container image (web, way B) | `docker build -f apps/client/Dockerfile -t taxfiller/client:dev .` from the root; on Windows `pnpm vm docker-build-all.sh client` | any OS                                     |

After adding route files, restart the web app with `--clear`. Set-up of the tools: [root README, Getting
started](../../README.md#getting-started).

## Run

```
pnpm --filter @taxfiller/client web      # web on port 8082 (never set CI=1)
pnpm --filter @taxfiller/client test     # vitest: logic and component tests
pnpm --filter @taxfiller/client types:generate   # once in a clean copy, and after adding a route
pnpm --filter @taxfiller/client typecheck
pnpm --filter @taxfiller/client depcruise  # layer rules and cycles (CE03), baseline in .dependency-cruiser-known-violations.json
```

The BFF is expected at `EXPO_PUBLIC_BFF_URL` (default `http://localhost:8080`).

## Real phone without the Android SDK

`pnpm mobile:dev` (root; script `scripts/mobile-dev.mjs`) starts the Expo dev server on port 8099 for a phone on the same
network and points the app at this computer instead of `localhost`. It never starts or stops the stack and does not touch
`pnpm --filter @taxfiller/client web`.

1. Start the stack as usual (`pnpm infra:up`), but with identity's issuer set to the computer's address, in the same
   shell: `IDENTITY_ISSUER=http://<address>:8081 pnpm dev:stack` (PowerShell: `$env:IDENTITY_ISSUER='http://<address>:8081'`
   first). Every Kotlin service and the BFF read `IDENTITY_ISSUER`; with `localhost` there, tokens issued to the phone are
   refused. The dev stack runs the services on the host, so no WSL port forwarding is needed (only the containers run in
   the VM, and the phone never calls them).
2. `pnpm mobile:dev`. It picks the Wi-Fi/Ethernet IPv4 address (skipping WSL, Hyper-V, Docker, VPN and link-local
   adapters), prints the addresses the app will call, a pre-flight (are 8080, 8081, 8082 listening and answering on that
   address, does identity report the same issuer) and then Expo's QR code. Several candidates: it lists them, rerun with
   `--host <ip>`. `--tunnel` tunnels only Expo's bundle (needs `@expo/ngrok`); the API is still called on the host address,
   so the phone must reach it. `--dry-run` prints everything and starts nothing.
3. It sets `EXPO_PUBLIC_BFF_URL` (:8080), `EXPO_PUBLIC_IDENTITY_URL` (:8081, the sign-in page opened in the system browser),
   `EXPO_PUBLIC_WEB_URL` (:8082) and `REACT_NATIVE_PACKAGER_HOSTNAME`. The deep-link scheme `taxfiller://auth/callback` is
   fixed in `app.json` and registered at identity, so it needs no change.

**What must be reachable.** From the phone: the BFF (8080), identity (8081, sign-in page) and Expo (8099) on the host address; the Kotlin services behind the BFF are called from the computer only. CORS and redirect allow lists need no change: the native app sends no `Origin` header, and its redirect is the fixed `taxfiller://auth/callback`, not a host. Only the issuer carries the host (`IDENTITY_ISSUER`, step 1); nothing in a service is opened for a LAN host.

**Expo Go or development build.** The default is Expo Go (`--go`): screens and the BFF calls that need no sign-in work, but
sign-in cannot finish, because the phone redirect is `taxfiller://`, which Expo Go does not handle (see SKILL.md, native
sign-in). Signing in needs a development build (`pnpm mobile:dev -- --dev-client`; `eas.json` has the `development`
profile). `expo-dev-client` is not yet a dependency of this app and no development build exists yet: building one is
EAS in the cloud (no Android SDK), and is an owner step.

**Windows.** The first start prompts Windows Defender Firewall for Node (and Java for the services): allow _private_
networks, otherwise the phone times out. The pre-flight connects from this machine to its own address, so it shows what is
bound beyond loopback but cannot see the firewall.

**Not verified without a phone:** that the QR code opens the app, that the firewall and router (no client isolation) let
the phone through, and the sign-in round trip on a development build. Verified here: the address selection, the
environment and Expo's manifest advertising the LAN address (node tests in `scripts/mobile-dev.test.mjs`).

## Phone in the browser (mobile web UI, MB04)

Owner decision 2026-12-20: the phone runs use the mobile web UI, not a native build. `pnpm mobile:web` (script
`scripts/mobile-dev.mjs --web`) serves the web app on the computer's LAN address, so a phone browser on the same Wi-Fi
opens `http://<address>:8082`.

1. Find the address with `pnpm mobile:web -- --dry-run` (it skips WSL, Hyper-V, Docker, VPN and link-local adapters; with
   several candidates add `--host <ip>`). It prints the settings the stack needs.
2. Start the stack without its own web app, with those settings in the same shell (PowerShell: `$env:NAME='...'`):
   `IDENTITY_ISSUER=http://<address>:8081 APP_URL=http://<address>:8082 PUBLIC_URL=http://<address>:8080 pnpm dev:stack -- --skip web`.
   The BFF allows CORS and redirects only for its own `APP_URL` and builds the sign-in callback from `PUBLIC_URL`, so both
   must name the address the phone uses.
3. `pnpm mobile:web`. It sets `EXPO_PUBLIC_BFF_URL` (the app calls the BFF at `http://<address>:8080`) and serves the web
   app on port 8082, bound to the LAN. Open `http://<address>:8082` on the phone.
4. Windows asks once to let Node (and Java) through the firewall: allow private networks.

Not verified without a phone: the firewall and router (no client isolation) letting the phone through. The same screens
are walked at phone size by Playwright (`pnpm e2e --project=mobile`, report in
`docs/testing/mobile-web-walkthrough-2026-12.md`). The native route above stays for a later development build.

## Maestro flows (Q07, MB08)

Phone flows for an Android emulator or a USB phone, in `apps/client/.maestro/` (Maestro 2.x). **Maestro and the Android SDK are
not installed on the development machine, so the flows have never run**; what is checked offline is described below.

| Flow                           | Covers                                                                                                                                                                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flows/01-sign-in.yaml`        | Welcome screen, Sign in opens identity in the system browser (Custom Tabs), e-mail and password, redirect `taxfiller://auth/callback`, Home; restart without clearing state stays signed in; Sign out returns to the welcome. |
| `flows/02-questionnaire.yaml`  | Start a return, S1 (employment contract) then Continue, S2 yes, E1 one employer; stop the app, start it again: Home says Continue and the questionnaire resumes after the earlier answers (Back is offered).                  |
| `flows/03-camera-capture.yaml` | Documents, Add something else, Scan with the camera, the permission explanation and the system prompt, one shutter tap, upload, wait for the read, Check the values, Looks right.                                             |
| `subflows/sign-in.yaml`        | The shared sign-in steps (flows 01 to 03 call it). `config.yaml` sets the order.                                                                                                                                              |

**Needs.** Maestro (`maestro` on the PATH), `adb` (Android SDK platform-tools, or `ANDROID_HOME`), one attached emulator or phone,
a development build of `bg.taxfiller.client` installed on it (`pnpm mobile:dev -- --dev-client`, the sign-in cannot finish in Expo
Go, see "Real phone" above), the local stack with identity's issuer set to an address the device reaches (`IDENTITY_ISSUER`, as
there), `documents.camera_scanner` on and the document-service scan worker for flow 03, an AVD with a back camera
(VirtualScene or Webcam0), and a synthetic account (an `@example.test` address made through the web sign-up) in
`E2E_MOBILE_EMAIL` and `E2E_MOBILE_PASSWORD`. The runner passes them as `MAESTRO_EMAIL` and `MAESTRO_PASSWORD`; no credential is in a file.

```bash
pnpm mobile:e2e                      # checks what is missing and says so (exit 2), else runs all flows
pnpm mobile:e2e -- --flow 02         # one flow; --device <id> for several devices; --dry-run prints and runs nothing
pnpm mobile:e2e:check                # offline, no SDK: YAML valid, app id, sub-flow files, every `id:` still in src (CI-safe)
```

`scripts/maestro-run.mjs` never installs, starts or stops anything. Ids are the app's own `testID` values; the identity page is not
the app's, so the flows find its fields by their visible text (Bulgarian or English). Not verified: every step on a device (the
Chrome first-run prompts, the permission dialog texts, the sign-in redirect, the camera shot, the scan read and the check screen),
and whether Maestro matches `id:` to React Native `testID` on this build (it does on Android through the resource id). Missing
testIDs that would make the flows sturdier: the e-mail and password fields and the submit button on identity's page (not in
this app), and the shutter result tile. Two ids exist for the flows: `document-tile-<index>` (position in the documents list from 0, on the
tile's wrapper; the tiles also keep `tile-<key>`) and, on Home, `start-return` or `continue-return` on the wrapper of the main
button (the button keeps `start-interview` for the browser specs).

## Phone and web

One codebase for the phone and the web; no separate native apps. The reasons, the sessions on each target,
deep links, offline rules, testing and release are in [ADR 0001](../../docs/adr/0001-one-react-native-codebase.md).
Platform-specific code stays in the adapter layer (`src/platform/`, planned in MB02).

## Product analytics (OP03, web only)

`src/features/analytics/`: `PageViewTracker` (root layout) sends one `POST /api/analytics/view` with `{route}` per
opened screen, where `route` is the Expo Router template of `useSegments()` (groups dropped, `/cases/[id]`), never the
address. It sends only on the web, with flag `ops.product_analytics` on, without Do Not Track or Global Privacy
Control, and when the cookie choice allows the `analytics` purpose (so `cookies.consent_banner` must be on too). The
same template twice in a row is one call; errors are ignored; nothing is stored. The template rule copies the BFF's
(`apps/bff/src/models/pageView.ts`): change both and the table in `test/pageViews.test.tsx` together. The phone
build (`usePageViews.native.ts`) sends nothing. Owner decisions and install: [Umami README](../../deploy/platform/umami/README.md).

## Layout

- `src/app/` screens only (Expo Router). The questionnaire has one address per question:
  `interview/index.tsx` redirects to the current question, `interview/[key].tsx` is
  `/interview/<questionKey>` (`/interview/done` when everything is answered).
- `src/features/<feature>/{components,hooks,api,model}`: `questionnaire` (screens, step hook,
  routing and stage helpers), `guide` (Mara the illustrated guide), `flags` (`useFlag`: values from the BFF at `/api/v1/flags`,
  static defaults while loading or offline; see [flags/README.md](../../flags/README.md)).
- `src/components/` shared UI (answer tile, buttons, fields); `src/theme/tokens.ts` design tokens;
  `src/i18n/messages.ts` bg and en text (translators work from exported XLIFF or CSV files, not the code: [translations](../../docs/engineering/translations.md)).
- Older folders `src/interview`, `src/documents` move into `features/` as they are touched.

## Tests

Two vitest projects, each runnable alone; `pnpm --filter @taxfiller/client test` runs both (web first):

| Project | Command                                       | Config                    | Runs                                                                                    |
| ------- | --------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------- |
| web     | `pnpm --filter @taxfiller/client test:web`    | `vitest.config.ts`        | every test in `test/` except `test/native/`                                             |
| native  | `pnpm --filter @taxfiller/client test:native` | `vitest.native.config.ts` | `test/native/*.test.ts(x)` and the web tests listed in `test/native/sharedWithPhone.ts` |

**Web project.** Component tests render the real components through react-native-web and `react-dom/server`
(`vitest.config.ts` aliases `react-native`; `test/stubs/` replaces the native-only packages).

**Native project.** The same components and the phone adapters, resolved the way Metro resolves them for a phone:
`.android.*` and `.native.*` files before the plain file, never `.web.*` (so `defaultAdapters.native.ts`,
`saveFile.native.ts`, `useFrameMode.native.ts` and the other `.native` files are the ones that load). `react-native` is
aliased to `test/stubs/react-native-native.ts`: react-native-web's components, but `Platform.OS` is `android` (a test may
set it to `'ios'` and must set it back) and `Appearance.setColorScheme` exists. Nothing needs a device or an emulator.

- **Which tests run there.** (1) Everything in `test/native/`: one file per phone adapter (`secureStorage`, `biometrics`,
  `camera`, `files`, `scanner`, `share`, `haptics`, `push`, `oauth`, `liveEvents`), `platformSelection.test.tsx` (the
  `.native` files and connectivity), `adapterParity.test.ts` (phone and web adapters have the same members, except those
  `types.ts` marks optional with `?`) and `platformFiles.test.ts` (every `.native.ts(x)` has a plain or `.web` sibling that
  exports the same names). (2) The web tests named in `test/native/sharedWithPhone.ts`. A test goes on that list when it is
  about what a person does on a phone (questionnaire, documents and capture, upload queue, home, finish, deep links, theme
  and touch layout), asserts no browser-only behaviour (keyboard shortcuts, skip links, print, cookies, drag and drop,
  memory-only storage, legal footer) and passes in both projects without a platform branch. The firm's desktop screens
  stay web only. Running all of `test/` twice would double the time for no new information.
- **Expo modules.** The phone adapters load their module with `require()` when called. Node's `require` ignores bundler
  aliases, so `test/setupNative.ts` answers those requests (`Module._load`) from `test/stubs/native/modules.ts`: one fresh
  set of `vi.fn()` stubs per test, read in a test with `nativeStubs()` (for example
  `nativeStubs().secureStore.getItemAsync.mockResolvedValue('x')`). Stubbed today: expo-secure-store,
  expo-local-authentication, expo-image-picker, expo-document-picker, expo-image-manipulator, expo-file-system,
  expo-haptics, expo-sharing, expo-notifications, expo-camera, expo-auth-session, expo-constants. expo-web-browser is not
  stubbed: no adapter loads it (the sign-in goes through expo-auth-session).
- **Add a stub.** When an adapter starts to `require('expo-something')`: add its stand-in to `createNativeModuleStubs()`
  in `test/stubs/native/modules.ts`, its package name to `moduleRegistry()`, then write the adapter test in `test/native/`
  against `nativeStubs().yourModule`. A package that only the aliases need (a view library `import`ed by the app) goes
  into `vitest.native.config.ts` `alias` and, if a CommonJS file `require`s it, into `ALIASED` in `test/setupNative.ts`.
- **Add an adapter or a `.native` file.** Its test goes in `test/native/`; `adapterParity` and `platformFiles` already
  fail when the two sides differ.

Representative set on both projects: app lock (`appLock`), question flow (`questionScreen`, `questionTypes`, `interview*`), upload queue (`uploadQueue`, `uploadLeftovers`). Web-only on purpose, with the reason in `sharedWithPhone.ts`: `signInMethods` (browser sign-in page) and `nativeSignIn` (asserts the web build has no token session); phone sign-in is covered by `test/native/oauth.test.ts` and Maestro flow 01. The Playwright `mobile` project (375x812) runs the `@smoke` flows at phone size (`pnpm --filter @taxfiller/e2e smoke --project=mobile`).

Not covered here: Maestro flows (Q07, see "Maestro flows" below; written, not run) and the phone-size Playwright
flows (`packages/e2e`, item Z).
`test/contrast.test.ts` recomputes the WCAG contrast of the design's colour pairs from the tokens.
Tests that need real click and key events start with `// @vitest-environment jsdom` and render with
`renderDom` from `test/dom.tsx` (Testing Library); the others use `html` from `test/render.tsx`.

## Home, section breaks, help and keyboard

- **Home** (`features/home`): `HomeBody` draws the five stages from the BFF's `GET /api/v1/home`;
  "Continue" goes to `hrefForNext(home.next)`, the place the server names (Start before anything is done).
- **Section break** (`SectionBreakGate`, `SectionBreakScreen`): before the first question of a block, once
  per session, after a block was finished. It names the finished and the next block, shows the
  provisional amount (`EstimateBanner`, only once the engine has an income card) and the reliefs the
  engine found so far (`ReliefsFound`, only when the reliefs card has lines), both from one read of
  `GET /v1/cases/{id}/review` (`useReviewPeek`). If that read fails the screen says so and Continue still
  works. The gate wraps both the one-question screen and the desktop block page.
- **"Why do we ask?"** (`HelpSheet`): bottom sheet on phones, side panel from 1024 px; Close, backdrop and
  Escape close it. A "Not sure" option is shown last and quieter.
- **Identifier questions** (`IDENTIFIER`, `kinds` of EGN, LNCH, EIK): `IdentifierField` takes digits only, as long as the longest allowed kind; `interview/identifiers.ts` checks length and checksum (same rules as jurisdictions/bg's `BgIdentifiers` and `packages/test-data`) before sending, and never logs the value. Error codes: `identifier_digits_only`, `identifier_length`, `identifier_checksum`.
- **Keyboard on web** (`interview/keyboard.ts`): digits 1 to 9 pick an answer, Enter continues; Enter in an
  input or on another button keeps its own meaning.

## Release path (R01, R04, MB10)

Nothing here runs `eas build`, `eas update` or logs in to Expo: the owner does that, once, when they agree to
upload anything to Expo's cloud. The files are ready for it and `pnpm --filter @taxfiller/client release:check`
(also part of the client tests, `test/releasePath.test.ts`) keeps them consistent.

| Build profile (`eas.json`) | Channel   | `APP_ENV` | Update URL variable        | Use                                    |
| -------------------------- | --------- | --------- | -------------------------- | -------------------------------------- |
| `development`              | `dev`     | `dev`     | `EXPO_UPDATES_URL_DEV`     | dev client, internal, simulator build  |
| `preview`                  | `staging` | `staging` | `EXPO_UPDATES_URL_STAGING` | internal test builds (APK)             |
| `production`               | `prod`    | `prod`    | `EXPO_UPDATES_URL_PROD`    | store builds (app bundle, iOS archive) |

**Configuration.** `app.json` holds the static fields (name, icons, plugins). `app.config.js` adds, from the
environment: `updates` (the manifest URL of the environment and the `expo-channel-name` header; without the URL
updates stay off, so `expo start` and local builds never reach out), `runtimeVersion`, `extra.appEnv`, and when set
`EAS_PROJECT_ID` (`extra.eas.projectId`) and `EXPO_OWNER` (`owner`). No account id, project id or URL is in the repository;
set the variables in the shell or as EAS environment variables for the profile (`eas env:create`) when the owner has
created the Expo project. The logic is in `release/releaseConfig.js`, the channel table in one place (`PROFILES`).

**Runtime version and the minimum version (PV16).** `release/release.json` holds `minimumVersion`. It is both the
`runtimeVersion` of every build and the value to set in the flags `client.min_version_ios|android|web` (variants in
`flags/registry.yaml`). An over-the-air update only reaches builds with the same runtime version, so it can carry
JavaScript and assets but never a native change. When a change is native (a new Expo module or plugin in `app.json`,
an SDK upgrade, permissions, icons or splash in the binary) or the API breaks older apps:

1. bump `expo.version` in `app.json` (for example `0.1.0` to `0.2.0`);
2. set `minimumVersion` in `release/release.json` to that version;
3. add the version to the `variants` of the three `client.min_version_*` flags in `flags/registry.yaml` if it is not there;
4. build and submit the new binaries (`eas build --profile production`, by the owner);
5. only after the stores serve it, raise the flags to the same value so the BFF answers 426 to older apps (`/update-app`).

`release:check` fails when `minimumVersion` is newer than `expo.version`, is missing from a flag's variants, when a
profile's channel or `APP_ENV` is wrong, or when `app.json` carries an update URL, owner or project id.
Publishing an update (owner only): `eas update --channel <dev|staging|prod> --message "..."`; the channel decides which builds get it.

**Icons and splash.** Sources are SVG files in `assets/source/` in the design language (Indigo ground, white sheet,
Sun-gold tick, Paper and Night splash backgrounds from `src/theme/tokens.ts`). `pnpm --filter @taxfiller/client
assets:generate` renders the PNGs `app.json` refers to with `scripts/lib/svgRaster.mjs` (no dependencies; supports
`rect`, `circle`, `polygon` and `data-erase`). Edit the SVG, regenerate and commit both. The Android adaptive icon keeps
its mark inside the 66 percent safe zone; the splash plugin is added in `release/splash.js`.

## Performance (R09)

Measured 2026-12-18 with `expo export --platform web` (output outside the repository), gzip level default.
`pnpm budget:startup` (MB09, `startup-budget.json`) keeps watching what a first visit downloads, the entry and all
JavaScript; `pnpm budget:hermes` (MB07) does the same for the Android Hermes bundle. The table below is the R09
state; the MB07 trim that followed is at the end of this section.

**Start time (web bundle, before any R09 change; no change made to the bundle in R09).**

| Chunk                                    | Raw             | Gzip       | What is in it                                                                                                               |
| ---------------------------------------- | --------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| `entry-*.js`                             | 1103 KB         | 291 KB     | Framework only: expo-router 444 KB, react-native-web 310 KB, react-dom 204 KB; our `src/app` is 12 KB                       |
| `__common-*.js` (loaded by `index.html`) | 1365 KB         | 309 KB     | i18n catalogues 613 KB, `features/firm` 181 KB, query-core 65 KB, questionnaire 56 KB, react-native-svg 54 KB, finish 51 KB |
| 83 route chunks                          | 1 to 50 KB each | 1 to 18 KB | camera 46 KB, account 47 KB, root `_layout` 50 KB (fonts), interview `[key]` 30 KB                                          |
| All 85 files                             | 3088 KB         | 808 KB     |                                                                                                                             |

Findings: every route is already an async route (one chunk each), so there is nothing heavy of our own in
the entry. What a first visit downloads is entry plus `__common`, about 600 KB gzip. The one big
avoidable item is the message catalogues: all of them (client, firm, records, account, ...) are merged
into one object by `i18n/messages.ts`, and `translate` is synchronous, so they sit in `__common` for
every person although a person who files a return never needs the firm texts. Not changed in R09:
loading them lazily needs an async catalogue registry (register firm catalogues from the firm route
chunk, `MessageKey` types kept), which touches `messages.ts` and the firm workspace that other work is
changing. Left as the next step (estimated saving: the firm, records and CRM catalogues, roughly a third of
the 613 KB). No charts or PDF library is bundled on the client.

**First-load trim (MB07, 2026-12-19).** What a first visit to `/` downloads (the scripts of `index.html`, the root
layout and index chunks and the shared chunks they need) went from 677 KB to 466 KB gzip:

- `metro.config.js`: the minifier keeps non-ASCII text as UTF-8 (`ascii_only: false`); Metro's default wrote each
  Cyrillic letter as `\uXXXX` (6 bytes for 2). The page declares UTF-8, which is what browsers use for its scripts.
- `app.json` `experiments.chunking.mode: "granular"` (Expo SDK 58, web only): code shared by several routes goes in
  `__shared-*` chunks grouped by the routes that use it, not in one `__common` chunk every page loads. The firm
  workspace's code now loads with the firm routes. More, smaller files: all JavaScript is 198 files, 925 KB gzip.
- The firm workspace's text (`i18n/firmTables.ts`, 20 tables) is added to `messages` by `i18n/firmCatalog.ts`, which the
  firm shell imports; `test/firmCatalog.test.ts` checks that no module a non-firm route imports uses one of its keys.

**More area text out of the first load (2026-12-29).** The same pattern now covers the portal (`portalCatalog.ts`), the
text the firm workspace and the portal share (`firmPortalCatalog.ts`) and the text about CSV files (`csvCatalog.ts`):
first load 528,799 to 510,730 bytes gzip. `totalGzipBytes` and the two Hermes budgets were set again to the measured
size plus 10 %, after the firm workspace and portal features.

**Text of single features out of the first load (2027-01-01).** The screens for the rights and duties after the legal
review had taken the first load from 510,730 to 526,078 bytes gzip, over the limit of 514,048. The text of the paid plans
(`planCatalog.ts`), the phone and notification settings and the unsubscribe page (`settingsCatalog.ts`), a record's panel
(`recordCatalog.ts`), a firm's public page (`publicPageCatalog.ts`) and approval by link (`approvalLinkCatalog.ts`) now
loads with the screens that show it, and the rest of the portal's text with the two shells: 508,274 bytes in 46 files, entry
313,883, all JavaScript 1,452,148 (334 files), Hermes 3,423,319. No limit changed. `test/firmCatalog.test.ts` pins what the
first load may hold.

Next candidates: the text of the finish screens (`finishMessages.ts`, about 5 KB gzip; its `error.*` lines must stay),
and the English text (about 25 KB gzip of the first load), which could load when someone switches language.

**Start-up re-measured (R09, 2026-12-19).** `expo export --platform web` (offline, works) gives, on the current tree: first
load 455 KB gzip (34 files), entry 1218 KB raw / 296 KB gzip (framework: expo-router, react-native-web, react-dom), all
JavaScript 928 KB gzip (200 files); `startup-budget.json` (514 KB first load, 329 KB entry, 1042 KB total) is unchanged
and passes. The largest first-load file is a shared chunk of 99 KB gzip: query-core, `api/client.ts` and the
merged message catalogues (`messages.ts`, account, finish, delegation, portal). Making those catalogues load per
feature needs an async catalogue registry because `translate` is synchronous; not done, it touches every
screen's first render and the catalogue tests (next step, with the English split above). Native start: the
root layout renders nothing while the five font files load, which showed a blank frame after the OS splash;
`startup/splash.ts` now holds the native splash (`holdSplash`, at module load) and `_layout.tsx` hides it
when the fonts are ready (`releaseSplash`); on the web both calls do nothing (`test/splash.test.ts`). No other
awaited work sits before the first render on native (session restore runs in effects in `providers.tsx`).
Fonts still block the first web render (no reflow); a `font-display: swap` start is a design choice, not taken.

**Question transition.** The server picks the next question, so the client cannot prefetch it; but the
answer's own response carries the next step, which `stepMemory` hands to the next address
(`putHandoff` / `takeHandoff`), so going forward needs no second request. R09 closes the remaining gap:
the new screen used to render one "loading" frame before its effect took the hand-off. `peekHandoff`
now lets `useInterviewStep` start in the ready state with the step, so the next question is in the first
render and no request is made (`test/interviewTransition.test.tsx` counts the rendered states and the
`/interview` requests; without a hand-off, e.g. a deep link, it still shows loading and asks once).
Back and "open an answered question" ask the server (`?at=`), by design.

**Upload on slow networks.** Already in place: the image is downscaled before upload
(`platform/*/imageDownscale`), the queue shows progress, retries a transient failure (no connection, 5xx, 429) up to 5 times with exponential backoff and jitter, keeps the file for "Try again", survives a restart
(encrypted persistent queue) and lets the person cancel. Added in R09: a stall timer in
`putWithProgress` (`UPLOAD_STALL_MS`, 30 s without a single progress event aborts the transfer as "no
connection", which the queue then retries). It is a stall timer, not a total one, so a slow but moving
upload is never cut off. Not done: resuming from the byte where it stopped. The object store takes one
presigned PUT per document (contract `createDocument`), so a retry sends the file again from zero; resumable
upload needs a multipart or tus-style ticket in the contract (not decided). Tests with fake timers:
`test/uploadStall.test.ts`.
