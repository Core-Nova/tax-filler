# apps/client

Expo (React Native) app for iOS, Android and web, one codebase. Rules and contract: [SKILL.md](SKILL.md).

## Run

```
pnpm --filter @taxfiller/client web      # web on port 8082 (never set CI=1)
pnpm --filter @taxfiller/client test     # vitest: logic and component tests
pnpm --filter @taxfiller/client typecheck
```

The BFF is expected at `EXPO_PUBLIC_BFF_URL` (default `http://localhost:8080`).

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
