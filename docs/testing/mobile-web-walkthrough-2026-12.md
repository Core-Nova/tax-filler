# Mobile web walkthrough (MB04, MB12, R12)

Date: 2026-12-20. Owner decision of the same day: the phone checks run in the mobile web UI (the Expo web app at phone
size), not in a native build. Dev stack (`node scripts/dev-stack.mjs --e2e`), web app on :8082, BFF on :8080, Chromium
through Playwright. Synthetic data only (`packages/test-data`, `packages/e2e/tests/firm/world.ts`).

## What was run

| Run                                                                                                                        | Result                                                   |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `pnpm e2e --project=mobile` (whole suite, 375 x 812)                                                                       | 53 passed, 62 skipped, 23 failed (see below)             |
| the whole `tests/firm` folder, `repeaters` and `privacy-no-tracking`, rerun with `dev-admins.env` (git-ignored, copied in) | 41 passed, 1 failed (`repeaters.spec.ts:55`), 11 skipped |
| `repeaters.spec.ts:55` after the fix below, and the new walkthrough specs (taxpayer, firm and portal)                      | passed                                                   |
| desktop and phone: journeys, milestones 1 and 2, layouts, desktop frame, documents, firm v2, month end                     | 96 passed, 29 skipped, 1 failed (axe, see gap MB19)      |
| `node --test scripts/mobile-dev.test.mjs`                                                                                  | 10 passed                                                |

The first mobile run failed in 21 firm specs and one privacy spec only because `dev-admins.env` was not in the worktree (the
firm world needs the dev admin to create a firm); the 23rd failure was `repeaters.spec.ts:55`. Skips are the specs of the desktop project (desktop frame, documents-desktop), cluster-only and Google specs.

New specs (`mobile` project only, they skip themselves on desktop): `tests/mobile-walkthrough.spec.ts` (taxpayer) and
`tests/firm/mobile-walkthrough.spec.ts` (firm partner, then a client's contact in the portal). Both use `tests/mobile-audit.ts`:
on each screen sideways scroll (also anything drawn past the right edge, because the app scrolls inside its own container),
text cut off by its own box (ellipsis too) and controls under 44 x 44 px; with `MB_SHOTS=<folder>` every screen is also
photographed twice, as the window shows it and whole. `MB_MIN_TARGET=60` makes the check fail on purpose (done once, to prove
it sees small controls). The screenshots were looked at one by one.

## Results per journey

**Taxpayer (employee with two children), 16 screens:** welcome, Home, first question, "Готово с този раздел", documents (typed
certificate), your details with two children, prepared, review, account, security, notifications, phone, history, help, support,
data access. No sideways scroll, no cut-off text, no control under 44 px. The questions, answer buttons, the details form and the
review read well at 375 px. The existing journey specs (employee, freelancer, document upload, milestones 1 and 2) pass on phone
and desktop.

**Firm (partner), 12 screens:** Today, Inbox, Clients, Calendar, More, Pipelines, Documents, Billing, Time, Reports, Team,
Settings. No sideways scroll and no small control. Defects found: the bottom tab labels were cut ("Входя...", "Кален...") and the
search button showed "Ctrl+K" on a phone; both fixed. The boards, all-client documents and reports show the "open on a computer"
note with a link to send (ADR 0001), as designed. The existing phone specs (Today, Inbox reply, calendar agenda and answer, board
note) pass.

**Client portal (contact), 6 screens:** Home, Documents, Messages, Invoices, Proposals, Account. No sideways scroll, no small
control. The six tab labels were cut to three letters ("Нач...", "Док..."); after the fix three of six fit, three still do not
(gap MB13).

**Not walked at phone size in this run:** the accountant-mode screens of a taxpayer's own accountant (`/accountant/*`), the
camera and share flows (need a device), sign-in on a real phone over the LAN (no phone here; steps in `apps/client/README.md`).

## Fixes made

- `pnpm mobile:web` (MB04): serves the web app on the LAN address for a phone browser; prints the settings the stack needs
  (`IDENTITY_ISSUER`, `APP_URL`, `PUBLIC_URL` on the host address, because the BFF allows CORS and redirects only for its own
  `APP_URL`), sets `EXPO_PUBLIC_BFF_URL`; README steps in `apps/client/README.md`; unit test in `scripts/mobile-dev.test.mjs`.
- Bottom tab bar (firm and portal): the item and label margins cut labels; they now have the whole item
  (`apps/client/src/components/tabBarOptions.ts`, test in `apps/client/test/tabBarOptions.test.ts`); a six-item bar uses 11 px.
- The search button names the shortcut ("Ctrl+K") only in the wide frame, not on a phone (`SearchHost.tsx`).
- `repeaters.spec.ts`: the stored list was read before the delete reached the service (slower on a phone-size page); it now polls.

## Status of the to-dos (not complete)

- MB04 is open: `pnpm mobile:web` and its steps exist and the address and settings logic is unit tested, but nobody has opened the web app on a real phone over the LAN (firewall, router, sign-in round trip). Needs the owner's phone (MB18).
- MB12 is open: phone-size web was walked by script; the walkthrough on a real Android phone was not done and cannot be done on this machine (no Android SDK, emulator or phone). Gaps are proposed as MB13 to MB20 below.
- R12 is open: web at phone size and the existing desktop specs were run; the Android app was not (not possible here), and the gaps below are not yet to-dos in the task list.
- Not re-run after the last edits: the Playwright specs, which need the dev stack. Run `pnpm e2e --project=mobile tests/mobile-walkthrough.spec.ts tests/firm/mobile-walkthrough.spec.ts tests/repeaters.spec.ts` with the stack up (`node scripts/dev-stack.mjs --e2e`).

## Remaining gaps (proposed to-dos)

- [ ] MB13. Portal tab bar on a phone: six tabs leave 62 px each and "Документи", "Съобщения", "Предложения" are still cut. Options: short labels with the full text as accessible name, or Proposals and Account under one "More" tab. Then empty the known list in `tests/firm/mobile-walkthrough.spec.ts`.
- [ ] MB14. The legal footer (terms, privacy, cookies) stands under the bottom tab bar on every firm and portal screen and takes about 120 of 812 px; on a phone move it into More / Account.
- [ ] MB15. Firm Calendar on a phone: week, layer and navigation buttons fill about 60 % of the first screen before the first item; fold them into one filter menu and a header with previous / next.
- [ ] MB16. Firm Inbox on a phone: the "time for first reply" field and its buttons sit above an empty list; move them to Settings.
- [ ] MB17. Raw or empty values on phone screens: the Time week card prints the status code "open" untranslated; the portal Account screen starts with an empty unlabelled field.
- [ ] MB18. Verify `pnpm mobile:web` on a real phone on the same network (firewall, router client isolation, sign-in round trip: identity must accept the BFF callback at `http://<address>:8080`); record the result here.
- [ ] MB19. Desktop: axe reports `aria-allowed-attr` on `/documents` during the repeaters flow (`repeaters.spec.ts:55`, desktop project, element class `.r-backgroundColor-1niwhzg`); find the element and fix it.
- [ ] MB20. Walk the accountant-mode screens (`/accountant/clients`, `/accountant/workspaces`, invitation accept) at phone size with the same audit.
