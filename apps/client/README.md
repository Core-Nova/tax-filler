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
  `src/i18n/messages.ts` bg and en text.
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
