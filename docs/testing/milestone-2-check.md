# Milestone 2 check (J19)

Date: 2026-12-18. Code: commit a8aefd9 (clean copy, dev stack web :8082, BFF :8080, Mailpit :8025). Synthetic data only
(`packages/test-data`).

The to-do text of J19 was not found in the repository; the check was run as: on phone and desktop layouts, answer the full
questionnaire as an employee with two children, enter the employer certificate, fill in the details, review, prepare;
everything readable, usable with keyboard and screen reader, both languages, no console errors, no layout breaks.

## How it was checked

`packages/e2e/tests/milestone-2.spec.ts` (Playwright, Chromium; `mobile` project 375 x 812, `desktop` 1280 x 800) walks the
journey in Bulgarian: welcome, sign-up, the mail from Mailpit, sign-in, Home, every question of the employee path (S1, S2, E1,
E4, E5, S4, S3, L1, L2 and the rest to "Готово с този раздел"), documents, the typed employer certificate (sheet and form),
Your details with two children, review, prepare, and the PDF (read through the BFF). It then switches to English and visits
Home, the first question, documents, details, review, finish and account. 36 screens per layout. On each screen it checks:
sideways scroll, text outside the window, clipped text, controls without an accessible name, targets under 24 px, axe-core
(WCAG 2.2 A and AA, no rule off), words of the wrong language and raw keys, the Tab order (up to 40 presses: ring, in view),
and takes a screenshot. It also records console errors and warnings, failed requests and HTTP answers of 400 or more.
The review amounts and the PDF are asserted as euro, with the arithmetic of M15 (relief 6 135,50; base 17 864,50; tax
1 786,45; refund 213,55 EUR).

Not done by hand: the built-in browser pane was not used for the walk (about 70 screens in four combinations by hand would
have been slower and less exact); the Playwright run covers the same steps and its screenshots were looked at (phone: question,
documents, certificate form, review, prepared; desktop: review, details). A screen reader (NVDA, VoiceOver) was not run:
accessible names, roles and the Tab order are checked from the accessibility tree instead. Document upload with a real file
is covered by `documents-desktop.spec.ts` (Z03), not repeated.

## Results

| Check                                                                                                                                                                                        | Phone           | Desktop         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | --------------- |
| Journey sign-up to prepared return, PDF opens (200, `%PDF`)                                                                                                                                  | pass            | pass            |
| Amounts in euro for 2026, no BGN amount on review, PDF in euro                                                                                                                               | pass            | pass            |
| No sideways scroll, nothing outside the window                                                                                                                                               | pass            | pass            |
| No clipped or ellipsised text                                                                                                                                                                | pass            | pass            |
| Every control has an accessible name                                                                                                                                                         | pass            | pass            |
| Touch targets at least 24 px                                                                                                                                                                 | pass            | pass            |
| Tab order sensible, visible focus ring, focus in view (welcome, sign-up, Home, 3 questions, section end, documents, certificate form, details, review, English Home, question, review, form) | pass            | pass            |
| axe, WCAG 2.2 A and AA, 36 screens                                                                                                                                                           | 1 critical (D1) | 1 critical (D1) |
| Bulgarian screens: no English words, raw keys, placeholders                                                                                                                                  | 1 defect (D2)   | 1 defect (D2)   |
| English screens: no Bulgarian words                                                                                                                                                          | pass (see note) | pass (see note) |
| Console errors and failed requests                                                                                                                                                           | minor (D3, D4)  | minor (D3, D4)  |

Note: the scan flags "Test Employer" (typed by the test), the children's names "Мила", "Иво", "Тестов" (typed by the test) and the
related word fragments on Bulgarian and English screens; these are user input, not defects.

## Defects

| Id  | Severity             | Screen                                                        | Layout | Defect and steps                                                                                                                                                                                                                                  | Status                                                                                                                                                                                                               |
| --- | -------------------- | ------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | High (axe: critical) | Documents, "add a document" sheet                             | both   | `aria-allowed-attr`: the sheet used `aria-modal` (from `accessibilityViewIsModal`) on a plain view without a role. Steps: Documents, open "Служебна бележка от работодател".                                                                      | Fixed: the sheet is `role="dialog"` with the document title as its name (`apps/client/src/documents/CaptureSheet.tsx`); test in `apps/client/test/cameraScreen.test.tsx`. Re-run axe after the dev stack is rebuilt. |
| D2  | Medium               | Review, "Облекчения" card (and "Relief: children" in English) | both   | The line reads "Облекчение: children": the rule pack has no label for `relief.children` and falls back to the template `relief` with the raw key. Steps: employee with two children, open Review. Likely the same for `relief.children_disabled`. | Open: needs a label in `services/tax-engine/.../rulepacks/BG/<year>/messages.yaml` (2025 and 2026) and a rule-pack test that every relief line has its own label. Not in apps/client.                                |
| D3  | Low                  | Home of a citizen                                             | both   | The client asks `GET /api/firm/v1/me` and `GET /api/portal/v1/home` after sign-in; both answer 404 for a plain citizen, each shown as a red "Failed to load resource" console error (3 times each in one run).                                    | Open: answer 204/empty or do not ask when the role is not accountant or portal (BFF or client; portal and accountant workspace files are being edited by others).                                                    |
| D4  | Low                  | Welcome, verify-email                                         | both   | `GET /api/v1/me` answers 401 before sign-in (expected, but logged as a console error); the identity pages send `Permissions-Policy: interest-cohort`, which Chrome warns is an unrecognised feature.                                              | Open: drop the `interest-cohort` token from the identity header (it is obsolete).                                                                                                                                    |
| D5  | Low                  | Documents, phone                                              | phone  | "Add another: Employer certificate" wraps to two lines inside the pill and is left-aligned while "Add something else" is centred.                                                                                                                 | Open, cosmetic.                                                                                                                                                                                                      |
| D6  | Low                  | Question screen, phone, after Tab to an option                | phone  | The option list scrolls under a header band; a blank strip about 80 px high shows where the question heading scrolled out (looks like missing text in a screenshot, nothing is lost).                                                             | Open, cosmetic; consider scrolling the heading with the page or filling the band.                                                                                                                                    |

No console errors came from the app code itself (no `pageerror`, no React warnings). One aborted request
(`review`, `ERR_ABORTED`) happened when the page navigated while loading, which is harmless.

## Verdict

Milestone 2 is met for function and layout: the employee journey with two children runs end to end on phone and desktop in both
languages, amounts are in euro, the PDF opens, nothing overflows or is clipped, and the keyboard order and focus ring are
correct. The accessibility target (axe clean) was missed by one critical finding, fixed here (D1) but not yet re-run against a
rebuilt stack; D2 is the one user-visible text defect and belongs to the tax-engine rule packs.

Re-run: `pnpm --filter @taxfiller/e2e exec playwright test tests/milestone-2.spec.ts` (needs the local stack); output in
`packages/e2e/test-results/j19`.
