# e2e

Playwright journeys (sign-up and sign-in, employee, freelancer, back-and-change, validation, TLS) in a
real Chromium, with a mobile and a desktop project. Each test registers a fresh user.

## Run

The full local stack must already be running (web :8082, BFF :8080, identity :8081, tax-engine, filing,
Mailpit :8025).

```bash
pnpm --filter @taxfiller/e2e exec playwright install chromium   # once
pnpm e2e                                                        # = pnpm --filter @taxfiller/e2e test
pnpm --filter @taxfiller/e2e test:cluster                       # against https://taxfiller.localhost
pnpm --filter @taxfiller/e2e typecheck
```

## Password-reset limit

identity-service allows 10 password-reset requests per client address per hour, and every e2e run comes from the
same address, so more than about four full runs an hour make `password-reset.spec.ts` time out waiting for the
mail. For a local identity started for e2e runs, raise it with the environment variable
`TAXFILLER_IDENTITY_PASSWORDRESET_PERIPLIMIT=1000` (Spring relaxed binding of
`taxfiller.identity.password-reset.per-ip-limit`); never in a deployed environment.

## Flags and screens between questions

The journeys walk one question per screen, so `fixtures.ts` pins the client flag
`questionnaire.desktop_block_page` off by rewriting `GET /api/v1/flags` in the browser (`PINNED_FLAGS`);
`block-page.spec.ts` turns it on with `test.use({ flags: … })` and runs in the desktop project only.
`pick` and `proceed` pass the section-break screen between blocks ("Готово с „…“", J12) on their own;
after a reload call `passSectionBreak`, because which breaks were seen is kept in memory only.

## Desktop, keyboard, layout and accessibility specs

- `keyboard.spec.ts` (Z02, desktop project): Tab order on Home and on a question, Space ticks a multi-choice answer,
  number keys pick a single-choice answer, Enter confirms a focused answer, to the end of a section.
- `documents-desktop.spec.ts` (Z03, desktop project): uploads a synthetic sample of document-service's golden set
  (`services/document-service/tests/fixtures/sb_45_1.label_value.00.pdf`, made-up values) through the file chooser and
  checks the values beside the page image, the highlight following the field in focus. **Drag and drop is not tested:**
  the taxpayer's documents screen has no drop target (`features/firm/components/dragDrop.ts` is the firm pipeline
  board only).
- `layouts.spec.ts` (Z04, desktop project): welcome, sign-in, home, a question, the block page, documents, review and
  account at 1920 and 1024 pixels wide do not scroll sideways (`desktop.ts`, `expectNoSideScroll`).
- `accessibility.spec.ts` and `firm/accessibility-firm.spec.ts` (Q04, both projects): axe-core through
  `@axe-core/playwright` (pinned to an exact version) with the tags wcag2a, wcag2aa, wcag21a, wcag21aa and wcag22aa and
  **no rule switched off** (`a11y.ts`). A new violation fails the spec; fix the screen, do not exclude the rule.
- Not built yet, so not tested (Z01): the three-column desktop frame with stage list, side panel and drawer. The web
  app is one centred column on desktop (the block page aside).

## Configuration

`E2E_TARGET=local` (default) or `cluster` derives every URL, the session cookie name and Mailpit
(`tests/env.ts`). Cluster mode starts a `kubectl port-forward` to Mailpit in `global-setup.ts` and runs
with one worker because Kong limits `/login`. Details and caveats: [repository README](../../README.md),
section End-to-end tests. The HTML report goes to `playwright-report/` (git-ignored).
