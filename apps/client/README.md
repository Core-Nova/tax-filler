# client

One React Native + Expo codebase for iOS, Android and web: the tax-user flow (interview, documents) and,
later, the accountant console. Contract and rules: [SKILL.md](SKILL.md).

## Run, test

```bash
pnpm --filter @taxfiller/client web         # web app on http://localhost:8082
pnpm --filter @taxfiller/client start       # Expo dev server
pnpm --filter @taxfiller/client android     # needs the Android SDK (not installed here)
pnpm --filter @taxfiller/client export:web  # static web build
pnpm --filter @taxfiller/client test        # vitest run
pnpm --filter @taxfiller/client typecheck   # tsc --noEmit
```

Do not set `CI=1` for the web command: Expo then stops watching files and serves the old bundle. After
adding route files under `src/app`, restart with `--clear`. The web app needs the BFF on :8080.
Image: `apps/client/Dockerfile` (nginx config `infra/docker/client-nginx.conf`).

## Configuration

- `EXPO_PUBLIC_BFF_URL`: address of the BFF; empty means same origin (build argument of the image).
- App metadata: `app.json`.

## Layout

`src/app` (routes and screens), `src/api`, `src/components`, `src/documents`, `src/interview`,
`src/i18n`, `src/theme`. Target structure `src/features/<feature>/` is described in the
[code guidelines](../../docs/engineering/code-guidelines.md).
