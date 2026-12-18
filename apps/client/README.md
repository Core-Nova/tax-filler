# apps/client

Expo (React Native) app for iOS, Android and web, one codebase. Rules and contract: [SKILL.md](SKILL.md).

## Run on macOS, Linux or Windows

Web on port **8082**. Needs Node 22 and pnpm, `pnpm install` at the root, and the BFF on :8080 (`pnpm dev:stack` starts
both). Never set `CI=1` for the web app: Expo then stops watching files.

| Goal                         | Command                                                                                                                                                                           | Where                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Web app                      | `pnpm --filter @taxfiller/client web`                                                                                                                                             | any OS                                     |
| iOS simulator                | `pnpm --filter @taxfiller/client ios`                                                                                                                                             | macOS with Xcode only                      |
| Android emulator             | `pnpm --filter @taxfiller/client android`                                                                                                                                         | any OS with Android Studio and an emulator |
| Real phone                   | `pnpm --filter @taxfiller/client start`, then scan the QR code with Expo Go; set `EXPO_PUBLIC_BFF_URL` to your computer's network address, for example `http://192.168.1.20:8080` | any OS                                     |
| Tests and type check         | `pnpm --filter @taxfiller/client test`, `pnpm --filter @taxfiller/client typecheck`                                                                                               | any OS                                     |
| Container image (web, way B) | `docker build -f apps/client/Dockerfile -t taxfiller/client:dev .` from the root; on Windows `pnpm vm docker-build-all.sh client`                                                 | any OS                                     |

After adding route files, restart the web app with `--clear`. Set-up of the tools: [root README, Getting
started](../../README.md#getting-started).

## Run

```
pnpm --filter @taxfiller/client web      # web on port 8082 (never set CI=1)
pnpm --filter @taxfiller/client test     # vitest: logic and component tests
pnpm --filter @taxfiller/client typecheck
pnpm --filter @taxfiller/client depcruise  # layer rules and cycles (CE03), baseline in .dependency-cruiser-known-violations.json
```

The BFF is expected at `EXPO_PUBLIC_BFF_URL` (default `http://localhost:8080`).

## Phone and web

One codebase for the phone and the web; no separate native apps. The reasons, the sessions on each target,
deep links, offline rules, testing and release are in [ADR 0001](../../docs/adr/0001-one-react-native-codebase.md).
Platform-specific code stays in the adapter layer (`src/platform/`, planned in MB02).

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

Component tests render the real components through react-native-web and `react-dom/server`
(`vitest.config.ts` aliases `react-native`; `test/stubs/` replaces the two native-only packages).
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
`pnpm budget:startup` (MB09, `startup-budget.json`) keeps watching the entry size.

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
