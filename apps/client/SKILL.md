---
name: app-client
description: Rules and structure for the single-codebase client (React Native + Expo → iOS, Android, web) covering the tax-user flow and the accountant console. Use when building screens, navigation, capture, or anything role-dependent in the UI.
---

# apps/client

**Stack:** React Native, Expo (managed workflow, EAS Build/Update), TypeScript,
Expo Router, React Native for Web, TanStack Query, react-hook-form + zod,
i18next (bg, en), expo-secure-store, expo-local-authentication,
expo-camera (live preview, system document scanner) with an in-app document-edge detector in plain TypeScript (no native module, runs in Expo Go).

**Builds alone:** `pnpm --filter @taxfiller/client typecheck` and `pnpm --filter @taxfiller/client test`; it uses only the `workspace:*` packages it declares. CI also runs it when `contracts/`, `flags/` or the tax-engine rule packs change (its contract tests read them).

**API types:** request and response shapes of the BFF come from [@taxfiller/api-types](../../packages/api-types/README.md) (generated from `contracts/openapi/bff.yaml`); do not hand-write a type that mirrors a schema there. The question step (`Step`, opaque in the contract) and the screen-only shapes stay in `src/interview/types.ts` and `src/documents/types.ts`.

**API calls and server state (G08):** reads go through TanStack Query on the typed request layer (`src/api/typed.ts`, types read from `paths` of api-types), keys from `src/api/query/keys.ts`, errors as `ApiError` with the problem `code` shown through `errorText`. New features use it; what is not migrated yet is listed in [src/api/README.md](src/api/README.md). Do not add a hook with `useEffect` + `useState` for a read.

One codebase, three targets. No separate Android and iOS apps; no separate web
app. Platform differences live in `*.native.tsx` / `*.web.tsx` files, kept few.

## Phone and web

The phone app is this code. The decision and its reasons are in [ADR 0001](../../docs/adr/0001-one-react-native-codebase.md).

- Platform code only in the adapter layer: `src/platform/` (MB02: secure storage, camera, files, share,
  clipboard (TX23), biometrics, haptics, push). **Features use `src/platform`, never native modules directly**: they call `usePlatform()`
  and check `available`; an eslint `no-restricted-imports` rule fails the lint for `expo-secure-store`,
  `expo-camera`, `expo-image-picker`, `expo-document-picker`, `expo-sharing`, `expo-local-authentication`,
  `expo-haptics` and `expo-file-system` outside `src/platform`. Outside it, no new `Platform.OS` checks.
  Interfaces in `types.ts`; `web/` (browser APIs, or a no-op with `available: false`) and `native/` (Expo modules,
  loaded lazily with `require`) implementations, chosen by `defaultAdapters.ts` / `defaultAdapters.native.ts`;
  tests inject `createFakePlatform()` from `platform/testing.ts` through `PlatformProvider`. On the web secure
  storage is in memory only (no localStorage; the session is the BFF cookie). The Expo packages the native side
  needs are added to `package.json` with the phone build (MB04).
- Web signs in with the BFF cookie and a CSRF token; the phone signs in with OAuth PKCE (client `taxfiller-mobile`) with
  the refresh token in the keystore (G10, section "Native sign-in").
- Deep links use the `taxfiller://` scheme from `app.json`; no personal or tax data in a URL.
- The admin panel never runs on the phone.
- Tests run in two vitest projects (MB08): `pnpm --filter @taxfiller/client test` runs `test:web` (every test, files as the
  browser resolves them) and `test:native` (`vitest.native.config.ts`: phone file resolution `.android`, `.native`, then
  plain; `Platform.OS` is `android`; Expo modules replaced by `test/stubs/native/modules.ts`). The native project runs
  `test/native/*.test.ts` (every adapter in `src/platform/native` and the `.native.ts(x)` files, plus a test that each
  `.native` file and its web sibling export the same names and that each phone and web adapter has the same members) and the
  web tests listed in `test/native/sharedWithPhone.ts` (rule in README, "Tests"). A new `.native` file or phone adapter needs a
  test in `test/native/`; a new Expo module an adapter loads needs a stub (README, "Add a stub").
- Test on a real phone over the LAN (Expo Go or a development build, MB04); Maestro later (Q07).
- EAS builds and over-the-air updates per environment, gated by the minimum-version check (PV16). Nothing goes to
  Expo's cloud without the owner's approval. Profiles, channels, runtime version and how a native change bumps it:
  [README, Release path](README.md#release-path-r01-r04-mb10).

## Phone security (R02, MB11)

- **Privacy cover and lock** (`src/features/appLock/`): `AppLockProvider` (in `app/_layout.tsx`) watches `AppState`. While the
  app is inactive or in the background it draws a cover with no content (the app switcher picture); after a minute away
  (`LOCK_AFTER_MS`, `model/lockPolicy.ts`, pure and tested with a fake clock) it shows the lock screen when the person
  switched on "Lock the app" (`settings/components/BiometricLockSection`, shown only with the flag and biometrics). The lock
  screen asks for the fingerprint, face or device code (`platform.biometrics`); "Sign in again" signs out and is always
  offered, also when nothing is enrolled. The choice is the keystore entry `taxfiller.settings.biometricUnlock`. Flags:
  `security.biometric_unlock` (default off), `security.screen_privacy` (default on; cover and capture blocking).
- **Screenshots** (`ScreenCaptureGuard`, `platform.screenPrivacy`, expo-screen-capture): blocked on every route except the
  open ones in `model/sensitiveScreens.ts` (sign-in and system screens); an unknown route counts as sensitive, and
  `test/sensitiveScreens.test.ts` fails when a new top-level route is in neither list. On the web both are no-ops.
- **Secrets** only in the keystore (`platform.secureStorage`): `test/secretStorage.test.ts` fails on AsyncStorage, on
  browser storage outside a short allow list, and on a secret-named key written anywhere but the secure storage.
- **Device log**: `console.*` is allowed only in `src/diagnostics/deviceLog.ts` (eslint `no-console` and
  `test/deviceLogs.test.ts`). It writes an event code and at most a number, an error class name or a scrubbed short text
  (patterns equal to the server log pipeline's `log-patterns.json`, a test keeps them equal).
- Certificate pinning: not used, see [ADR 0006](../../docs/adr/0006-no-certificate-pinning-on-the-phone.md).

## Accountant terms and data processing addendum (V46)

- Both texts are legal pages like the others (`/legal/accountant-terms`, `/legal/data-processing-addendum`, public; the
  account screen's Legal section lists them, the footer does not). E-mails link to these addresses.
- The acceptance block is `features/accountantTerms` (`useTermsChoice`, `TermsBoxes`): one unticked box per document, a
  link with the version shown, a message beside a box that is missing on submit; it sends the versions served to this
  person and, after `outdated_version`, reads them again and unticks.
- "Become an accountant" asks for the accountant terms while none are on record (`useAccountantTerms`); a profile that can
  no longer be changed accepts on its own card.
- Firm workspace: `FirmTermsNotice` above every screen while something is missing (a partner: read and accept; others: a
  neutral line; nothing is blocked) and `FirmTermsCard` on Settings, "Firm and profile" (accepted version, day, who).
- The app has no screen that creates a firm; when one is added it uses the same block with both documents.
- Tests `test/firmTerms.test.tsx`, `test/accountantProfile.test.tsx`; e2e `tests/firm/firm-terms.spec.ts`.

## Powers of attorney, private persons' proposals and the public page (V45, V44, V47)

- **Power of attorney** (`features/journey`, `PoaDetail`): the whole `text` in the app's language before the approval,
  the tick, the typed name and the hash of the text shown; "I approve the text" with the line that this is not a
  signature; `content_changed` reads it again and the form starts empty; the copy to save; withdrawal in two steps.
- **A private person's proposal** (`ProposalRespond`, `ConsumerContractPanel`): `consumer.text` above "Order with
  obligation to pay", the two early-start ticks (both or neither), the confirmation to read and save, the withdrawal in
  two steps and its receipt.
- **Public page** (`FirmIdentity`): the whole `trader`, the fee with or without VAT, the firm's privacy information before
  the button, the line that the platform only provides the page with the terms. The platform operator's legal details are
  not in the repository.
- **Firm**: legal details on Settings, "Firm and profile" (`LegalDetailsCard`), the text of a power on its record
  (`PoaTextSection`), a private person's contract and the settlement on the proposal (`ConsumerContractSection`), the
  privacy fields of the public page (the page is saved whole). `clearance_required` has its own line in the firm app only.

## Firm tabs (AX14 first part)

`src/app/firm/` (Today, Inbox, Clients, Calendar, More, plus the hidden record route) and `src/features/firm/`. The
layout is reached only when `GET /api/firm/v1/me` succeeds (`FirmEntry` on the home route, `FirmShell` in the layout);
no client flag exists for it, the call is the gate. Screens read the BFF firm module through `FirmApi` (`HttpFirmApi`,
fakeable in tests); a `partial` section shows "try again"; lists are `FlatList`. Records open the `RecordPanel`. E-mail send check (AX08): the panel shows the status the BFF labels (`send_check`, warning),
the actions `confirm_sent` / `confirm_not_sent` each behind the confirm dialog (`record.confirm.<action key>` sentence: check
the provider's outbox or the recipient first; sent marks it sent without sending again, not sent returns it to drafts), and
plain words for 409 `send_needs_check`, `send_in_progress`, `send_accepted` (`record.conflict.*`); tests in `test/records.test.tsx`.
No firm screen opens e-mail records yet (`mail` is not a record type of the BFF). Not built yet:
portal tabs, push, camera, biometrics, deep links, offline queue, the sticky footer of the record screen.

## Document requests per job (AF09)

Under a job (`JobReviewSection`): `features/firm/components/JobRequestsCard.tsx` (the job's requests with a status per line,
progress, "Remind now", and the form that sends a new request with kind, period, note and required per line;
hidden while the requests cannot be read), `hooks/useJobRequests.ts`, `api/jobRequestsQueries.ts`, `model/jobRequests.ts`;
key `queryKeys.jobRequests`. In the portal Documents tab: `features/portal/components/RequestChecklist.tsx` (a card per
request with progress and an upload per line, over `useUpload`), `hooks/usePortalRequests.ts` (null while the firm does not
offer it), `api/portalRequestsApi.ts`, `model/requests.ts`; key `queryKeys.portal.requests`. Copy `i18n/jobRequestMessages.ts`
(`firm.jobreq.*`, `portal.checklist.*`). Tests: `jobRequestsModels.test.ts`, `jobRequestsScreens.test.tsx`.

## Templates library screen (AF38)

`/firm/template-library` (hidden tab, a link in More), `features/firm/components/TemplateLibraryScreen.tsx`,
`TemplateEditor.tsx` (field picker, live server-side preview, versions, archive), `TemplateUseCard.tsx` (under a job
in `JobReviewSection`: preview, make tasks / steps / request, or a draft e-mail). Data through TanStack Query
(G08): `api/query/keys.ts` `templateLibrary`, `features/firm/api/templateLibraryQueries.ts`,
`hooks/useTemplateLibrary.ts`, `useTemplateSave.ts`, `useTemplateUseFlow.ts`; copy `i18n/templateLibraryMessages.ts`
(`firm.tplib.*`). The older conversation `TemplatesScreen` (`/firm/templates`) stays. Sending a draft e-mail is not
reachable from the client yet. Tests: `templateLibraryModels.test.ts`, `templateLibraryScreens.test.tsx`.

## Meetings today and the fee-change letter (AX12, AF36)

- **Today** shows a "Meetings today" block (`MeetingsToday`, after "my work") when the BFF sends the `meetings` section:
  the time range in Europe/Sofia like every other time, the client's name from `useDirectory().clientName`, the status
  label; a row opens the meeting record; an empty block says so; a failed one offers "try again" (`partial`). The planner
  agenda (`CalendarView`) shows a meeting's range and client the same way. Tests: `todayMeetings*.test.ts(x)`.
- **Fee-change letter**: `features/feeLetter` (public index: `FeeLetterView`, model helpers) is read-only and shared. The
  firm's proposals tab has a "Fee-change letter" section per proposal (`FeeLetterSection`, read when opened) with, for a
  draft, the percent form (`api.changeProposalFees`); a 400 `notice_period` on `lines[i].from` shows its message under
  that line's date. The portal proposal page shows the sent letter and the proposals list links to the letters
  (`useProposalFeeLetter`, `useFeeLetterList`); a 404 (no letter, flag off) shows nothing. Amounts go through
  `formatMoney` (decimal text, the line's own currency). Tests: `feeLetter*.test.ts(x)`.

## Absence cover (AF05)

Both parts show only what the BFF answers (flag `firm.absence_cover` is read by the services). **Today**: `HandBackCard`
(`features/firm/components`) above the blocks, from `GET /api/firm/v1/hand-back` through TanStack Query
(`hooks/useHandBack.ts`, `queryKeys.firmHandBack`, not repeated on failure): "While you were away" with the period, the
number of tasks and of inbox items the cover took (and how many are still open), buttons to the first task and the first
item (`/firm/record/tasks|triage-items/<id>`), "See everything" to `/firm/hand-back` (`HandBackScreen`: every task and inbox item with its title and a link, the
routed conversations and a link to the inbox), and "Hide", remembered per absence (end date) and member in secure storage
(`model/handBack.ts`, nothing is shown when the cover took nothing). **Portal Home (AF51)**: `HomeView` shows "Do this first" (the BFF's `first`, the only primary button, in an `Area`), then "Also waiting for you"
(`waiting`), the latest line from the firm (`latest`) and what the firm files this month (`filing`, shown when sent); two columns from the desktop
width, one column on the phone. The client never sorts (`model/todos.ts` `homeParts`); copy `portal.home.*`. Test: `portalHomeLayout.test.tsx`.
**Portal Messages**: `AwayBanner` above the chat (`features/portal`, `hooks/useAway.ts`,
`model/away.ts`, `queryKeys.portal.away(client)`): "Your accountant is away until 10.12.2026. A colleague will reply to
your message." in Bulgarian or English; `awayLine` takes first names when a screen has them
(`portal.away.both` "Георги отсъства до 10.12. Даниела отговаря") but no service gives member names yet, so today only the
generic lines show. The absence form itself is in the Team screen (AX04). Copy `firm.handBack.*` (`firmWorkMessages.ts`),
`portal.away.*` (`portalMessages.ts`).
**Covering** (demo Firm Workspace V2): while a colleague is away today and their absence names the signed-in member as
cover, the sidebar of the wide frame (`WorkspaceSidebar`) ends with a "Covering" section (`CoveringNav`) and the phone's
More tab shows the same as a card (`CoveringCard`): the colleague's name, until when, and a link to
`/firm/covering?for=<account id>` (`CoveringScreen`, hidden tab `covering`): the tasks, jobs and inbox items the system
routed to the member instead (`GET /api/firm/v1/tasks|jobs|triage-items?coveredFor=`, 50 each, a retry per list), each with a
way into the record. Who covers whom comes from the Team data (`hooks/useCovering.ts`: members and absences, read again on
`absence`/`member` events; `model/covering.ts` `coveringRows` maps the member's account id to their membership through
`data.userId`). Nothing is shown when there is nothing to cover or the reads fail. Copy `firm.covering.*`
(`firmWorkMessages.ts`). Test: `covering.test.tsx`. A read-only member cannot be named as cover: identity-service answers 400 `cover_read_only`, and the Team screen's cover choices (`coverOptions` in `model/team.ts`) offer only active members with a role beyond read-only; the refusal has its own line `firm.team.absence.coverReadOnly`. Tests: `absenceCover.test.tsx`.

## Inbox deep links (`?client=`, `?thread=`; AX12 follow-up)

`app/firm/inbox.tsx` reads `client` and `thread` (`idParam`: only a UUID counts, anything else is no filter) and hands them to
`InboxScreen` as props; it writes changes with `router.replace(toHref(inboxHref(focus)))`. The Inbox lists the firm's triage
items (inbound mail), not threads, so:

- `?client=<id>` (also the rail's Message button): `api.triage(client)` = `GET /api/firm/v1/triage?client=`, every list and
  its count is that client group's own (the BFF passes `client` to conversation-service's triage list: no filtering over a
  page here). A chip `inbox-client-filter` ("Client: name", name from `api.get('clients', id)`, "selected client" while it
  loads or when it cannot be read; spoken "Remove the client filter for <name>") clears the parameter.
- `?thread=<id>` : `useThreadFocus` reads `GET /api/firm/v1/threads/{id}` (the generic record read, member's own token) and
  `InboxThreadPane` shows the conversation (`ThreadStatesView`: who owes the answer, unread and mark read, entities,
  attachments; a plain line while `firm.thread_states` is off) with a close button (`inbox-thread-close`). From the tablet
  breakpoint it sits beside the list (380 px); on a phone it replaces the list and closing returns to it. The pane does not
  depend on the list page: the thread is read by id. Any failed read (404 deleted, restricted client, other firm) shows
  the line `inbox-thread-unavailable` ("This conversation is not available.") above the normal inbox, no error screen.
- The pane is not a message reader: a thread's messages are read through the item that holds it (the reply flow); only
  the states and attachments show. Text `i18n/firmInboxMessages.ts` (`firm.inbox.filter.*`, `firm.inbox.thread.*`). Tests
  `test/inboxDeepLink.test.tsx`, `test/threadHits.test.tsx`.

## Firm inbox tools (AF37)

The inbox (`InboxScreen`) asks `GET /inbox/settings` once: an answer means the firm's tools are on (a 404 keeps the plain
inbox). Then it adds the lists "Waiting on client" and "Overdue", the first-reply time (read by everyone, set by
`firm.manage`), an overdue mark on a row and the `wait` button when the service offers it. The service's moves are
commands: a row's action of kind `command` runs `POST /triage-items/{id}/{key}` (the older `transition` shape still
works). An item's page (`InboxToolsSection` under the record panel) has: the first-reply clock, assign to a member, wait
on the client, a snooze picker (tomorrow, in three days, next Monday, or a typed date, always 08:00 Europe/Sofia), a reply
to the item's thread with the firm's canned replies (`{{client}}` is filled in here from the client name, never sent as
a placeholder) and the internal notes: the comment thread of the item, shown with a banner "Internal: the client never
sees these notes". Notes show even while the tools are off. Copy `i18n/firmInboxMessages.ts` (BG and EN). Tests
`inboxTools.test.tsx`.

## Time tracking (AF24)

A timer card (`TimerCard`, `TimerControl.tsx`) under a job or task record and at the top of "my week" (Time screen), a running-timer bar (`RunningTimerBar`) in
the firm shell above the tabs, and the rounding and rates card (`TimeSettingsCard`) under the capacity hours on the Reports screen (members who manage the
firm only; the cost rate field exists only there). All read the server's timer (`GET /timer`, TanStack Query, `queryKeys.firmTime`); every one is absent
while that read fails (the firm has `firm.time_tracking` off). The clock counts on from the server's reading once a second only while it runs; the
state changes (started, paused, stopped with its minutes, a locked week) are a polite live-region line, the clock is a `timer` role that is not announced
every second, and every control is a button (Tab, Enter, Space). Manual entries, the week's totals and submit were already in the Time screen. BG and EN in
`i18n/firmTimerMessages.ts`. Test `firmTimeTracking.test.tsx`.

## Report export and weekly hours (AF36)

**Time to first reply (AF26).** `reply-times` (insights-service, behind `firm.reports`) is on the Reports picker: per
colleague and week, the replies, the median and the 90th percentile of the hours from a client's message to the first
reply; a period applies and only partners get the colleague filter (`model/reports.ts`). The older `response-times`
(triage items from arrival to done) is now called "Inbox handling times". Tests `firmWorkModels.test.ts`,
`firmWorkScreens.test.tsx`.

The Reports screen has three more reports (`hours-billed`, `revenue-by-client`, `profitability`), a "Download CSV" button
(`useReportExport`: same filters as the screen; `Api.downloadFile` keeps the byte order mark, `saveTextFile` takes the mime type) and,
for `firm.manage`, the weekly hours section (`CapacitySettings`: the firm's hours and each member's, shown only when
`GET /capacity/settings` answers, so it is absent while `firm.reports` is off).
**Planner and fee values (AF36 rest).** `PlannerCard` on the Reports screen (`usePlannerWeek`, model `plannerWeek.ts`, types `api/plannerTypes.ts`): one ISO
week at a time (previous and next), each member's planned hours against capacity in per cent with "over capacity" flagged, their jobs and tasks
due that week and the work nobody has; for `firm.manage` every item has "Hand to <name>" buttons (`FirmApi.movePlannerWork`; a refusal such as
reviewer equals preparer or a locked job is said, the record rules are the server's). Absent while `firm.reports` is off (404). The job's
`budgetAmount` is a money field of the job form (same editor as the fee). The profitability report shows the fee columns
(`billableValue`, `billedValue`, `wipFees`, `unratedHours`, and for partners `cost`, `margin`) only when the service sends them (`Column.optional`).
Copy `i18n/firmPlannerMessages.ts`. Tests `firmCapacityReports.test.tsx`, `firmPlanner.test.tsx`.

## Recurring work (AF08)

`/firm/recurring` (hidden tab, a link in More for `job.read`), `features/firm/components/RecurringWorkScreen.tsx` and
`RecurringTemplateEditor.tsx`, model `model/recurring.ts`: the firm's job templates (name, service, how often, where the due date
comes from, steps and tasks) with the server's moves (pause, resume); for `firm.manage` the editor and "make the jobs now"
(`FirmApi.generateRecurring`, the counts made and already there, and the calendar rules not found). The deadlines offered are this
year's compliance calendar as the penalties view gives it (rule keys whose period fits the recurrence), never a list in the client.
A 404 of the list means `firm.recurring_work` is off: the screen says so. Copy `i18n/recurringWorkMessages.ts` (`firm.rec.*`). Test
`recurringWork.test.tsx`.

## Ready-made services, one-off work and conditional deadlines (TX15, TX16)

Flags `firm.service_catalogue` and `firm.deadline_generation` (both `client: true`). Reads and calls: `api/serviceCatalogueQueries.ts` over
the shared `Api`; copy `i18n/serviceCatalogueMessages.ts` and `i18n/conditionalDeadlineMessages.ts`. No list of services, deadlines or
amounts lives in the client: all of it is the BFF's answer.

- **`/firm/service-catalogue`** (`?service=` chooses one; menu entry for `client.read`, adding needs `firm.manage`):
  `ServiceCatalogueScreen.tsx`, `ServicePreview.tsx`, model `serviceCatalogue.ts`. The addition runs in two services; when only the job
  templates failed the page says so and "try again" sends the same keys (nothing is made twice). Also reached from Services and its empty
  state, and from the Automations settings.
- **Client page, overview**: `ServiceSuggestionsCard.tsx`: each suggestion with its reason; leads to a proposal
  (`/firm/proposals/new?client=&service=`), to the start of work, or to the catalogue when the firm does not have the service.
- **`/firm/start-work`** (`?client=&entity=&service=`): `StartWorkScreen.tsx`, `hooks/useStartWork.ts`. Sending the document list is off
  until the person chooses it, and the choice says that it writes to the client. Each content of the form has its own `Idempotency-Key`.
- **Job sheet**: `JobDocumentListCard.tsx` sends the list of the job's template once; afterwards the button stays disabled with the reason.
- **Deadlines and fines**: `DeadlineGenerationCard.tsx`, model `conditionalDeadlines.ts`, for `firm.manage`. Conditions are put into words by
  `conditionLine`; a fact without a title is said to be unnamed, never shown as its key. Adding creates an ordinary `deadlines` record with the
  rule pack's date. "Does not apply" is kept for the year by work-service (TX31,
  `PUT /deadlines/decisions`) and is taken back from the closed list under the open ones.

Pages behind a flag are listed in `model/pageFlags.ts`; menus and the palette take the predicate from `usePageFlags`. Tests
`serviceCatalogue.test.tsx`, `deadlineGeneration.test.tsx` (helpers `test/firmBff.tsx`: a fake BFF under `fetch`).

## Registrations and certificates (TX14, TX19)

Flag `firm.registrations`; record type `registrations`, reading `job.read`, writing `job.write`, filing `job.file` (the server's `actions`
decide what is shown). `/firm/registrations` (`RegistrationsScreen.tsx`, form `RegistrationForm.tsx`) and the Work tab of a client show the
same list. In the record sheet `RegistrationSheet.tsx` adds to the panel: the day that matters now, what the kind means, the documents
(received or not), the moves with their inputs (`RegistrationMoves.tsx`; the panel hides those moves) and the jobs that follow the entry. Kinds,
terms, fees and documents come from `GET /registration-types`; a value with `verify` always carries "check this". Model
`model/registrations.ts`, copy `i18n/registrationMessages.ts` (`firm.regs.*`), test `registrations.test.tsx`.

## Saved payment methods and billing settings (AF40)

Portal: the Account tab shows the chosen client group's saved card and direct-debit mandate (`PaymentMethodsSection`;
brand, last four digits, expiry or mandate reference only) with "save" buttons for the kinds the firm offers and no
active method yet; saving opens the provider's page (`openCheckout`), so card numbers and IBANs are never typed in the
app. The invoice screen adds "Pay with Visa •••• 4242" (one `Idempotency-Key` per payment, kept across a repeat after a
network failure) and the latest attempt's state or failure reason (`SavedPaymentSection`). Both read
`PaymentMethodsApi` (`features/portal/api/paymentMethodsApi.ts`, fakeable through `PaymentMethodsApiContext`) with
TanStack Query (`queryKeys.portal.paymentMethods()`, `attempts(id)`); a 404 (flags `billing.saved_methods` and
`billing.direct_debit` off) hides them. Firm: the More tab's `BillingSettingsCard` (members who manage the firm) turns
"pause work for clients with overdue invoices" on or off and picks the days after the due date
(`GET`/`PUT /api/firm/v1/billing-settings`, `queryKeys.firmBilling.settings()`); billing's 404 or 403 hides it. Text in
`i18n/paymentMethodMessages.ts`; tests `test/paymentMethods.test.tsx`.

## Issuing, credit and debit notes (V50)

billing-service refuses to issue without both parties' details, the tax event date of a finished month and a ground on
lines at 0%. Firm: `BillingSettingsCard` shows `IssuerSettings` (members with `firm.manage`); a draft's plain `issue` and
`credit` moves are replaced, in the list and in the record sheet, by `InvoiceActions` (`IssueBox`, `CreditBox`,
`DebitBox`, links to the notes). The client's name and number are prefilled from the entity; practice-service holds no
address. The VAT rates offered are 20 and 0 (the service's defaults; it gives no list), 0 only for a firm that is not
registered. A note's `Idempotency-Key` stays while its content stays (`useContentKey`). Open amount = total less
`credited` less paid, in whole cents (`model/cents.ts`). Text `i18n/invoiceMessages.ts`; test `test/invoiceNotes.test.tsx`;
browser `packages/e2e/tests/firm/month-end.spec.ts` 9c.

## Paid plans: what is ordered and how it ends (V42, flag `billing.withdrawal`)

`features/plans`: `OrderSummary` stands directly above the order button (name, content, final price with the VAT
statement, end statement, trader; without them nothing can be ordered), `PlanTerms` reads the plan's own terms,
`ReturnChoice` names the return of a one-return plan. `EndContract` (row and `ClosingPlans`, the list in "Delete your
account", which never holds the deletion back) and `PlanConfirmationText` (also `/account?confirmation=<id>`, after a
sign-in on the way). A firm file on hold says only that it is kept (V43); no screen says why.

## Portal entity switcher and firm branding (AF27)

- **Switcher** (client flag `portal.entity_switcher`, default off): `EntityPicker` in `features/portal/components/PortalHeader.tsx`
  sits above every portal tab (`PortalShell`) when the contact has more than one entity (of one client group or of
  several groups of the same firm): one chip per entity. `PortalProvider` gives every screen `view` ({client, entity})
  and `client` follows the chosen entity's group, so Home, Documents, Invoices, Messages, requests, proposals and booking
  read the same entity. The choice is kept per device (`hooks/useEntityChoice.ts`, `api/entityChoiceStore.ts`: the last
  20 entity ids, newest first, under `tf.portal.entity` in browser storage or the keystore; ids only). The next visit opens
  on the newest one the contact still has, else the first. Off, the older client group chips (`EntitySwitcher`) stay.
- **Branding** (`firm.portal_branding` in practice-service): `BrandBar` shows the firm's name and logo on its accent with
  the text colour practice-service chose (`model/branding.ts`: the pair is used only when it reaches AA 4.5:1 again on the
  device, the logo only as a PNG or JPEG `data:` address); nothing when the firm set nothing (404). The invitation
  landing (`/join-portal?code=&firm=`) shows the same bar and "Invitation from ..." before sign-in
  (`features/portalInvite/hooks/usePublicBranding.ts`); the link parser keeps `firm` only when it is a uuid. The mail link
  of identity-service does not carry `firm` yet (see the item's notes).
- **Firm settings:** `PortalBrandingCard` under More (members with `firm.manage`; hidden while the read is refused): name,
  colour with the contrast ratio and a header preview (`theme/contrast.ts`; save is off for a colour below AA), logo
  pick (PNG/JPEG, 100 KB) and removal; refusals show the field code (`low_contrast`, `too_large`, ...). Text:
  `i18n/brandingMessages.ts`. Tests: `test/portalBranding.test.tsx`.

## Accountant workspace (AC11)

`src/app/accountant/workspaces.tsx` and `src/features/accountantWorkspace/`; reached from the account screen
("Workspace", only when `me.tier` is `accountant`; a personal account that opens the address is sent to the start). Shows the
workspaces (`GET /api/v1/workspaces`, own first), the selected one's slots for the current calendar year ("used of
limit"; billing's 404 hides the card) and, only with client flag `accountant.workspace_clients`, its managed clients
(AC06, `hooks/useManagedClients.ts` on TanStack Query, `api/accountantWorkspaceQueries.ts`, key
`queryKeys.accountantWorkspace.clients(id)`; 404 or 501 is a calm note, other failures offer "try again"). In an own
workspace (not as `viewer`) the section (`components/ManagedClients.tsx`) adds a client (label, optional address; testIDs
`aw-add-*`), archives or brings one back (`aw-archive-*`, `aw-unarchive-*`) and sends the claim link (`aw-invite-*`); each
change invalidates the list and a refusal shows its `errorText`. A claimed client shows "has their own account" and no
actions. The claim link opens `src/app/claim.tsx` (`/claim?code=`, public, `ClientClaimScreen`, testIDs `claim-*`): address,
password and terms -> `POST /api/v1/auth/client-claims/accept`, then "sign in".
"Work on this client's return" calls `POST .../clients/{taxpayerId}/switch`, reads `/me` again and opens `/review`; the
acting banner handles both kinds: `custody` (grantId null) shows "Back to my workspace", which calls
`POST /api/v1/workspaces/switch-back` and opens the workspace area; `grant` still ends its grant. Refusals
(`client_not_found`, `workspace_mismatch`, `tier_required`, `permission_missing`, `not_implemented`) go through
`errorText`; texts in `i18n/accountantWorkspaceMessages.ts`. Test `test/accountantWorkspace.test.tsx`.

## Legal pages (V08)

`/legal/terms`, `/legal/privacy`, `/legal/cookies` (`src/app/legal/[document].tsx`, `src/features/legal/`), readable signed out.
The text comes from the public BFF route `GET /api/v1/legal/{document}?lang=` (identity's V05 Markdown with version and date;
ETag, 304). `model/markdown.ts` turns the Markdown into data and `MarkdownView` into native elements: raw HTML stays text,
and a link leads only to http(s), mailto or a sibling legal text (`linkTarget`). Version and date are shown, or "draft"
while there is no date. "Account, Legal" is `LegalSection`; the web footer is `LegalFooter.tsx` in the root layout (the
`.native.tsx` twin renders nothing). The consent gate does not redirect away from `/legal/*`. Texts in `i18n/legalMessages.ts`;
test `test/legal.test.tsx`.

## My obligations (TX20, flag `portal.obligations`)

`features/obligations`, route `/obligations`: a short profile, then what the person files, pays and registers, by when and why.
Everything about tax (questions, conditions, dates, moved days, fines, reasons, texts) is tax-engine's; the client knows no
question and no tax by name, except the key prefix `annual_return` (`model/result.ts`), because the answer marks no entry as the
yearly return.

- **Ways in**: Home (`open-obligations`), the account screen (`ObligationsSection`), the desktop sidebar after Home; all only
  while the flag is on. `ObligationsScreen` sends anyone else to `/`.
- **Answers live in memory only**: the query cache entry `queryKeys.obligations.answers` (no request behind it, never written to
  the device), so sign-out and a change of person drop them (`providers.tsx`) and closing the app or a reload loses them. Do not
  persist them. Only the answers of questions asked now are sent (`answersToSend`).
- **Profile**: one question at a time (`QuestionPage`); in the desktop frame all questions in cards, a question with its
  follow-ups (`ProfileGroups`, `questionGroups`). "None of these" is an answer (`[]`), no answer is no key: an open question is
  never sent as No. A question opened from the result is always shown alone and goes back to the result.
- **Result** (`ResultPage`, arranged by `arrangeResult`, worded by `model/words.ts`): what comes next, the yearly return with its
  start, what is not decided (each with the question that settles it), passed, undated, months, one-off, by choice, hints, answers.
  `annualReturn.text` is shown as the engine wrote it; no text of ours may say that no return is needed (a test looks).
- 404 from the engine is "not available for this year yet", no error. The article of the law is shown in Bulgarian only, because
  the engine has it in Bulgarian only.
- Documents with `certain: false` stand under "Maybe needed, depends on an open question"; the others under "What to prepare".
- Texts `i18n/obligationMessages.ts`; tests `test/obligationsModel.test.ts`, `test/obligations.test.tsx`; browser
  `packages/e2e/tests/obligations.spec.ts`.

## Quarterly advance tax (TX23, flag `portal.advance_tax`)

`features/advanceTax`, route `/advance-tax`: the incomes of a quarter in, what is owed for form 4001 out. Kinds, statutory expenses,
dates, results, explanations, findings and notes are tax-engine's; the client computes nothing and has no percentage or date of its own.

- **Ways in**: the card `advance_tax` of My obligations ("Calculate it", on the card's own quarter), the desktop sidebar while the flag
  is on, and Home (`useAdvanceTaxOnHome`): when My obligations said in this session that the tax applies or an income was typed (the later of the two counts), and for
  everyone while `portal.obligations` is off, because then nobody can tell. Other features use `features/advanceTax/index.ts` only.
- **Amounts live in memory only**: `queryKeys.advanceTax.draft`, as the answers of My obligations; the quarter travels there too, never
  in the address. `useDraft` reads the cache with `useSyncExternalStore`, because an observer hears a tick later and the caret jumps.
- **The quarter shown first** is the one whose (moved) date comes next (`currentQuarter`): in April the first. The quarter without a date in
  the pack shows `noAdvance` and no form.
- **Not known is not zero** (`checkDraft`): empty contributions go as null and the engine warns; an earlier quarter with only a payment
  goes without `incomes`; "I had no such income" sends an empty list; an untouched quarter is not sent and later ones never are.
- **Result** (`ResultPage`): what is left to pay and by when, findings, the steps, the sums of the year, the cells of the form with "Copy"
  (the engine's own decimal string), how to file and pay, `verify` and `notChecked`. There is no file and the page says so.
- Everyday words for a kind are `advanceTax.kindHelp.<country>.<code>` until the pack has them; a kind without them shows its name.
- Texts `i18n/advanceTaxMessages.ts`; tests `test/advanceTaxModel.test.ts`, `test/advanceTax.test.tsx`; browser
  `packages/e2e/tests/advance-tax.spec.ts`.

## Help and Contact support (OP08, flag `support.help_center`)

`features/help`: `api/helpQueries.ts` (TanStack Query, keys `queryKeys.help`), `model/help.ts` (types from api-types, the
subjects, paragraphs, the request check), `hooks/useHelp.ts`, components `HelpScreen` (route `/help`: published articles in the
person's language, title search, "Write to us"), `HelpArticleScreen` (`/help/[slug]`: title and plain-text paragraphs; a 404 says
the article is gone), `SupportScreen` (`/support`: subject, message up to 4000 characters, the person's requests with the
answers from support) and `HelpSection` (two buttons on the account screen). `HelpGate` sends a signed-out person or a flag
that is off back to the start; the flag only hides, admin-service answers 404 while it is off. The copy asks not to write
personal numbers or amounts. Texts `i18n/helpMessages.ts`; test `test/help.test.tsx`.

## Contracts

- [openapi/bff.yaml](../../contracts/openapi/bff.yaml): the API the client calls
- [questions/README.md](../../contracts/questions/README.md): the question format and block pages

## Structure

```
app/                      # Expo Router routes
  (public)/               # estimate, sign-in, sign-up
  (taxpayer)/             # home, interview, documents, review, pay, file
  (accountant)/           # clients, work queue, client case (reuses taxpayer screens)
src/
  api/                    # generated BFF client + query hooks
  interview/              # question renderer: one component per question type
  capture/                # camera, edge detection, crop, upload queue
  components/             # design system
  i18n/
```

## Principles

1. **No tax logic in the client.** No rates, caps, form rows or conditions. The
   client renders what the BFF sends and posts what the user enters.
2. **Server-driven interview.** A question arrives as
   `{key, type, label, help, options?, validation, value?}`. Adding a question
   must not need an app release. New question _types_ do, so keep the set small:
   yes/no, single choice, multi choice, money, number, percent, date, text, identifier (type `IDENTIFIER`, `kinds` EGN/LNCH/EIK, checks in `interview/identifiers.ts`),
   search-and-pick (country), field group (up to four fields), repeater.
3. **One question per screen** on phones. From 1024 px a whole block of questions is one
   page, from the same question definitions: the client asks the BFF with `view=block`, behind
   the flag `questionnaire.desktop_block_page` (off gives one question per screen on desktop as
   well). Grouped forms for accountants use the same definitions.
4. **Always show provenance.** Any pre-filled value shows where it came from
   (document thumbnail or "you answered"), and can be opened.
5. **Acting-for banner.** When an accountant is inside a client's case the
   client's name is permanently visible, in a distinct colour, on every screen.
6. **Money display.** Currency is the case's (`currency`, the rule pack's, CY06:
   лв for BG 2025, € from 2026). Never mix in one screen; format with the Bulgarian locale.

## Native sign-in (G10)

The phone signs in directly at identity; the web is unchanged (BFF cookie, CSRF token). Decision and BFF side: BFF
`SKILL.md`, "Phone app: bearer tokens"; identity side: identity `SKILL.md`, "The phone app: public client (G10)".

- `platform/native/oauth.ts` (`OAuthClient`, chosen by `platform/defaultOAuth.ts` / `defaultOAuth.native.ts`; the web one
  is unavailable and refuses): expo-auth-session `AuthRequest` with `usePKCE` and `S256` in the system browser
  (ASWebAuthenticationSession, Custom Tabs; the library checks `state`), then the code, refresh and revocation requests
  with `client_id` in the body and no secret. `expo-auth-session`, `expo-web-browser` and `expo-crypto` are imported only in
  `src/platform` (eslint `no-restricted-imports`, as `expo-secure-store`). A refused grant becomes `OAuthRejected`.
- `features/auth/model/tokenSession.ts` (`TokenSession`): the refresh token in the keystore only
  (`SecureStorage.persistent`, expo-secure-store; never AsyncStorage), the access token in memory only; renewed when it
  ends within 60 s, one renewal at a time (identity ends the session when a spent refresh token comes back). A refused
  refresh empties the keystore (signed out); a network failure keeps it for a later try. `signOut` waits for a renewal
  in flight, revokes the refresh token at identity (removes the session) and clears keystore and memory even offline.
- `features/auth/nativeSignIn.ts`: client `taxfiller-mobile`, redirect `taxfiller://auth/callback` (the scheme of
  `app.json`, registered exactly at identity), scopes `openid profile`, issuer `EXPO_PUBLIC_IDENTITY_URL` (default
  `http://localhost:8081`; a phone on the LAN needs the machine's address there, and identity's issuer must be that same
  address). `createNativeSignIn()` is null on the web and without a persistent keystore.
- `providers.tsx`: with a token session the `Api` gets a `bearer` source (every request `Authorization: Bearer`, no cookie,
  no CSRF token; a 401 renews once and repeats the call); `signIn` opens the browser and reloads `/me`; `signOut`
  unregisters push, revokes and clears, then empties the answer queue. Biometrics are not part of sign-in.
- `app/auth/callback.tsx`: if the router sees the redirect address (Android), it goes home; it reads nothing from it.
- Needs a development build (Expo Go's `exp://` redirect is not registered). Acting for a client stays a web feature
  (the BFF keeps the acting token per cookie session: 409 `session_required` for a bearer).
- Tests: `test/nativeSignIn.test.ts` (token storage, renewal and its single flight, refusal and offline, sign-out, the
  `Api` bearer path, the adapter with expo-auth-session replaced, redirect URI equal to app.json and identity's config;
  MB03: a second 401 after the renewal is not renewed again, and no token, code or verifier reaches the console on any
  path).
- GS09 (identity pages in the system browser): `test/native/oauth.test.ts` checks that the app depends on no web view and
  no Google sign-in SDK, that no source imports `react-native-webview` or `expo-auth-session/providers/*`, and that
  `expo-web-browser` / `expo-auth-session` are imported only in `src/platform`. Google is a button on identity's page, in
  the same system-browser session. Linking Google and the Google confirmation before deleting an account without a password
  work on a phone too: `features/account/api/googleStep.ts` asks identity (through the BFF, `AppReturn` body) to send the
  browser back to `taxfiller://auth/callback` with a fresh 32-character state (`platform/authBrowser` with expo-crypto), opens
  the page with expo-web-browser's `openAuthSessionAsync` (`platform/native/authBrowser.ts`, shared cookies, never a web view)
  and believes the answer only when the state matches (another state counts as `google_failed`, a closed browser as nothing).
  Tests: `test/native/authBrowser.test.ts`, `test/native/googleStepsPhone.test.tsx`. Only a device proves the real browser
  hand-back (ASWebAuthenticationSession, Custom Tabs) and that identity's session cookie from the app's sign-in is there.
- MB03 audit (2026-12-18): the item's scope was built under G10; what runs only on a device (the system browser, the
  redirect back into the app, expo-secure-store on Keychain / Keystore, a refresh after the app was killed) is covered by
  unit tests with the Expo modules replaced and stays an owner check on a development build (MB04, MB12).

## Security on device

- Refresh token only in the platform keystore; access token in memory.
- App switcher snapshot is blurred; screenshots blocked on review screens (Android).
- Biometric re-auth after 5 minutes in background and before approve / file.
- No personal data in analytics events, crash reports or deep-link parameters.
- Certificate pinning for the API host on native builds.

## Capture

- Detect page edges live, auto-capture when steady, crop and correct perspective
  on device; upload a clean, ≤ 3 MB JPEG. The server pipeline still handles bad
  images, but good capture is the cheapest accuracy gain available.
- Background upload with resume; the confirm screen appears on `document.extracted`.
- Upload queue (L07, `features/documents/model/uploadQueue.ts`): one app-wide queue (files go on while the person
  uses other screens), two files at a time; each row is waiting, uploading (percent, `progressbar` role with value),
  done or failed, plus one overall bar. No connection, 5xx and 429 are repeated up to 5 times after an exponential,
  jittered wait (about 1 s doubling to 30 s, `uploadRetry.ts`); any other 4xx is final. "Try again" and "Cancel"
  per row (cancel aborts the XHR). **Resume is a restart from zero**: the upload is one pre-signed PUT, which object
  storage cannot continue, so a retry registers the file again (the service removes the half-registered one after an
  hour). Chunked upload was not added: it would need a new BFF and document-service contract for little gain at the
  20 MB limit. Persistence (`uploadPersist.ts`) keeps metadata only (name, type, size, case, state, attempt; at most 20
  unfinished or failed rows) in `createPersistentStore`, never bytes; the bytes stay in memory (`BlobHolder`), so after
  a real reload a file without bytes is failed with `file_gone` ("choose it again"). On the web the store is memory
  only, so uploads resume within a session. The metadata is written through `ChunkedText` (MB06, below): 20 rows with
  long file names are several KB, more than one keystore value; a queue in the old single-value form is still read.
  Sign-out calls `UploadQueue.forget()` (uploads stop, rows, bytes and the stored metadata go). Tests
  `test/uploadQueue.test.tsx` ("persistence"). Native background tasks (app in background) are not built: device check.

- Broker CSV (K19, flag `documents.broker_csv`, `features/documents/components/BrokerCsvCard.tsx`, `hooks/useBrokerCsv.ts`,
  `model/brokerCsv.ts`, text in `i18n/brokerCsvMessages.ts`): a card on the documents screen for our own CSV layout: "How to fill in the
  file" opens one line per column and the rule for amounts (euro at the BNB rate, with a point, nothing converted); it downloads the header-only template (web: `saveBlob`;
  phone: share sheet with the text), picks a `.csv` (2 MiB, checked before sending), sends it raw and lists a refused file's
  problems by row and column. "Confirm all" sends the imported ids to `confirm-many` in slices of 500 and says how many were
  confirmed, are not ready yet (the button stays for them) or were left for a check by hand. Each trade is then an ordinary
  `broker_statement` tile. Test `test/brokerCsv.test.tsx`.

- Document camera (L05, phones only, flag `documents.camera_scanner`, route `app/documents/camera.tsx`, code in
  `features/capture/`): the "Scan with the camera" button in the add-a-document sheet opens a full-screen camera
  (permission gate with reason, then the live `expo-camera` view through the `scanner` platform adapter; the web keeps the
  file chooser). Pages are taken with the shutter (or, with flag `documents.camera_edge_detection`, by themselves),
  kept in a strip (select, move earlier or later, retake in place, delete; at most 30), and "Upload the document" builds
  one file: each page is cut out along its quad, straightened (`model/warp.ts`, homography, bilinear) and written as a
  JPEG at a quality and size that fits its share of the 20 MB limit (`model/budget.ts`: 3 MB a page, lower quality first,
  then a smaller picture); one page is sent as JPEG, several as one PDF (`model/pdf.ts`, JPEGs stored as they are). The file
  goes to the app's upload queue (L07), which sends it in the background. Where the phone has the system scanner
  (`CameraView.isDocumentScannerAvailable`: VisionKit on iOS, ML Kit on Android) a "use the phone's scanner" link adds its
  already cropped pages to the same strip.
  **Edge detection is pure JavaScript, not a frame processor**: expo-camera has no frame callback, so the loop
  (`hooks/detectionLoop.ts`, one frame every 350 ms) asks for a small JPEG, decodes it with jpeg-js, shrinks it to 160 px
  grey and runs Otsu light/dark split, largest area, four extreme corners and checks (`model/quad.ts`: area 20 to 97 %,
  fill of the quad at least 82 %, contrast at least 30 grey levels). Auto-capture needs 6 frames in a row with corners
  within 2 % and a Laplacian variance of at least 60 (`model/stability.ts`, `model/sharpness.ts`). Both numbers are first
  guesses; **tune them, the preview/picture aspect mapping of the outline and the speed of decode/warp/encode on a real
  phone** (untested here: no device). A white page on a white table is not found; the shutter then takes the whole picture.
  The platform adapter uses `expo-camera` (plugin in `app.json` sets the iOS camera text), `expo-image-manipulator` and
  `expo-file-system`; `jpeg-js` and `buffer` (Hermes has no `Buffer`) are plain JavaScript.

## Push, deep links and the queue at rest (AX14)

- Push: `platform/native/push.ts` loads `expo-notifications` (a dependency since O06, plugin in `app.json`) lazily, so a web bundle
  or a test without the native module reports unavailable. The permission prompt appears only from the "Turn on notifications" tap on
  the notification settings screens (never at start): `features/notifications` for any person (`/account/notifications`, linked from
  the account screen while `notifications.account_events` is on), the firm's own screen and the portal's More page (AF15, portal
  clients: `PortalMoreScreen` draws `PushSwitch`, `PushSection` with the own notifications api; test `test/portalPush.test.tsx`); the button is drawn only on a phone and
  while the flag `notifications.push` is on. The token goes through the BFF (`/api/v1/notifications/devices`); sign-out removes the
  device first. A tapped notification's `data.url` (the service's deep link; `link` is the old name) goes through the link parser,
  which knows `/account`, `/account/notifications`, `/documents/{id}/check`, `/approval`, `/delegations` and `/accountant/clients`
  for the notices to a person's own account. A tapped link (the one that started the app, a cold start, and each later tap) is
  held in memory by `NotificationLinkHandler` until the navigator exists and the person is signed in (`LinkGate` passes
  `signedIn`), so a tap while the session is still being renewed or after it ended opens its screen after sign-in; the newest
  tap wins and a link opens once. The push itself carries no content: the catalogue's fixed title and body ("new message")
  and `data {key, url}`. Live updates on a phone: no event stream is installed (`platform/native/liveEvents.ts`), the firm
  lists poll every 30 s (`useLiveRefresh`). Only a device proves the system prompt, delivery through Expo and APNs/FCM, the
  tap on a killed app and the badge: owner check on a development build (MB04, MB12).
- Notification preferences (AF20): the grid (event x channel: in-app, push, e-mail, SMS, Viber, the last two only where the key allows them; each cell is a button named with its row), quiet hours, the daily digest (while `digest.available`), "urgent only" and the mutes (ids shown as kind and the start of the id; made from the client or conversation, ended there) live in `features/notifications` (`ControlsSection` is shared with the firm screen). The firm screen adds `FirmDefaults` (`features/firm/components/FirmDefaults.tsx`): what members get who have not chosen; a member without `firm.manage` gets the refusal line.
- Deep links: `features/links/model/deepLink.ts` (`resolveLink`) is the only parser: `taxfiller://`, web paths and bare
  paths for firm records, portal areas, delegation invitations (`/accountant/invitations/accept?code=`), firm
  invitations (`/firm/invitations/accept?code=`, goes to `/join-firm?code=`: the person is not a member yet, so it is
  outside the gated `/firm` area; the screen sends the code in the body of `POST /api/v1/firm-invitations/accept`, the BFF
  renews the session so `ws` appears, then "To the workspace" opens `/firm`), portal invitations
  (`/portal/invitations/accept?code=`, goes to `/join-portal?code=`, also outside the gated area: the screen
  (`features/portalInvite`) posts the code to `POST /api/v1/portal-invitations/accept`, which waits up to about 8 s while
  the firm takes the acceptance over (progress is shown), then opens `/portal`; `ready` false offers "check again",
  `active` false offers to switch; a signed-out person is asked to sign in or sign up first and to open the link again), the QR hand-off
  (`/documents/handoff?code=`, goes to `/documents?handoff=`; with flag `documents.qr_handoff` on, the documents screen
  trades the code once through `POST /api/v1/handoff/redeem` and continues the upload of that case; off, the code is
  ignored; the desktop side that shows the QR code is not built yet, `api.createHandoff` is ready) and notification links.
  Phones: `app/+native-intent.ts`; web: `app/+not-found.tsx`. Unknown or malformed addresses resolve to null. Firm areas
  `/firm/calendar`, `/firm/registers`, `/firm/settings`, `/firm/inbox` (`?client=&thread=`, uuids only) and conversations
  `/firm/threads/{id}` (opens `/firm/inbox?thread=`); portal records `/portal/proposals/{id}`, `/portal/poas/{id}`,
  `/portal/invoices/{id}` and areas (`return`, `documents`, `notifications`; `/portal/messages/{id}` opens the one
  conversation); `/return` (a person's own return) goes home. `test/catalogueLinks.test.ts` reads notification-service's
  catalogue and checks that every `link` and `home` path, ids filled in, resolves (also through `redirectSystemPath` at a
  cold start) to a route file under `src/app`, so a new catalogue path the app does not know fails the build.
- Workspaces: `features/workspace` (`WorkspaceSwitcher`, in the firm More screen and the portal Account screen, shown only
  with more than one workspace from `GET /api/v1/me/firms`). A switch calls `POST /api/v1/me/active-firm`, reads the session
  again, bumps `useWorkspaceEpoch` (the `/firm` and `/portal` layouts use it as the `key` of their shell, so nothing loaded
  for the previous workspace stays) and opens `/firm` or `/portal` by kind. Portal access of a contact is the "Portal
  access" card of the client file (`features/firm/components/PortalAccessCard.tsx`): status, day invited, "Invite to the
  portal" / "Send again" from the record's `invite` action, prepare and remove for `client.write`.
- **CRM (AF39, practice flag `firm.crm`).** The client file also shows where the client came from and related clients (`features/firm/components/CrmCards.tsx`; a 404 of the list means the flag is off and the card is not shown), contact roles manager and payroll, and a pinned-facts counter (10 at most). The Leads screen (`LeadsScreen.tsx`, route `/firm/leads`, More tab with `client.read`) lists prospects by stage; every move is a button the server offers (keyboard works), losing asks for a reason, winning makes the client group. Models in `model/crm.ts`, text in `i18n/crmMessages.ts`. The Onboarding board (`OnboardingScreen.tsx`, route `/firm/onboarding`, sidebar under Clients with `client.read`, and first among the record
  screens of the phone's More tab with `client.read` while the flag is on: `hooks/useCrmOn.ts` reads one lead, 404 = off; one
  read `GET /api/firm/v1/onboarding`, same flag) puts every lead in a column, enquiry → meeting → AML checks → proposal →
  signed → active (lost on "All"), from its client group's meeting, AML file, proposal and prospect status
  (`model/onboarding.ts`: furthest step wins; nobody is taken for active unless the prospects list arrived whole). A card
  opens the record of its stage (side sheet in the wide frame; leads are openable records now) and offers the next step
  through the existing calls: take on (`win`), book the first meeting (calendar form with the client), start AML
  (`POST /aml-files`), open AML, draft the proposal (proposal form with the client), send it, open the client. "New
  client" creates a lead. Text in `i18n/onboardingMessages.ts`; tests `onboardingModel.test.ts`, `onboardingScreen.test.tsx`.
- Queue at rest: `createPersistentStore` is memory-only on the web, never localStorage. On a phone it encrypts with
  AES-GCM (key in the keystore) when `crypto.subtle` exists; Hermes has none and `expo-crypto` is not installed, so
  today the keystore alone holds the queue. Installing a Web Crypto provider turns encryption on with no code change.

## Offline answers and the "Saved" indicator

Decision (J13): **the person stays on the question until the server has the answer.** The next
question is the server's choice (the save response carries the next step, and branching rules
live in the rule pack), so the client cannot know it and must not guess: no tax logic in the
client. Moving on "as if saved" is therefore not done.

- A save that fails with no connection, a timeout (15 s) or 408/502/503/504 is **queued**
  (`features/questionnaire/model/answerQueue.ts`). 4xx validation errors and 409 are never queued.
- The typed value stays on screen; the indicator near the progress shows "Не е запазено, опитваме
  пак" with a "Опитай сега" link. The queue retries on the `online` event (web) or NetInfo
  (native), every 15 s, and on that link. When it succeeds the screen moves to the next question.
- Stored on the device: user id, case id, question key, value, case version, nothing else
  (the platform secure storage through one `KeyValueStore` interface: memory only on web, the
  keystore on a phone, see `api/persistentStore.ts`). The value is tax data: never logged, removed
  once saved and on sign-out. After an app restart the stored value is shown again and sent.
- **Chunked persistence (MB06).** Secure-store values are limited to about 2 KB, so the queue is
  kept by `model/chunkedStore.ts` (`ChunkedText`): the JSON is cut into chunks of at most 1400
  UTF-8 bytes (bytes, not characters: Cyrillic is 2 per letter; the margin covers the encrypted
  store's base64 and tag overhead, so no stored value exceeds 2048 bytes) under `K.g<gen>.c<i>`, with a
  `K.manifest` (generation, chunk count, bytes, checksum). A write stores the new generation, switches the manifest,
  then deletes the generation before the previous one, so a crash leaves the old or the new queue,
  never a mix; a read checks count, bytes and checksum and falls back to the previous generation.
  An unreadable store gives an empty queue and one content-free diagnostic code, never a crash.
  The old single-key format is read once and removed by the next write. Cap: 200 answers and 64 KB;
  when full the new answer is refused (`QueueFullError`), the person sees the "no connection" text
  and no older answer is dropped. Tests: `test/chunkedStore.test.ts`, `test/offlineQueue.test.ts`.
  The chat outbox (`features/chat/model/chatOutbox.ts`) uses the same `ChunkedText` (same migration, crash safety
  and diagnostic code): cap 100 messages and 128 KB; when full `add` rejects with `OutboxFullError` and
  `useChatOutbox` shows the message as not sent (the existing "Retry" / "Remove" bubble, in memory only), never dropping an
  older one. Test: `test/chatOutboxChunks.test.ts`. `ChunkedText` and `KeyValueStore` stay in `features/questionnaire/model`,
  where other features already import `KeyValueStore` from; no shared-code folder is named for them.
- Replay is in order; each answer uses the case version the previous one produced. A 409 on
  replay drops the queued answers of that case, reloads the step and says so
  (`error.case_changed_queued`).
- Indicator (`SaveIndicator`): "Запазваме" in flight, "Запазено" after success (fades), the queued
  text above; a polite live region (`aria-live` on web, `accessibilityLiveRegion` on native).
- Not covered yet: the desktop block page (`useBlockPage`) keeps its own online-only saving.

## Accessibility and copy

- WCAG 2.2 AA on web; platform accessibility labels on native. Many filers are
  older adults: large tap targets, no time limits, plain Bulgarian.
- Every tax term gets a one-sentence explanation in place. No article numbers in
  primary copy; they live behind "why?".
- Problem codes become text through `errorText(code)` (`error.<code>` keys). Every deny reason of a 403 (the
  catalogue's `denyReasons`, type `ForbiddenCode` from `@taxfiller/api-types`) has its Bulgarian and English line in
  `i18n/errorMessages.ts`; the file stops compiling when the contract gains a reason. In the questionnaire,
  `grant_expired`, `grant_year_mismatch` and `permission_missing` count like `case_not_found`
  (`model/caseAccess.ts`): the remembered case is dropped and the screen offers the way back to the start (journey 10).

## Design language

Source of truth: design document tabs "UI 3 · Design language" (tokens,
components), "UI 4 · Mobile", "UI 5 · Desktop", "UI 6 · Copy". This section is a
summary for code; when it and the document disagree, the document wins and this
file is corrected in the same change.

**Colour tokens** (light / dark), "Calm professional" direction (owner decision 2026-12-22, DM08; source
`docs/demo/firm-workspace-v2.html`), one set for the taxpayer screens and the firm workspace. Never hard-code a hex in a
component; `src/theme/tokens.ts` holds the named palette and the semantic tokens below.

| Token                       | Light                              | Dark                      | Use                                              |
| --------------------------- | ---------------------------------- | ------------------------- | ------------------------------------------------ |
| `text`                      | Ink `#151A24`                      | Frost `#E5E8EE`           | questions, values, body                          |
| `textSecondary`             | Slate `#5B6475`                    | Haze `#8E97A8`            | help, labels, captions                           |
| `brand`                     | Accent `#2B59C3`                   | Sky `#7096FF`             | primary button, selected border, links, progress |
| `brandPressed`              | Deep accent `#22479C`              | Pale sky `#94B0FF`        | pressed, hover                                   |
| `brandTint`                 | Accent wash `#E8EEFB`              | Sky wash `#1C2745`        | selected answer, current sidebar entry           |
| `onBrand`                   | White                              | Deep night `#0C1220`      | label on the primary button                      |
| `background`                | Canvas `#F5F6F8`                   | Night `#0E1218`           | page                                             |
| `surface`                   | White                              | Dusk `#151A22`            | cards, answer tiles, sheets, sidebar, top bar    |
| `surfaceMuted`              | Mist `#EEF0F4`                     | Raised dusk `#1B2230`     | table heads, hovered rows, muted chips           |
| `border`                    | Line `#E1E4EA`                     | `#262E3C`                 | dividers, card borders                           |
| `outline`                   | Steel `#858D9C`                    | Dim steel `#6B7486`       | unselected tile and input outlines (>= 3:1)      |
| `goodNews` / `goodNewsTint` | Sun `#F4B740` / Sun wash `#FBF0DC` | Sun / Dusk gold `#33270F` | refund / relief highlight                        |
| `success`                   | Leaf `#1D7A46`                     | `#5FD193`                 | done, valid                                      |
| `warning`                   | Amber `#9A5B00`                    | `#F0B552`                 | check this value, deferred                       |
| `error`                     | Brick `#B42318`                    | `#FF8A80`                 | invalid input, failed upload                     |

`test/contrast.test.ts` recomputes the contrast of the design's required pairs from these tokens; `test/themeContrast.test.ts`
checks every text, UI-part and divider pair the screens combine in both schemes (R07).

Theme (R07): `useTheme()` in `providers.tsx` gives `{ colors, scheme, mode, setMode }`; the mode (System, Light, Dark) is
saved by `theme/themePreference.ts` (localStorage on the web, the keystore storage on a phone) and shown by
`features/settings/components/ThemeSection.tsx`. Never call `useColorScheme` in a component: read `useTheme().scheme`.

Rules: brand colour means "tappable or selected" and nothing else; amounts are
`text`, never green or red ("to pay" / "to get back" in words); state is never
colour alone (icon + words); dark theme follows the system, shows elevation by a
lighter surface, and never tints document images, the camera view or the PDF.

**Type** — Inter (Cyrillic) everywhere, headings included (DM08), tabular figures for amounts; the question heading
24/30 phone, 30/38 from 1024, the greeting 28/34. Size / line height,
weight: title 22/28 700 · tile 18/24 500 · amount-large 32/36 700 ·
answer 18/24 600 · body 17/24 400 · label 15/20 500 · caption 13/18 400.
Nothing below 13. Follow system text size to 200%; stack, never truncate.

**Space and shape** — spacing scale 4, 8, 12, 16, 24, 32, 48; phone side padding
20; gap between answer buttons 12; touch target ≥ 48 (answer buttons 60, primary
button 56, shutter 72); radius 8 cards and answer tiles, 6 inputs and buttons (`radius.button`), full only for
chips and badges; border 1 `border` on cards, 1.5 `outline` on controls, 2 in `brand` when selected; one light
shadow (`tileShadow`, 0 1 2) on cards and tiles;
motion 200 ms ease-out slide, cross-fade under reduced motion.

**Components** (14, in `src/components/`): ProgressHeader, AnswerButton,
MultiAnswerButton, AmountField, TextField/DateField, IdentifierField,
PrimaryButton, HelpLink + HelpSheet, EstimateBanner, DocumentTile (needed,
uploading, reading, check values, done, could not read, typed by hand; the state
comes only from the BFF's documents list, the app keeps no memory of it),
CaptureSheet (camera, photo, file, "I don't have it"), ValueRow, FixItCard,
SummaryCard. One primary button per screen, pinned to the bottom.

**Copy** — Bulgarian first, informal "ти", no gendered forms, no exclamation
marks, no article numbers in primary text. Keys in "UI 6 · Copy" are the i18n
keys (`common.continue`, `tile.reading`, …); question text comes from the server
keyed by question id. No hard-coded strings. `test/formOfAddress.test.ts` refuses "Вие" in the app's texts; letters
and e-mails (notification-service, message templates) keep it, and so does the legal label of the withdrawal button.

**Guide "Мара"** — original illustrated avatar (`features/guide`, SVG via react-native-svg; sizes
28 at the progress bar end, 56 on a question, 96 on the greeting and done screens; light and dark
variants). Guide text comes from the rule pack (`guide` per question and per block, shown on the
block's first question via `step.blockStart`); the greeting "Здравей, аз съм Мара." shows on a
return with nothing answered. All of it sits behind flag `questionnaire.guide`
(`features/flags/useFlag`: values from the BFF's `/api/v1/flags`, static defaults in
`model/definitions.ts` while loading or offline; a test keeps them equal to `flags/registry.yaml`).

**Bootstrap (GQ06)** — signing in is one call: `Api.bootstrap()` (`GET /api/v1/bootstrap`) gives `me` (auth state), the flag
values (`setRemoteFlags`) and the firm and portal answers, which `Providers` keep in the query cache under `['bootstrap']`
(`api/query/bootstrap.ts`). `FirmEntry` and `PortalEntry` (via `useFirmAccess`, `usePortalAccess`) read their part from it and
ask their own endpoint only when the part is `unavailable` or missing; a BFF without the route (404) falls back to
`GET /api/v1/me`. Later refreshes use the separate endpoints. Test `test/bootstrap.test.tsx` counts the requests.

**Client version (PV16)** — the API client sends `X-Client-Version` (`expo.version` of app.json via
`expo-constants`) and `X-Client-Platform` (`ios`, `android`, `web`) on every request
(`features/update/model/clientInfo.ts`). On a 426 `client_update_required` the API client calls
`onUpdateRequired`; `Providers` sets `useUpdateRequired()` and the root layout's `UpdateGate` routes to
`/update-app` (`app/update-app.tsx`, texts in `i18n/updateMessages.ts`): a phone opens its store page
(`storeUrl`, overridable with `EXPO_PUBLIC_STORE_URL_IOS|ANDROID`), the web app reloads.

**Answer tile** (`components/AnswerTile`) — full width, min 64, label centred Inter 18/24 500,
2px `outline` border, radius 8, light shadow; selected = `brand` border, `brandTint`, tick at right;
pressed = `brandPressed` border; disabled faded. Single choice still advances 200 ms after the tap;
multi choice keeps Continue.

**Question screen order** — reassurance strip (Lilac wash, "Данните ви са криптирани" left,
"Помощ" right) · progress bar 8 high with the 28 avatar · stage line ("Доходи · 2 от 5") ·
"‹ Назад" · avatar 56 · guide line · serif question · "Защо питаме?" · tiles, gap 12. One column,
560 wide and centred from 600 up.

## Returns by country and year on Home (CY17)

Home keeps its stages for the latest return. Under them, `HomeReturns` (`features/home`) lists the person's own returns by
country, then year (newest first), with the status words of the history screen, and a "Start a return for" list of the open
packs they have no return in (`GET /api/v1/jurisdictions`; `model/returns.ts`). It is drawn **only** when there is more than one
return or something to start, and a start list needs more than one open pack: with one Bulgarian return and one open year
Home is byte-identical to before (`test/home.test.tsx` compares the HTML and keeps a snapshot). A country is named only
when more than one country is in play (`country.<CC>` message, the ISO code when there is none). `api.createCase(taxYear?,
country?)` sends only what is named; the registry's default fills the rest. Failures of the two extra reads show nothing. CY18 below makes the rows links.

**Status and reason (G16).** Each row shows the status as a word (`history.status.*`, from the server's `HomeView.returns`
status, else the case's own) and, under it, one sentence for the server's reason code (`home.returns.reason.<code>`, `{count}`
for missing documents or details; `homeMessages.ts`, bg and en). A code the app has no message for shows the status word only.
The client decides nothing: `model/returns.ts` `stateOf`/`reasonKey` only look up. Test: `test/homeReturnReasons.test.tsx`.

## Taxpayer desktop frame and Home focus (DM08)

- **Frame**: `features/taxpayerFrame` wraps the root navigator (`app/_layout.tsx`). On the web from 1024 px, for a signed-in
  person who is no firm member or portal contact (bootstrap parts), on the taxpayer's pages (`model/taxpayerNav.ts`
  `framesPath`: Home, my obligations, advance tax, questions, documents except the camera, details, review, prepared, account, help, history, finish,
  data access) it draws the firm workspace's shape: sidebar (`TaxpayerSidebar`, 232: the return's steps in order, account,
  help, sign out at the foot), a top bar (section name, language) and the main landmark. The tree keeps its shape when the
  frame is off, so the navigator never remounts and a turned tablet keeps what was typed (`OptionalMain`: the landmark's role
  is set on the element, because `role="main"` as a prop changes the tag and rebuilds everything inside). Copy `i18n/taxpayerFrameMessages.ts` (`taxpayer.nav.*`).
- **Room**: screens size themselves with `useContentWidth()` (`components/contentWidth.tsx`: the window less the frame's
  sidebar, `FrameInset`), not `useWindowDimensions`: `Screen`, the interview (`useFrameMode`, block page, heading), review and
  documents. The interview's three columns need 1168 beside the sidebar (a 1400 window).
- **Home**: `homeLayoutFor` gives one column with Start/Continue and Documents pinned at the foot under 720, and from 720 a
  page that scrolls as a whole with the actions beside the heading and the cards in two columns (return on the left,
  account and links on the right; sign out and language left to the frame inside it).
- **Focus**: Home is about one return (`model/home.ts` `focusCase`, `hooks/useHomeFocus.ts`): the one started or opened on
  Home in this session, else the server's (latest year). The main button (`mainAction`) and Documents hand it over
  (`chooseCase`) and name its year ("Продължи декларацията за 2025 г."); the progress card says the year and shows the five
  stages only for the server's return, for another one its status and reason. The account card shows the e-mail when the
  session carries one (`signedInLabel`), never the account id. Tests: `test/homeFocus.test.tsx`, `test/taxpayerFrame.test.tsx`.

## Countries and years without a constant (CY18)

- `TAX_YEAR` is gone. The screens that start or find a case call `api.createCase()` with nothing: the registry's default
  jurisdiction fills country and year (BFF `POST /api/v1/cases`). The accountant invitation's year choices end with the
  registry's default year (`useDelegationManager`, `taxYear`; the calendar year while the registry cannot be read).
- **Current case.** A return row on Home is a link (`open-return-<CC>-<year>`) when `HomeReturns` gets `onOpen`: it calls
  `chooseCase(userId, caseId)` (`questionnaire/model/stepMemory.ts`) and opens `/interview`. The interview loader, the
  documents screens and `useCaseData` (details, review, prepared) then work on the chosen case; "Continue" and
  "Documents" on Home call `unchooseCase()` and go back to the default one. The chosen case lasts until sign-out. The stage
  list at the top of Home still shows the latest return.
- The year and country choices stay Home's "Start a return for" list: drawn only while more than one pack is open, so with
  Bulgaria 2026 alone nothing changes.
- **Server texts (CY19).** Every text from a pack (questions, documents, issues, missing reasons, review lines, penalty
  titles) is a `LocalText` (`@taxfiller/api-types`: language tag → text, in the pack's languages). Show it with
  `localText(text, lang)` (`interview/logic.ts`): the app's language, else English, else the first language it has; never
  read `.bg` or `.en`. `test/interview.test.ts` covers a text in XT's `qaa` only.
- **Country wording.** The words that name the country (НАП/NRA, ЕГН/EGN, ЛНЧ, forms 2005 and 2006: 13 keys such as
  `details.pid`, `interview.outcomeNotAdvice`, `prepared.notFiled`) live in `i18n/countryUi.ts`, not in the message files. The
  file is the Bulgarian pack's wording as a bundled default; `Providers` reads the pack's `ui` messages (`api.packUi`, BFF
  `GET /api/v1/jurisdictions/{country}/{year}/ui`) for the default jurisdiction once the person is known, and for a chosen
  return (`useI18n().selectCountry(country, year)`), and `t()` prefers the pack's text for those keys only. A failed read keeps
  the bundled words. A new country-worded text: add the key to `countryUi.ts` and to the pack's `ui:` section.
  `test/countryWording.test.tsx` snapshots the words and the BG details screen.
- The details screen is not yet rendered from `details.yaml`. The pack has one since CY10 (tax-engine
  `GET /v1/{country}/{year}/details`; no BFF route yet), but rendering the children, spouse and home sections from it
  with an identical BG screen was left for a later item; the seam is `loadForm` and `DetailsView`, which keep their
  Bulgarian fields.

## Screen map

Phone screens (design ids from "UI 4 · Mobile") and their routes:

| Id  | Screen                                                 | Template     | Route under `app/(taxpayer)/`                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M0  | Welcome                                                | static       | `welcome`                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| —   | Home (stages, resume)                                  | list         | `index`                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| M1  | Multi-choice question                                  | question     | `interview/[key]` (`/interview/<questionKey>`; `/interview` redirects to the current one)                                                                                                                                                                                                                                                                                                                                                                                |
| M2  | Single-choice question                                 | question     | `interview/[key]`                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| M3  | Amount, text, percent, search-and-pick, field group    | question     | `interview/[key]`                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| M4  | Repeater                                               | question     | `interview/[key]` with `?item=n`                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| M5  | Section done                                           | static       | `interview/done`                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| M5b | Outcome ("you do not need to file", "not covered yet") | static       | `interview/done`, shown when `step.outcome` is set; `outcome.reason` picks one of four stop screens (noReturn "you don't need to file", notCovered "we can't prepare this one yet", handoff "this needs an accountant" with the accountant entry behind flag `accountant.network`, generic for an unknown reason); title and text come from the server; "Change my answer" opens `step.outcomeQuestion` (else `previous`); Home; a "not legal advice" line when `verify` |
| M6  | Reliefs found                                          | static       | `interview/reliefs-found`                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| M7  | Documents                                              | tile list    | `documents/index`                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| M8  | Capture sheet                                          | bottom sheet | modal over `documents`                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| M9  | Camera                                                 | full screen  | `documents/[id]/camera` (native only)                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| M10 | Reading                                                | static       | `documents/[id]/reading`                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| M11 | Check values                                           | value list   | `documents/[id]/check`                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| M12 | Your details                                           | form         | `details`                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| M13 | To finish                                              | card list    | `finish`                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| M14 | Review                                                 | summary      | `review`                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| M15 | Return prepared                                        | static       | `prepared`                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Repeated documents (J08, design in contracts/questions/README.md "Repeaters"): on the documents page a repeatable type
(employer certificate, notary deed, broker statement, donation) names each tile from the server `label` ("Employer 2: Acme"),
offers "Add another" when no empty slot is left, and Edit (typed documents, `ManualForm` with the stored values) and Remove
(asked once in place) under each tile (`components/RepeaterTile.tsx`, `documents/ManualForm.tsx`, rules in
`documents/logic.ts`: `tileDisplayTitle`, `addAnotherTypes`, `tileMore`). The typing form is built from
`GET .../documents/fields/{docType}`; a `choice` field is a radio group of answer buttons.

**Where a document lies, and document types (TX21).** A document stays on the tile it was added to. `documents/placement.ts` says where
(`placedType`, else `docTypeHint`, else the type read); when the scan read another type the tile is in state `sort` and `SortQuestion`
says so with "Move it to ..." and "Keep it here" (`hooks/usePlacement.ts`, `PUT .../placement`). This needs no flag. With the client flag
`documents.type_registry` the page also has "Other documents": "Add another document" opens the picker, then the usual capture sheet
(or the camera) with the chosen type; `ReturnUseNote` says whether the return reads it or it is only kept.
`features/documentTypes/` holds the picker for everybody: `TypeSheet` (search without accents and case, recognised first, recently used,
groups, one line of help, then `facts` of the caller before the confirm button), `useDocumentTypes('person' | 'firm')` (loading, ready,
off, failed), `useRecentTypes` (type keys only, never one with special data; in the phone's keystore, on the web until a reload). Text: `i18n/documentTypeMessages.ts`. Tests:
`documentPlacement.test.ts`, `documentTypesScreen.test.tsx`; e2e `document-types.spec.ts`.

Built (the finish phase), routes are flat under `src/app/`: `details` (M12, `?focus=<field>`), `finish` (M13),
`review` (M14) and `prepared` (M15, `?case=&preparation=`). Code is in `src/features/finish/`
(`model/` pure rules and types, `api/`, `hooks/`, `components/` views and screens). Fix-it cards open
`/interview/<key>`, `/documents?focus=<docType>` (that tile is outlined and scrolled to) or
`/details?focus=<field>`; home and documents go on to `finish` while something is missing, else `review`.
Details: masked personal number echoed back to keep it, an eye button (`?reveal=egn`, hidden on 403), the
`details` map (reliefs) echoed (`children.count` and `children.disabled_count` are sent equal to the children),
shape checks for the number and the Bulgarian IBAN, server errors per field, `If-Match` with the case version
(409 reloads and says so).
Tax residence (`BG` or `EU_EEA`) and the children of forms 2005 and 2006 are edited here (DX12a):
`ChildrenSection` is a repeater of cards (title named after the child, Edit and Remove with an in-place question),
`useChildForms` holds the list, `model/children.ts` the rules. The section shows when the interview answers
(`fetchDetails` reads `GET .../interview`; a failed read leaves them out) say S3 yes, or when children are stored.
Per child: names, ЕГН or ЛНЧ (birth date required unless the number is a valid ЕГН), residence, the six roles
(`parent`, `foster_parent`, `guardian`, `relative_family`, `parent_after_divorce`, `parent_unmarried`), the т. 6.8
statement (sent as `true`, required), the disability flag with the decision number and dates, the other parent.
Errors are keyed by the server's path (`children[1].birthDate`); the section's own error is `children`
(`children_required` when S3 is yes and none are added, `disabled_child_required` and `disabled_not_expected`
against L2). A masked number is kept by sending it back unchanged; the server matches it by place in the list, so
when a removal moved a child with a masked number up, the save first reads the whole numbers (`?reveal=egn`, owner
only; refused: nothing is sent and the screen says so). Values are never logged. Review: the prepare button
needs `canPrepare` and every `ackRequired` warning ticked; amounts are only regrouped, never parsed. While the return
waits for the client (`awaiting_client_approval`, PV11) the button is "Approve" instead (`review-approve`,
`api.approve` with the reviewed version, then the review reloads); the send-back with a note and the accountant's
"send to the client" have no screen yet (N phase, AC11). The PDF
buttons work on the web; on a phone a note shows until native sign-in sends tokens (TODO in `Screens.tsx`).

The approval screen (`/approval`, `features/approval`) says "Prepared by your accountant on <date>" (`preparedOn` in
`model/approval.ts`, N07) when the case carries `preparedAt` and `preparedBy` is not the person reading; no name is shown.

**Document requests (N12, flag `accountant.network`).** `features/documentRequests`, shown on the documents screen by
`DocumentRequestsSection`: while an accountant acts for the client, "Ask for documents" (a checklist of the case's
document kinds from `required`, one optional note of at most 200 characters, `POST .../document-requests`) and the
open requests with their item states and "withdraw"; in the client's own session, "Requested by your accountant" with
Upload (opens the capture sheet for that kind) and "I don't have this" (`dismiss`, reason `dont_have`). The list is read
again after every documents refresh, so a received item disappears. Text in `i18n/documentRequestMessages.ts`. Test:
`test/documentRequests.test.tsx`.

**Corrective returns (PV20).** `features/corrections`, shown first on the review by `CorrectionSection`
(`ReviewView` `correction`; `model/correction.ts` `panelOf` decides): on a `prepared` or `approved` return with a
preparation, "I have filed this return" asks once more, then `POST .../mark-filed` with the version on screen and the
review reloads; on a `filed` return (no prepare button: it is frozen) "Correct this return" (`POST .../corrections`,
then the questions open on the new case, which is now the case of the year) or "Continue the correction" when one is
open; on a corrective return a banner with "See the filed return" (`/review?case=<original>`; `useCaseData` takes the
fixed id). When the server's `noticeRequired` is true the panel says "check with the NRA" and shows the rule pack's two
dates (`[verify deadline]`, labelled "to be verified"); a correction is never refused for its date. Text in
`i18n/correctionMessages.ts`. Test: `test/corrections.test.tsx`.

**History of changes (PV19).** Route `/history`, `features/history`, opened from the review ("История на промените ›",
`ReviewView` `onHistory`). The timeline grouped by case version, newest first, with the start (version 0): each change's
kind, status, time and role (taxpayer, accountant, support, automatic; never a name). Tapping versions picks two (a
third replaces the first); the earlier is compared with the later (`GET .../versions/{from}/compare/{to}`): answers by
question key (before → after) and form rows by label, or a line saying a version was never calculated. "Restore version
n" (the earlier one; hidden when the history is incomplete) asks first, then `POST .../restore` with the version on
screen as `If-Match`, shows how many answers changed and loads the timeline again; refusals show their error text.
Values are shown to whoever the BFF serves them to (the owner, or a delegate within the grant). Text in
`i18n/historyMessages.ts`. Tests: `test/history.test.tsx`, `test/finishViews.test.tsx` (the review link).

The spouse (Appendix 10 Part V т. 3 and т. 6) and the address of the repaired home (Part VIII т. 3) are edited here too
(DX20): `ReliefPartiesSection` with `useReliefForms` and `model/reliefParties.ts`. The spouse section shows when the
answers say L7 yes and L7A yes (whatever L7B says: Part V т. 6 is asked for anyway), the address section when L9 is
yes, and either one while something is stored, so it can be changed or removed ("Remove the data" empties it and the
save sends `null`). Fields: names, ЕГН/ЛНЧ (checksum), who signed the loan (`self`, `spouse`, `both`; tiles in a radio
group) and region, municipality, settlement, postcode (4 digits), street. While the relief is in play every field is
required; with an empty section nothing is asked. The spouse's number comes back masked and is kept by sending the
mask unchanged (only the mask stored for it is accepted; there is one spouse, so no reveal is needed). Server errors
are keyed by path (`spouse.personalId`, `repairedHome.postcode`) and shown on the field. Test ids: `spouse-<field>`,
`spouse-loanSignedBy-<value>`, `home-<field>`, `spouse-clear`, `home-clear`. Values are never logged.

M1 to M4 are one route: the question renderer picks the component from the
question `type`. Filing is out of scope, so there are no `pay` or `file` routes
yet, whatever the Structure block above lists.

Layout by width (the questionnaire, Z01): under 600 the phone layout, unchanged; 600 to 1023 one centred column of at
most 560 with a "Skip to the question" link, the primary button 320 wide and centred under the content, the stage list as
a drawer opened from the stage name in the progress header (focus trapped, Escape closes, focus returns to the stage
name) and help as a 560 wide bottom sheet; 1024 and up three columns (stage list 240, question column up to 640, side
panel 280), the primary button 320 wide under the content, left aligned, help in the side panel instead of the sheet.
The code is `features/questionnaire/components/InterviewFrame.tsx` (layout and source order: skip link, question column,
stage list, side panel, then the strip, which `order` puts back on top), `StageList`, `StageDrawer`, `SidePanel`,
`SkipLink`, the hooks `useInterviewFrame`, `useFrameSide`, `useFrameMode` and the pure `model/frameLayout.ts`. The tree
has the same shape at every width, so a resize keeps the question and what was typed. The frame is web only
(`useFrameMode.native.ts` returns the phone layout). The stage list shows each stage as "done", "current" or "not
started" in words; a done stage is a button only when the app has seen one of its questions in this session
(`stepMemory.rememberBlockEntry`; blocks carry no question key and the BFF has no endpoint for it), after a reload it is
text. The side panel shows the amount (`EstimateBanner` from `useReviewPeek`, read again after each answer, not a live
region) first, then the help of the question in focus. Desktop also has file upload with drag and drop (documents
screen, `features/documents`) and a QR hand-off to the phone.

Accessibility contract for every screen: the question is first in reading
order; answers announce position and selected state; links and icon buttons have
48 targets; auto-advance waits 1 s when a screen reader is on; on web the flow
works by keyboard alone (Tab order question → drop zone → primary button → stage
list → side panel; arrows within a question; number keys only inside the
focused question).

## Client approval by link (AC07)

Flag `accountant.client_approval_link`. Code: `features/approvalLink/` (model `approvalLink.ts`, api `approvalLinkApi.ts`,
hook `useLinkApproval.ts`, `components/LinkApprovalScreen.tsx`, `components/ApprovalLinkPanel.tsx`), route
`app/approve/[token].tsx`, text `i18n/approvalLinkMessages.ts`; test `test/approvalLink.test.tsx`.

- **`/approve/<token>`** (public, from the mail): open, "send me a code", the 6-digit code, then the year, the result and
  the main form's rows, and **Approve** or **Decline** with a reason (1 to 500 characters). The token goes only in request
  bodies, never in an API URL; the page adds `<meta name="referrer" content="no-referrer">`. A used, revoked, locked or
  expired link ends on "ask your accountant for a new link". No account, no session: the approval cookie is the BFF's.
- **Accountant panel** on the review (`approvalLink` slot of `ReviewView`): only in custody (`me.acting.kind` `custody`),
  with the flag on, while the return is `awaiting_client_approval`; shows the newest link's state (sent, used, locked,
  expired, replaced, for an older version) and sends a new one.

## Touch, layout and code quality (MB05, MB07)

- Tap targets are at least 44 pt (`size.minTapTarget`). Use `Tap` from `components/ui` instead of
  `Pressable` (lint rule and a test enforce it); the stock buttons already do.
- `Screen` is the page wrapper: safe areas, `KeyboardAvoidingView` (iOS padding), `scroll` for forms
  (keyboard taps stay live), `onBack` for the Android hardware back button (`useHardwareBack`).
  Stack swipe-back is on; modals close on `onRequestClose`. Sheets add the bottom inset.
- The `taxfiller://` scheme is declared in `app.json`; routing for it comes in R03.
- TypeScript is `strict` plus `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`.
- Colours only from `src/theme` (`palette`, `fixed`, `avatar`): a lint rule and a test fail on literals. Font sizes likewise:
  a numeric `fontSize` literal outside `src/theme` fails lint; use `type.*`.
- Unused exports: `pnpm check:unused-exports` (`scripts/unused-exports.mjs`) fails on a new export under `src/` (outside
  `src/app`) that no other file mentions. Existing ones are frozen in `unused-exports-baseline.json`, which may only shrink
  (`--update` rewrites it). CI runs it in the TypeScript job; knip (`knip.json`, `scripts/check-knip.mjs`, baseline `scripts/knip-baseline.json`) backs it
  for files, dependencies and exports of the whole app.
- ESLint runs `react-hooks` (rules-of-hooks, exhaustive-deps), `react-native` (no-unused-styles, split-platform-components,
  no-single-element-style-arrays) and `jsx-a11y` on the client; today's findings are frozen in `eslint-suppressions.json`.
  Call every hook unconditionally (no `flag && useX()`).

## Tests

- Unit and component: question renderer, validation and components, with vitest and `@testing-library/react` on
  react-native-web (jsdom). This is the standard; shared primitives are in `test/primitives.test.tsx`, `buttons.test.tsx`,
  `answerTile.test.tsx`, `documentTile.test.tsx`. Accessible names on every screen component and `src/components` are
  enforced by `test/a11yAudit.test.ts` (R08).
- Native renderer (G14 spike, 2026-12-18): **not adopted**. `@testing-library/react-native` 14.1.1 with `test-renderer`
  1.3.1 installs, but React Native 0.88 no longer ships its jest setup (`@react-native/jest-preset` is not installed) and
  its sources are Flow-typed CommonJS. Vitest inlines modules through its own transform, yet the `require()` calls inside
  react-native go to Node and are never transformed (`SyntaxError: Unexpected token 'typeof'` even with a Flow-strip
  plugin). Running it needs Jest with `babel-jest`, the RN preset and the native module mocks as a second toolchain, which
  is not worth it while Maestro covers native paths. Revisit if `@react-native/jest-preset` gets a vitest-compatible
  setup. No `test:native` script exists.
- Web end-to-end: Playwright against the web build — the main E2E suite.
- Native end-to-end: Maestro flows on iOS simulator and Android emulator for the
  paths web cannot cover (camera, biometrics, push, deep links).
- Visual regression on the design system (Playwright screenshots, web build).
- See `skills/design/testing`.

## Account and privacy screen (M13)

Route `/account` (`features/account`), linked from the home screen ("Профил и поверителност"): the signed-in
devices (this one marked; "Излез" on the others; "Излез от всички устройства", which also signs out here), "Свали
моите данни" and "Изтрий профила ми". The export calls `GET /api/v1/account/export` and saves the file: on the web
through a temporary link (`api/saveFile.ts`), on a phone through the system share sheet (`api/saveFile.native.ts`,
the text of the JSON; a phone cannot call the BFF with a session until native sign-in sends tokens). A failure
names the missing parts and saves nothing. Deletion says what goes and that it cannot be undone, asks for the
password in a second step (a wrong one shows "Паролата не е вярна."), then signs out and shows `/account-deleted`.
Copy in `i18n/accountMessages.ts`. Test `test/account.test.tsx`; end to end `packages/e2e/tests/account.spec.ts`.

"Как влизаш" / "How you sign in" (GS07): a section at the top of the account screen (`SignInMethodsSection`,
`useSignInMethods`): password set or not (with "Задай парола", the forgot-password flow) and Google, linked since a
date with "Развържи Google" (two steps, focus moves to the confirm button and back) or not linked with "Свържи
Google". Link is `POST /api/v1/account/sign-in-methods/google`, then `window.location.assign(url)` (full
navigation, `api/navigate.ts`). On a phone the link runs in the system browser (`api/googleStep.ts`, see GS09 above) and
the notice comes from the browser's way back instead of the query. Hidden when the list answers 404, or `googleAvailable` is false and Google is not linked
(a linked account keeps the section so it can still unlink). `409 last_sign_in_method` explains and links to the
password reset. Identity returns the browser to `/account/security?google=...`: the route `app/account/security.tsx`
redirects to `/account` with the query, and the account screen shows a one-time notice (`GoogleNoticeBanner`;
`linked` or one of seven reasons, anything else is ignored) and clears the query. Test `test/signInMethods.test.tsx`.

Consents (D15): sign-up has a required tick box ("Приемам общите условия и прочетох уведомлението за поверителност.");
the request carries `acceptTerms`. The account screen has a "Съгласия" section (`ConsentsSection`, `useConsents`): each
purpose with status, version and time, "there is a new version" when one is out, and withdraw or give buttons only where
identity says the purpose allows it (terms and privacy notice do not). Behind the flag `account.consent_gate` (off by
default), `ConsentGate` in the root layout asks after sign-in whether `requiresAcceptance` is true and keeps the person
on `/updated-terms` (`UpdatedTermsScreen`: the new versions, a tick box, "Продължи" accepts each, or sign out) until
they accept. A failed check lets the person through. Copy in `i18n/consentMessages.ts`; test `test/consents.test.tsx`.
V07 (material changes): the gate asks again whenever the app comes back to the foreground (`AppState` `active`), so a
version that applies from today reaches someone who stays signed in; it leaves open `/updated-terms`, `/legal/*` and the
account pages (`gateExempt` in `model/consentGate.ts`: export and deletion stay reachable without accepting). The screen
shows per document the day it applies (`effectiveDate`), what changed (`changes` in the app language, else the other
one) and "Прочети пълния текст" to `/legal/<document>` (the legal pages of V08), plus "Не си съгласен?" with the way to
the account page (data and deletion) next to signing out. Accepting records the version and the time in identity.
The three choices of ЗЗП чл. 147б, ал. 2 and 3 are all on the screen: accept; end the contract free of charge (the account
page); or, when the person accepted earlier terms (`mayKeepOldTerms`), write to us within one month of the notice that they
stay on them: `/support` (open in the gate) while `support.help_center` is on, else section 1.1 of the terms. The app keeps
no second set of terms: what follows such a letter is done by hand [counsel: how long the old terms run].

Coming change of the terms (terms 1.5, ЗЗП чл. 147б, ал. 1): `TermsChangeNotice` in the root layout, above every screen, from
14 days before the day a new version of the terms applies (`appliesOn`, the day of the e-mail) until a month after it, for a
version that must be accepted again and one that need not (`termsChangeOn` in `model/termsNotice.ts`). It names the day, shows
`changes` and the reader's rights (they scroll), links to the text and, for a material version, offers accepting it at once.
Nobody has to until one calendar month after their notice (identity decides: `requiresAcceptance`), then the gate asks; no flag, since it says nothing until a dated version is published. Closing it is
kept in memory only, so it comes back when the app is opened again and no storage entry is needed. Test
`test/termsNotice.test.tsx`.

E-mail preferences (U11): the account screen has an "Имейл" / "E-mail" section (`EmailPreferencesSection`, `useEmailPreferences`) fed by
`GET|PUT /api/v1/notifications/email-preferences`: one button-switch per optional category (reminders, daily summary; state in the
label), security and service mail shown as fixed with the reason; a change is saved at once and confirmed through `useAnnounce`
(live region). The flag `notifications.email_unsubscribe` is server-side only (`client: false`), so the section hides itself when the
BFF answers 404 (or 403). The one-click link of the `List-Unsubscribe` header is served by notification-service; the page for a link
opened in a browser is `/email/unsubscribe?token=` (`features/emailLink/UnsubscribeScreen.tsx`, public, no account): it names the category
on opening (changes nothing, so a mail scanner stops nothing), stops it on the button, says when it is already off, that security and
service mail always comes, and why a link fails (`invalid_token`, 404 as "not switched on yet"); no referrer leaves the page. Copy in
`i18n/emailUnsubscribeMessages.ts`; tests in `test/emailUnsubscribe.test.tsx`. Copy of the section in
`i18n/notificationMessages.ts` (`emailPrefs.*`); tests in `test/account.test.tsx`.

Phone and texts (AF21, flag `identity.phone_number`, off by default): route `/account/phone` (its own file `app/account/phone.tsx`, so it is its own chunk;
`features/account`: `PhoneScreen`, `PhoneView`, `PhoneSection`, `TextSettingsSection`, hooks `usePhone` and `useTextSettings`, model `model/phone.ts`,
calls `api/phoneApi.ts`), opened from "Phone and texts" on the account screen and a link in the notification settings, both drawn only with the flag
on; with the flag off the route says it is not available and calls nothing. The number is typed in international form (a clear example
in the field hint), spaces, dashes and `00` are normalised, a national number is refused before any call; the server then texts a 6-digit code (field
with `one-time-code`, only digits kept), "Send a new code" waits for the `resendAfter` the server answered (60 seconds after a 429, counted down
through `useNow`), a wrong or expired code, too many tries (the field is cleared), throttling, no connection and "flag off" (404: the section
hides) each have their own text (`phone.error.*`). Identity's `reauthentication_required` opens the same password prompt as "Change e-mail"
(`useReauthentication`). The number is shown masked (`+359 ••• ••• 001`, spoken as "ending in 001") and whole only while it is typed. Change and
remove (a confirmation first) are on the verified number. Below: the "Viber" switch (off by default, disabled without a confirmed number, with the plain
statement that a text only says there is a new message and carries a link) and "Stop texts" / "Allow texts again" mirroring `stopped`; both show
the server's state after its answer and announce the change through `useAnnounce`. Copy in `i18n/phoneMessages.ts`; tests `test/phone.test.tsx`
(also in the phone project), `test/phoneModel.test.ts`. Left: a Playwright spec.

"Стани счетоводител" / "Become an accountant" (N01, flag `accountant.network`): route `/account/accountant`
(`features/accountantProfile`), opened from a button on the account screen that exists only with the flag on (off, the
route goes back to `/account`). Shows where the request stands (waiting, verified, rejected, suspended) and, with no
request yet, while it waits or after a rejection, the form: display name (required, up to 120) and registration number
(optional, up to 40), sent to `POST /api/v1/accountant/profile`. Copy in `i18n/accountantProfileMessages.ts`, the
refusal `accountant_not_verified` in `errorMessages.ts`. Test `test/accountantProfile.test.tsx`.

"Вид профил" / "Account type" (AC02): a section of the account screen (`features/account/components/TierSection.tsx`,
hook `useAccountTier`, model `model/tier.ts`, `GET /api/v1/me/tier`). It says "Личен профил" (with "Заявката ти ... чака
проверка" while a request waits) or "Профил на счетоводител". A personal account gets the "Стани счетоводител" button
(flag `accountant.network`; hidden after a staff suspension, which only staff lift); it replaces the plain button the
account screen had. An accountant gets "Върни се към личен профил" with a confirmation, sent to `POST
/api/v1/me/tier/downgrade`; refusals (`downgrade_blocked_active_grants`, `downgrade_blocked_firm_partner`,
`already_personal`) show their text. After a self downgrade (`downgraded_by_user`) the accountant screen says so and
lets a new request be sent. Copy in `i18n/accountantProfileMessages.ts`. Test `test/accountTier.test.tsx`.

"Кой е видял данните ми" / "Who saw my data" (PV09): route `/data-access`, opened from the account screen. Lists
`GET /api/v1/account/data-access` newest first ("Твоят счетоводител отвори декларацията ти", the time, the actor's
number, "Опитът беше отказан." on a refusal) with "Покажи още" for the next page; empty: "Никой освен теб не е
отварял данните ти.". The label comes from `relationship`/`bundle` (`model/dataAccess.ts`: accountant, support, platform staff, service); names
come later. Test
`test/dataAccess.test.tsx`.

## Delete this return (V49, flag `privacy.draft_delete`)

`features/caseDeletion`: on the review (`ReviewView` `deletion`, shown last) and on Home (`HomeDeletion`, one button per
deletable return, abandoned ones included). Offered only in the app as oneself (not acting) and for `in_progress`,
`ready_for_review`, `prepared`, `awaiting_client_approval` and `abandoned` (`model/caseDeletion.ts`). The first button
reads the return again; the confirmation says what goes and that a return filed with the NRA is marked filed instead,
offers the prepared copy when the review has one (web only, `api/preparedCopy.native.ts`), and focus lands on the step,
never on the destructive button. `case_changed` reads again and asks again; `case_not_found` counts as deleted (a repeat
after a lost answer). Afterwards `api/forgetReturn.ts` drops the queued answers, waiting uploads, the chosen return and
the cached queries of that case and the lists are read again; focus goes to the main content. Texts
`i18n/caseDeletionMessages.ts`; tests `test/caseDeletion.test.tsx` (both projects), `packages/e2e/tests/delete-draft.spec.ts`.

## Notification settings (O06)

`features/notifications`: `api/notificationsApi.ts` (`/api/v1/notifications`, any signed-in person), `model/grid.ts` (the grid of
notice keys by channel in-app, push, e-mail; only the audiences the person has: `account` always, `member` with a firm workspace,
`contact` with a portal workspace; locked keys cannot be switched; only changed cells are saved), `hooks/useNotificationSettings.ts`,
`components/NotificationSettingsScreen.tsx` (route `app/account/notifications.tsx`) and `PushSection.tsx` (turn push on or off on
this phone; nothing on the web). Texts `i18n/notificationMessages.ts`; the notice names come from the server in the person's
language. Tests: `test/notificationSettings.test.tsx`, `test/pushAndLinks.test.tsx`, `test/account.test.tsx`.

## Documents: the store (AF11)

`features/firm/components/DocumentsScreen.tsx` (members, `/firm/documents`): three views (`DocumentViews.tsx`: by folder, by month, new since my last visit with a "Mark as seen" button; leaving a client marks it seen) and a filter on the document status (new, processed, archive). Under each file (`FileRowTools.tsx`): download (`platform.files.saveBlob`, web only), versions (list, download an old one, upload a new one), "Move to…" (kind, year, period; the keyboard and phone way to re-file) and, on the web, a drag handle: drop the file on a folder chip (`FolderChip`) to move it; share with the client or keep internal; archive; to the bin. The bin (`doc-bin`) lists what was deleted with "Restore" and, where a retention rule applies, until when the file is kept (`data.retention`, marked when the rule is unconfirmed). Bulk upload (`BulkUploadBox`, `hooks/useBulkUpload.ts`, `platform.files.pickFiles`): each file its own record, one line per file, a refused or failed file does not stop the rest. Model `model/documentStore.ts`, API `FirmApi.restoreFile|fileVersions|startFileVersion|completeFileVersion|markFilesVisited|downloadFile`, texts `i18n/firmStoreMessages.ts`. Tests: `test/documentStore.test.tsx`.

**Document types of a firm's files (TX21)**, `hooks/useFileTypes.ts`, `model/fileTypes.ts`, `components/FileTypeTools.tsx`, `TypeFacts.tsx`,
`SpecialContent.tsx`: under each file its type (the member's, else the sorter's guess with its confidence) and the service it feeds; a
filter by group; "Choose several" sets one type for many files (a file that is refused is named and keeps its type); a fourth view, "To
sort", for files without a folder; the picker says how long the law keeps such a paper (an unconfirmed period says so). A document request picks its lines from the same picker
(`JobRequestsCard`). A paper with special data (`data.special`) has a mark; its values and its download come after a second press that says
what is shown and that it is recorded (`?show=special`; the button needs `client.special.read`, document-service decides). The values stay in the
row's memory, never in the query cache. The type tools need `documents.type_registry`; the mark and the question do not. Text:
`i18n/firmDocTypeMessages.ts`. Tests: `firmFileTypes.test.tsx`.

**Confidential files (V26, API since V23)**, `components/ConfidentialTools.tsx`, `model/confidential.ts`: a "Confidential" badge on a confidential file (`data.confidential`; evidence of an AML file says so, `data.confidentialReason = aml_evidence`); "Mark confidential" asks first (marking stops sharing with the portal contact) and shows for members with `job.write` who may edit the file; "Remove the confidential mark" only for the firm's own mark (evidence has no control: the service refuses it with 409 `confidential_evidence`); the share control of a confidential file is off, with the reason under the row. "Attach as evidence" (needs `aml.write` and `job.write`) picks one of the client's AML files that is not yet submitted, approved or rejected, and what the file is there, and asks first (the file becomes confidential for good; the BFF marks it before adding the reference). For an identity card it also takes an optional "valid until" day (`expiresOn`, `YYYY-MM-DD`, `evidenceBody`), which compliance-service's expiry alerts read (AF33). `FirmApi.markFileConfidential|unmarkFileConfidential|addAmlDocument`. No flag: the routes of V23 have none. Web only (the documents screen is behind `WebOnlyGate`). Tests: `test/confidentialFiles.test.tsx`.

## Firm calendar (AF16)

The Calendar tab (`CalendarScreen`) reads `GET /api/firm/v1/calendar`; when that fails (flag `firm.calendar` off: 404) it
shows the plain planner agenda as before. With the flag on, `CalendarBoard` shows a week of seven days or an agenda, a
firm or personal scope, and switchable layers (meetings, deadlines, absences; at least one stays on). Every control is a
button with its state, so the board works by keyboard. A meeting opens in `MeetingPanel` (answer accepted, maybe or declined,
change, cancel); the form takes Sofia wall-clock times (`model/calendar.ts` converts) and checks them before sending.
`/calendar/respond?token=` (`features/calendarLink`) is the public page of the mailed links: it posts the token once and says
what was recorded. Text: `i18n/firmCalendarMessages.ts`. Tests: `test/firmCalendar.test.tsx`.

## Data protection (AF28)

On a client's page a partner (`client.offboard`) sees "Data and offboarding" (`/firm/offboarding?client=<id>`,
`OffboardingScreen`, rules in `model/offboarding.ts`) and "Who opened this client" (`/firm/access-log?client=<id>`).
The offboarding screen shows the checklist from `GET /api/firm/v1/clients/{id}/offboarding` (package, open work, portal
access, former), makes the hand-over package or a plain export, downloads a ready one through a fresh 15-minute link
(https only), lists open work and portal access with links to the records, and offers the handover (`to: former`) while
the client is leaving. 404 says the feature is off, 403 that it is for partners. The access log reads the client filter
from the service (`clientId`), from the route or an entry's "Only this client", and clears back to all. AF04: the
colleague, action, result and date filters are sent to the service too (`serverFilters` in `model/accessFilter.ts`: a
picked colleague is `actorId`, the days are the start of the firm's day and of the day after the "to" day in
Europe/Sofia, a half-typed date or a backwards range is not sent), so they reach past the loaded page; the list stays on
screen, narrowed at once, until the answer replaces it, and the choices seen so far stay on offer. Copy:
`i18n/dataProtectionMessages.ts`. Tests: `firmDataProtection.test.tsx`.

Retention and deletion per entity (`EntityRetentionSection` on the offboarding screen, rules in
`model/entityRetention.ts`, calls `clientRetention`, `setEntityRetention`, `entityErasurePlan`, `eraseEntity` in
`firmApi.ts`): each entity of the client with how it is kept (the kind periods, or N years after its closure or after
each file's year) and its legal hold; "Change the period" edits the closure date, the years and the hold (checked before
sending, `If-Match` with the setting's version); "What would be deleted" shows the dry run (count and size, kept files
and until when, the first files, what blocks it: legal hold, files to sort, open work, work not answering); the delete
button appears only when something is due and nothing blocks it and needs a second press. Hidden on 404 or 403. Tests:
`entityRetention.test.tsx`.

Firm-wide export of every client's files (AF27, `FirmExportCard` in Settings, Portal and security, next to the access-log link; rules in `model/firmExport.ts`, hook `hooks/useFirmExports.ts`, calls `firmExports`, `startFirmExport`, `firmExportLink` in `firmApi.ts`): shown only to a member with `client.offboard` and hidden on 404 (flags off) or 403. "Export every client's files" first shows a confirm step (what the archive holds, 7 days kept, 15-minute link, downloads recorded), then starts it. While it is queued or running the card shows "N of M clients" as a named progress bar and reads the list again every 3 seconds (`refetchInterval`, stops by itself; tests check the interval function, never a timer). Ready: expiry date, Download (asks for a fresh link, opens https only), the count of clients left out (never named). Failed: `too_large`, `timed_out`, `build_failed` in plain words; expired: says so. A 409 `export_running` is not an error: the list is read again and shows the running export. Copy: `i18n/firmExportMessages.ts`. Tests: `firmExport.test.tsx` (web only, like the other firm screens).

## Client booking link (AF17)

`features/booking`: the portal page `/portal/booking` (`PortalBookingScreen`: free slots by Sofia day, a confirm step with an optional topic, own meetings with cancel and move until the change deadline) and its Home card (`BookingHomeCard`, absent when the read answers 404, i.e. the flags are off); the firm page `/firm/availability` from More (`AvailabilityScreen`: the member's weekly hours as `09:00-12:00, 13:00-17:30` per weekday, and for `firm.manage` the five firm rules). A taken slot shows the refusal and reloads the list. Text: `i18n/bookingMessages.ts`. Tests: `test/booking.test.tsx`.

## Performance (MB09)

- **Engine.** Hermes on Android and iOS, set explicitly (`"jsEngine": "hermes"` in `app.json`).
- **Lists.** Inbox, clients, Today, calendar and client overview are `FlatList`; the access log is now a `FlatList`
  (`initialNumToRender` 50, filters and counts in the header). Record sections, registers and time sit in a `Section`
  inside a `ScrollView`, where a nested `FlatList` is not virtualised: they need a `FlatList` root first (left).
  No FlashList (it would need a native rebuild).
- **Image downscale before upload.** `src/documents/downscale.ts` (pure) through `Files.downscaleImage` (web: canvas on
  white, JPEG; native: `expo-image-manipulator`): JPEG or PNG of 600 KB or more, long side capped at 2400 px (about
  205 DPI on A4; document-service scales to 300 DPI itself), quality 0.85, kept only when smaller; PDFs and any failure
  send the original. Used by the drop area, the portal documents screen and the firm documents screen; `FileRowTools`
  and the capture sheet (which caps scans at 2000 px) are not covered. Tests `downscale.test.ts`, `documentDrop.test.tsx`.
- **Start-up budget.** `pnpm --filter @taxfiller/client budget:startup` (`scripts/startup-budget.mjs`) exports the web
  build (with source maps, to find the route chunks; the map comments are not counted) and compares three gzip figures
  with `startup-budget.json` (`--no-build`, `--out`, `--update`): `firstLoadGzipBytes`, what a first visit to `/`
  downloads (scripts of `index.html` + the root layout and index chunks + the shared chunks the entry lists for them);
  `entryGzipBytes`, the entry chunk; `totalGzipBytes`, all JavaScript, so lazily loaded code cannot grow unnoticed.
  Measured 2026-12-19 after the MB07 trim: first load 466 KB in 34 files, entry 295 KB, all JS 925 KB in 198 files.
  Measured 2027-01-01: first load 496 KB in 46 files (508,274 bytes, limit 514,048), entry 307 KB, all JS 1418 KB in 334 files.
  Run by the `budget` CI job (MB09). Do not run it with `CI` set to an empty string.
- **What stays out of the first load (MB07).** Granular chunking (`app.json` `experiments.chunking`) keeps code used
  only by some routes in their chunks. Text used only in the firm workspace goes in `i18n/firmTables.ts` (registered
  by `firmCatalog.ts`, imported by `FirmShell`), never in `messages.ts`. Likewise text only the portal shows goes in
  `i18n/portalTables.ts` (`portalCatalog.ts`, imported by `PortalShell`), text only the firm workspace and the portal show
  in `i18n/firmPortalTables.ts` (`firmPortalCatalog.ts`, both shells) and text about CSV files in `i18n/csvTables.ts`
  (`csvCatalog.ts`, imported by the modules that show it). Text of one feature loads the same way, its catalogue imported by
  every screen that shows it: `planCatalog.ts` (paid plans), `settingsCatalog.ts` (phone, notification and e-mail settings,
  the unsubscribe page), `recordCatalog.ts` (a record's panel), `publicPageCatalog.ts` (a firm's public page) and
  `approvalLinkCatalog.ts` (approval by link). Lines for problem codes (`error.*`) stay in `messages.ts`: `errorText` hides a
  missing one. `test/firmCatalog.test.ts` checks them all, and pins by name the text tables and feature folders of the first
  load: a new one there is a decision, not an accident. A test about all texts takes `test/support/allMessages.ts`.
  `metro.config.js` keeps Cyrillic as UTF-8 in the minified bundle.
- **Hermes budget (MB07).** `pnpm --filter @taxfiller/client budget:hermes` (`scripts/hermes-budget.mjs`, pure parts and
  their test in `scripts/lib/bundleBudget.*`, run by `test:scripts`) exports `--platform android` (the Hermes bytecode
  `.hbc`; no Android SDK needed, 20 s on Windows), and compares its size and gzip with `hermesBytes` and
  `hermesGzipBytes` in `startup-budget.json` (`--no-build`, `--out`, `--update`; output defaults to `dist/android`).
  Measured 2026-12-19: 5700 KB, 2494 KB gzip; 2027-01-01: 7684 KB, 3343 KB gzip. Budget = measured + 10%. The same `budget` CI job runs it after the web
  check. Every native module the platform adapters `require` must be in `package.json`, or the export fails: it found
  six that were missing (`expo-local-authentication`, `-document-picker`, `-file-system`, `-haptics`, `-image-picker`,
  `-sharing`).

## Accessibility pass R08

Large text and screen reader, after the keyboard and layout work of Q04 and Z02. Two guards run in `pnpm --filter @taxfiller/client test`:

- `test/support/listGuard.ts` (switched on in `test/setup.ts`) looks at every `role="list"` any component test draws, in every
  state it draws: a list holds only `role="listitem"` elements (plain boxes between are fine). A row that is a link, a button or a
  group stands inside its list item. The browser scan sees a list only when it has rows, so it missed the empty ones.
- `test/a11yAudit.test.ts` (engine `test/support/a11yAudit.ts`, reads the TypeScript syntax trees of `src/app`, `src/components`,
  `src/interview`, `src/documents` and every `src/features/*/components`). It fails on: a pressable (`Tap`, `Pressable`, `Touchable*`)
  without a name (label or text child) or role; a `TextInput` or `AnswerTile` without a name; an image without `alt`, a label or
  `accessible={false}`; a `Text` with a heading variant (`question`, `questionLarge`, `greeting`, `title`) and no role; error text
  (`colors.error`) that is neither a role nor inside an alert or live region; `allowFontScaling={false}`; and a fixed `height` on a box
  that holds text. A line is excused by a comment `a11y-ok: <reason>` on it or the line above (used for QR cells, the measured band
  of the desktop review, and colour that only repeats words).
- `test/fontScale.test.tsx`: sign-in, home, a questionnaire step, review and firm Today rendered with the font scale at 2.0
  (`PixelRatio.getFontScale`, `Dimensions`); no box with text may have a fixed height or max height (`test/support/clipping.ts`
  reads what react-native-web wrote). jsdom does no layout, so this is a structure check, not a picture.

Checklist (done in the code):

- [x] Text scales: no `allowFontScaling={false}` and no `maxFontSizeMultiplier` anywhere, so nothing is capped; the only fixed sizes
      are icons, the shutter button and progress bars, none of which hold text.
- [x] Every screen title has `accessibilityRole="header"` (planner, capacity, proposals, verify e-mail, link approval fixed in R08).
- [x] Async results are announced: save indicator (polite live region), upload summary (polite), failed upload row (alert), bulk
      upload lines (polite), feedback and search failures (alert), link approval result and verify-email wait (polite).
- [x] Modals (help sheet, stage drawer, capture sheet) are `role="dialog"` with a name, `aria-modal` / `accessibilityViewIsModal`,
      a visible title as heading and a close button after the content; the scrim has a labelled close button too.
- [x] The page thumbnails of a scan are decorative (`alt=""`) inside a labelled button.

Owner checks on a device (cannot be verified in jsdom):

- [ ] Android: Settings, Display, Font size at the largest, and Display size at the largest; walk sign-in, home, a question, review and
      firm Today: no clipped or overlapping text, buttons still reachable, the review button band grows.
- [ ] iOS: Settings, Accessibility, Larger Text at the largest accessibility size; same walk; check the tab bar labels.
- [ ] TalkBack and VoiceOver: titles are announced as headings and the headings rotor/list works; the answer tiles read their state;
      the save status, upload progress and errors are spoken without moving focus; the help sheet and stage drawer trap focus and
      return it to the opener on close; reading order of the desktop review (result, cards, warnings, button).
- [ ] Web: browser zoom 200 percent and text-only zoom; NVDA or VoiceOver for the same list.

The two account findings (`DataAccessView`, `DeleteSection` error texts) now have alert roles, and `src/features/account`
is part of the audit test.

Account changes (G17a): "Change password" and "Change e-mail" sections on the Account screen (`PasswordChangeSection`,
`EmailChangeSection`, hooks `usePasswordChange`, `useEmailChange`, rules in `model/accountChanges.ts`); a
`reauthentication_required` answer opens `ReauthPrompt` and retries. The `?emailChange=<token>` link on `/account`
confirms once while signed in as the same account, then clears the query. The Appearance section (`ThemeSection`, R07)
sits after the export section. Copy in `i18n/accountMessages.ts`. Tests `accountChanges.test.tsx`, `themeMode.test.tsx`.

## Desktop pass (R06)

- **Wide layouts.** Taxpayer screens go through `Screen` (capped at `size.phoneColumn` from 600 px), the questionnaire
  column at `size.contentWidth`; the desktop review uses `size.wideColumn` with two columns, so lines stay under about
  80 characters at 1280 to 1920 px (`wideLayout.test.tsx`, token arithmetic). The firm frame is unchanged.
- **Keyboard shortcuts (web).** `src/interview/shortcuts.ts` (`useShortcuts` on `useKeydown`): Alt+→ next, Alt+← back,
  `/` or Ctrl/Cmd+K search where a screen has one, `?` help, Esc close; `/` and `?` are ignored while typing. The help
  dialog is `components/ShortcutsHost.tsx`, mounted once in `_layout.tsx`; copy `i18n/shortcutMessages.ts`. The block page
  has no Alt+arrows yet. Tests `shortcuts.test.tsx`.
- **Print.** `src/web/print.ts` builds the A4 print CSS (in the page head through `src/web/page.ts`) and gives marker props
  (`printHide`, `printOnly`, `printPage`, `printStack`, `printBreak`). The review has a print-only header (year, "draft,
  not filed" unless filed) and a web-only Print button. Checked structurally (`printStyles.test.tsx`); a browser print
  preview is still an owner check.

## Tablet pass (R05)

Checked 2026-12-18 at 768x1024, 1024x768 and 834x1194 (plus 600x900 for split view) in Chromium against the local stack: taxpayer
Home, Documents, Review, Account (and its sub-screens), History, Delegations, Data access, the accountant screens, the question
screen with the stage drawer, the help sheet and the capture sheet; firm Today, Inbox, Clients, Calendar, More, Pipelines, Reports,
Time, Billing and Team. Throwaway scripts, no baselines (Q05 owns those).

Breakpoints in use (`breakpoints` in `theme/tokens.ts`): `tablet` 600 (`Screen` phone column cap, `useNarrow` in the firm area,
help sheet and capture sheet centred, `frameModeFor` tablet), `desktop` 1024 (sidebar tab bar of the firm and portal, wide `Screen`
column, review and documents two columns, block page, help sheet as a side panel, large question text), and since R05
`frame` 1168 (three-column questionnaire frame). Native (iOS, Android) always gets the phone frame (`useFrameMode.native.ts`).

| Finding                                                                                                                                       | Fix                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| At 1024 (landscape iPad) the three-column question frame left the question only 416 px: title and answers wrapped.                            | `breakpoints.frame` = 1168: three columns only where the question column reaches `size.phoneColumn` (stage list + 560 + side panel + gaps + margins). 600 to 1167 keeps one column and the stage drawer. |
| A `wide` page (all firm screens) had no cap from 600 to 1023: the firm More list ran edge to edge at 834 (794 px pills).                      | `size.tabletColumn` 720; `screenColumn(width, wide)` in `components/ui.tsx` is the one place that picks the cap (none under 600, phone column, tablet column, wide column from 1024).                    |
| `CaptureSheet` had `maxWidth: 560` as a bare number.                                                                                          | `size.phoneColumn`.                                                                                                                                                                                      |
| Firm tab labels sat on the bottom edge of the bar (an empty icon slot above them), on every width, descenders clipped on a tablet screenshot. | `tabBarLabelPosition: 'beside-icon'` in `tabBarOptions` (no icons, so the label is centred).                                                                                                             |

Checked and fine: no horizontal scroll and no touch target under 44 px on any listed screen and size (web); help sheet, capture
sheet and shortcuts dialog are centred bottom sheets or dialogs capped at 560, the stage drawer is 288 wide; the drawer opens and
closes at 768; the firm sidebar at 1024 is 100 px and leaves 924 px for content. Tests: `tabletSheets.test.tsx` (every sheet,
dialog and drawer has a pixel width cap at 600, 768, 834, 1024 and 1180; `screenColumn` per width), `interviewFrame.test.tsx`
(frame mode at 768, 834, 1023, 1024, 1167, 1168 and the arithmetic of `breakpoints.frame`), `tabBarOptions.test.ts`.

Not changed, for the owner:

- [ ] `app.json` has `"orientation": "portrait"`: a native iPad cannot rotate to landscape, and an iPad app that is portrait-only
      needs `UIRequiresFullScreen` (no split view, no Slide Over). Decide: allow all orientations (then the phone frame on native
      tablets, `useFrameMode.native.ts`, is the next thing to look at) or keep portrait and set full screen.
- [ ] Keyboard in landscape cannot be seen in a desktop browser. `Screen` uses `KeyboardAvoidingView` with `padding` on iOS only;
      Android relies on the window resizing (check on a tablet that `adjustResize` still applies with edge-to-edge). Screens that
      wrap their own `ScrollView` in `Screen` (document check, approval) do not use `automaticallyAdjustKeyboardInsets`.
- [ ] The local web server on :8082 served a stale bundle during this pass (it still had the old breakpoints after the edits;
      see "Do NOT set CI=1" above), so the four fixes were not seen in a screenshot: restart it with `--clear` and look at 1024x768
      question, 834x1194 firm More, and the firm tab bar once.
- Firm Today at 1024 with the sidebar spreads label and count rows over about 880 px; left as is (R06 kept the firm frame).

## Firm workspace frame (AF44)

- Client flag `firm.workspace_frame` (default off). On the web at 1024 px and wider, `FirmBody` in
  `features/firm/components/FirmShell.tsx` renders `WorkspaceFrame`: a grouped sidebar (`WorkspaceSidebar`; groups Work,
  Clients, Money, Firm from `model/workspaceNav.ts`, each item shown only when the member may open it, empty groups
  dropped), the `SearchHost` top bar (`topBar` option; Ctrl K unchanged) and the main area. The tab navigator stays with
  its bar hidden. On a phone, a narrow window, native and with the flag off the same component draws the same tree with `framed` false (no
  sidebar, top bar or sheets), so crossing 1024 px keeps the open screens and what was typed.
- The search overlay is a sibling of the main area, so opening it never remounts the list behind (scroll, focus and
  typed text stay; `test/workspaceFrame.test.tsx`). Resizing across 1024 px does remount the navigator.
- Badges: only Inbox, counting unassigned items (`unassignedCount` over the same `api.triage()` read as the Inbox
  screen, refreshed on live events), spoken as "Inbox, n unassigned"; no badge on a failed read or zero. Text:
  `i18n/workspaceFrameMessages.ts`. Palette, tabs by address are AF46-AF53; the client rail is AF50.

## Records in a side sheet (AF45)

- Same flag as AF44 (`firm.workspace_frame`; no new flag: the sheet is part of the frame and has no state of its own to
  switch). In the frame (web, 1024 px and wider) `WorkspaceFrame` renders `RecordSheet` (`features/firm/components`) as a
  right sheet over the main area with the tabs Details, Comments, History and How it works. On phone, tablet, native
  and flag off a record opens on its own full screen (`RecordScreen`) as before.
- Address: the list's own address plus `?record=<type>:<id>` (`model/recordSheet.ts`: `parseSheet`, `sheetHref`). `FirmBody`
  reads it with `useGlobalSearchParams`, so a link or a reload opens the sheet over the same list; closing replaces the
  address with the list's. The old `/firm/record/<type>/<id>` address (links, search, the timer bar) in the frame
  redirects to the sheet over Today.
- Lists open records through `useOpenRecord()` (`hooks/useOpenRecord.ts`), never `router.push('/firm/record/...')`: it reads
  `SheetFrameContext` (true inside the frame) and picks the sheet address or the full screen. Lists do not know the sheet.
- The list is a sibling of the sheet, so it keeps its node, scroll, focus and typed text (`test/recordSheet.test.tsx`).
  Esc and the Close button close the sheet; focus goes to the close button on open and back to the element that had it
  (the row) on close. The sheet is not modal (no focus trap): the list stays usable.
- Tabs use only what the client already reads: Details is the record panel (edit, next steps, timer, job review and inbox
  tools as on the full screen), History the `api.history` lines, Comments the existing thread (`useComments`; jobs and
  inbox items only, other types say they have none), How it works the status, lock and the allowed transitions and
  commands from the record envelope. No new BFF routes. Text: `i18n/recordSheetMessages.ts`.
- Phone, tablet, native and flag off: `RecordScreen` (`/firm/record/<type>/<id>`) shows the same four tabs full screen
  (`RecordTabBar` + `RecordTabsBody`, shared with the sheet; `test/updatesSheet.test.tsx`). Comments (a job's thread,
  an inbox item's) are therefore on the Comments tab there too, no longer under the details.
- `SideSheet` (`components/SideSheet.tsx`) is the shell both sheets use (title, Close, Esc, focus in and back, scrolling
  body) and `SheetTabBar` the tab row (test ids `sheet-tab-<key>`, an optional count spoken in the tab's label).

### Updates in a side sheet (AF45)

- In the frame (same flag) the top bar has an Updates opener (`UpdatesButton`, `updates-open`) before the search entry,
  with the unread count; its accessible label is `Updates, N new` (no count when none, and none when the read failed:
  never a zero). `?updates=<all|team|clients>` on the list's address opens `UpdatesSheet` (`model/updates.ts`:
  `parseUpdates`, `updatesHref`); a link or a reload opens it, Close or Esc drops the parameter. A record sheet wins
  if both are in the address. The list is a sibling, so it is never remounted (tested).
- Data is the in-app notice inbox the Notifications screen already reads (`api.inbox`, `markNoticeRead`; `useUpdates`,
  read once by `WorkspaceFrame` so the count and the sheet agree). Tabs: All, Team and Clients. The notice names its tab
  itself: `audience` (`team`, `clients`, or `all` = All only) from the notification catalogue (`updates:` of the
  key), passed on by the BFF unchanged (`noticeAudience` in `model/updates.ts`). Only a notice with no `audience`
  (a server older than AF45) falls back to the event-key prefixes (`updateKind`), and security and account events are
  then in All only. Each tab shows its own unread count; each unread notice has Mark read. The client reads `audience`
  through a local type: `bff-firm.yaml`'s `NotificationInboxItem` still lacks the field (owner of that contract to add it).
- A notice opens its record: `noticeTarget` turns the `path` the notice already carries (ids only, never content)
  into a record (`/firm/jobs|requests|approvals|proposals|records/<type>/<id>`, invoices and AML files too) or a firm
  screen (client, time, registers, calendar), through `resolveLink` (R03). `useOpenNotice` opens a record as the sheet
  over the list in the frame and on its own screen elsewhere (like `useOpenRecord`) and marks the notice read. A notice
  whose path names no firm record or screen (the firm home it falls back to, a single reference, a portal path) is plain
  text, not a link (`update-open-<id>`, `notice-open-<id>` exist only for those that resolve).
- On a phone Updates stays its own screen: Notifications (under More), with its inbox section; its notices open their
  record the same way. The tab bar shows the unread count as a badge on **More** (`tabBadge` in `FirmShell.tsx`,
  `CountedTabs` reads `useUpdates` and reads again on every screen change), spoken as "More, n new updates" (`firm.tab.moreCount`);
  no badge on a failed read or zero. Tests `test/updatesSheet.test.tsx`, `test/firmTabBadge.test.tsx`.
- Create and edit: the client has no centred create dialog today. Edit is inline in the record panel (Details tab, on
  the sheet and on the full screen alike) and the `interview` forms are full screen; nothing is clearly wrong, so
  nothing was changed. A centred create dialog on the web frame belongs to the item that adds the create flows.

## Command palette (AF46)

- Ctrl K / Cmd K and the search button open one palette (`SearchOverlay`, inside `SearchHost`; test ids `search-open`,
  `search-overlay`, `search-input` unchanged, hits still `hit-<id>`). Three groups in this order: Records (the
  `api.search` hits, two characters or more, as before), Pages and Commands. Pages and Commands are filtered by the typed
  words (all words contained in the label) and show on an empty field.
- Pages (`model/palette.ts` `pageEntries`): the sidebar's items (`navGroups`) plus the screens of More (AML, intake,
  NRA letters, template library, notices, access log, registers, availability, hand-back), by the same permission rules
  as the sidebar and the More screen (`recordLinks`, `can`). Commands (`commandEntries`): new task, new client or lead,
  new one-off job, new proposal, log time or start a timer, write an e-mail (the Inbox reply flow), book a meeting
  (`meeting.write`), upload documents, new invoice draft, invite a colleague and firm settings (both `firm.manage` only,
  via `canSeeSettings`). The four "New …" commands (action `create`) open `CreateDialog` over the page (`SearchHost`
  holds it; `model/quickCreate.ts` `canCreate`: `job.write` for tasks and jobs, `client.write` for a lead,
  `proposal.write` for a proposal); the others go to the screen that holds their flow. A command needs its page to be
  allowed (Today, Leads, Pipelines, Engagements for the "New …" ones).
- Picking a record uses `useOpenRecord` (side sheet in the frame, full screen elsewhere); a client opens its overview;
  a hit without a screen is a disabled option. Picking an entry closes the palette.
- Keyboard: ArrowDown/ArrowUp move the active option (wrapping), Enter runs it, Esc closes (`SearchHost`) and focus goes
  back to the element that opened it. Recents (the last five picked, per session, in `SearchHost` state, no storage)
  are listed first inside their group and spoken as "Recent".
- Accessibility: the field is a `combobox` (`aria-controls` the `listbox`, `aria-activedescendant` the active option's
  id), options are `role="option"` with `aria-selected`, groups are labelled `group`s, the overlay is a `dialog`, and a
  polite status line gives the result count. Focus stays in the field (the options are not tab stops of their own).
- Conversation thread hits (AX12, server flag `firm.conversation_search`): type `threads`, a fixed label (never a subject),
  `clientId`, state `open|archived`. A thread has no screen of its own: the hit opens
  `/firm/inbox?thread=<id>&client=<clientId>` (`inboxHref`; without a client `?thread=` alone), see "Inbox deep links" below. Line one is the type word and the client's name (`useClientNames`: a client hit of the
  same answer first, else one `list clients` call, only when a thread hit needs it); an unknown client leaves the word
  alone. Line two: type word and `Open`/`Archived` (`firm.search.thread.*`). `test/threadHits.test.tsx`.
- The client portal (`app/portal`, `features/portal`) never renders `SearchHost`: no palette and no firm search there
  (`test/commandPalette.test.tsx` scans the sources). Text: `i18n/paletteMessages.ts`. No new BFF routes.

### Create dialogs, My tasks and the automation rules

- `components/CreateDialog.tsx`: one modal (`role="dialog"`, `aria-modal`, focus trapped on the web, Esc and Close leave)
  per flow: New task (`QuickCreateForms` `NewTaskForm`: title, client or none for internal work, assignee, due date,
  priority, note; `source: manual`), New job (`NewJobForm`: client, company or person, kind of work from the live
  services, title, period, due, preparer), New client (the Leads form `NewLead`), New proposal (`ProposalFormView` of
  the Engagements page). An accepted create is announced and closes the dialog; a refusal stays with the typed values.
  A member whose roles do not allow the flow sees a sentence instead of the form; the services check again. Opened from
  the palette (and N), Today (My tasks, "New task") and Pipelines ("New job").
- Today → My tasks (`MyTasksCard`, `job.read`): `GET /tasks?assignee=<memberId>`, open and in-progress tasks, due
  first, the server's moves on each row.
- Settings → Automations (`AutomationSettings`, `AutomationRuleForm`, `model/automations.ts`; `automation.manage`, else a
  sentence and nothing is read): the rules as "When … → then …" with an on/off switch (`role="switch"`, the server's
  `pause`/`resume`), edit (merge patch with the version; empty fields sent as null) and delete (confirmed). The form
  offers work-service's closed lists (events, `notify.requested` or `work.create_from_template`, recipients, portal
  rights), one optional "only if field = value" condition (further conditions are kept), days after and repeat. Pipelines
  links "All rules" for the same permission. Text: `i18n/quickCreateMessages.ts`. Tests: `test/firmQuickCreate.test.tsx`.
  No new BFF routes (the record routes of `automations` and `tasks`).

### Web shortcuts of the firm frame (AF46)

- `useFirmShortcuts` (mounted by `WorkspaceFrame`, so only in the wide web frame; `useKeydown` is a no-op on native and
  the phone and tablet never render the frame): **N** new, **C** comment, **G** then a letter within 1.5 s
  (`GO_WINDOW_MS`) to go to a page, **?** the list. Pure rules in `model/shortcuts.ts` (`firmKeyOf`, `goHref`,
  `FIRM_SHORTCUT_ROWS`).
- Never while typing (`isEditableTarget`: input, textarea, select, contenteditable), with Ctrl, Alt, Cmd or Shift held
  (Shift only for `?`), or while a modal dialog is open (`[aria-modal="true"]`: the palette, the help). Ctrl/Cmd K stays
  `SearchHost`'s.
- **G targets**: T Today, I Inbox, P Pipelines, C Clients, D Documents, B Billing, W Workflows (AF52), S Settings
  (AF49). Each only when the member may open the page (`navGroups`, the palette's rules); otherwise nothing
  happens.
- **N choice**: opens the palette on Commands only (`SearchHost` `commandsSignal`, `SearchOverlay` `only`); the "New …"
  commands there open their create dialog (see the palette section).
- **C**: shows the Comments tab of the open record sheet and focuses its field (`RecordSheet` `commentSignal`,
  `model/focusComment.ts` waits up to two seconds for the thread). No sheet, or a record without a thread: nothing.
- **?** opens the firm list through the R06 `ShortcutsDialog` (now with `rows` and focus return to the opener; Esc, the
  backdrop and Close shut it). While the frame is mounted it claims `?` (`interview/helpOwner.ts`), so the root's
  taxpayer list stays closed. Palette entries for pages with a G-letter show `G T` and so on (`PaletteEntry.hint`)
  on the web only; on a phone the same palette shows no hints. Text: `firm.shortcuts.*` in `i18n/paletteMessages.ts`.
  Tests: `test/firmShortcuts.test.tsx`.

## Workflows page (AF52)

- `/firm/workflows` (`app/firm/workflows.tsx`, `WorkflowsScreen`), for every member (owner decision 2026-12-18): in the
  sidebar's Firm group, in More on a phone, in the palette's Pages and on **G then W**. One read, `api.workflows()`
  (`GET /api/firm/v1/workflows`): the record kinds with their served statuses, and the firm's rules (or why they are not
  shown: `forbidden` without `automation.manage`, `unavailable`).
- Tablet and web: tabs Map, Daily journeys, Lifecycles, Automations, Every button, Design decisions (`SheetTabBar`), the
  place in the address (`?tab=`, and `?kind=<type>` for one workflow in full: statuses explained, handoffs, rules, a
  link to its screen). Phone (`useNarrow`): `WorkflowsPhoneList`, one read-only list with no tabs, buttons or links.
- Text: the chrome in `i18n/workflowMessages.ts`; the explanations in one data module, `features/firm/model/workflowGuide/`
  (stages, each kind's name, purpose, screen and the meaning of every status, handoffs with the trigger event that can run
  them, automation events and commands, journeys, buttons, decisions; bg and en). A handoff shows "Rule, on/off" when a
  served rule has its event, else "Staff or client". `test/workflows.test.tsx` fails when a status the BFF serves
  (`apps/bff/src/models/recordStatuses.ts`) has no explanation, an explanation names a status that is not served, a kind
  is in no stage, or a link names no firm route.
- The record sheet's How it works tab (`HowTab`, now given the type) adds the same `WorkflowKindHow` for its kind with the
  record's status marked "now" and "All about this workflow" (to `?tab=lifecycles&kind=<type>`); nothing extra while the
  read loads or when it fails.

## Accessibility baseline for the firm and the portal (AF47)

What every firm and portal page promises, on the web and on a phone; the rules are tested in `test/a11yFirmPortal.test.tsx`
(jsdom) and `test/contrast.test.ts`, and checked with axe in `packages/e2e/tests/firm/accessibility-baseline.spec.ts`.

- **Dialogs and sheets.** Modal ones close on Esc and give focus back to the element that opened them: the help sheet, the
  stage drawer, the capture sheet and the shortcuts list are react-native-web `Modal`s (it traps Tab, closes on Esc through
  `onRequestClose`, restores focus); every `<Modal>` also carries `accessibilityViewIsModal` (native), checked over the
  sources. The palette (`SearchHost`, not a `Modal`) traps Tab itself (`web/focusTrap.ts`: `useFocusTrap`, `trapTarget`),
  closes on Esc and returns focus (AF46). `SideSheet` (records, updates) is **non-modal on purpose**: a `complementary`
  landmark beside a list the person keeps working in; it has Esc, focus in and focus back, but no trap and no `aria-modal`
  (the reason is in its doc comment, and a test pins it).
- **Skip link.** `SkipToMain` (`components/SkipToMain.tsx`, test id `skip-to-main`) is the first tab stop of the wide frame,
  the narrow firm layout and the portal shell, hidden until focused; it focuses `MainLandmark` (`#main-content`,
  `role="main"`, `tabIndex -1`) around the tabs. Web only; the questionnaire keeps its own (`frame.skip`).
- **Live region.** `AnnouncerProvider` (in `Providers`) renders one visually hidden polite status region;
  `useAnnounce()` speaks a message, `<Announcement message={...} />` speaks when its text appears or changes (the same text
  twice is spoken twice). Wired to: record saved/done, capacity saved, portal branding saved, portal invitation sent, retention
  erased, upload done, template-library seed, notification settings saved, portal feedback thanks. Those texts lost their
  `alert` role (a confirmation is polite, an error stays an alert). The save indicator keeps its own region.
- **Headings.** `Text` with `accessibilityRole="header"` and no `aria-level` is an h1 for the page-title variants (`title`,
  `question`, `questionLarge`, `greeting`) and an h2 otherwise (`headingLevel`); react-native-web would draw every one as an
  h1. `FirmFrame` gives each firm and portal page its one h1 (`firm-title`); panels, planner members, dialogs and sheets are
  h2 (`aria-level={2}`). The portal brand bar is a `banner`, not a header.
- **Language.** `Providers` sets `document.documentElement.lang` to the chosen language (`web/documentLanguage.ts`); the static
  page (`public/index.html`, written from `src/web/page.ts`) starts as `bg`, the default.
- **Enter on a row.** Rows are `Tap`s with role button, which react-native-web draws as a real `<button>`: Enter clicks it.
  **Fixed:** a `Tap` with `role="link"` (the sidebar items, `LinkButton`) is a `div`, and the browser sends no click for Enter
  there, so Enter did nothing; `Tap` now opens it on Enter (`enterOnLink`, not on key repeat). A test fails on a bare
  `Pressable` or an `onClick` in the firm and portal sources.
- **Contrast.** The primary button (`onBrand` on `brand`, and on `brandPressed`) and the brand text of the secondary button and
  links are at least 4.5:1 in both themes (`contrast.test.ts`); the tokens already passed, none changed.
- **Native.** Dialogs have `role="dialog"` and `accessibilityViewIsModal`; titles are headers; the live region is
  `accessibilityLiveRegion="polite"`. Owner checks with TalkBack and VoiceOver stay in the R08 list.
- **Still open (gaps).** Not every confirmation text of the client is on the announcer yet (the taxpayer screens keep their own
  live regions and alerts); the axe spec was written without a running stack and **has not been run**.

## Client page at a glance (AF50)

`ClientOverviewScreen` reads one BFF route (`api.clientRail(id)` = `GET /api/firm/v1/clients/{id}/rail`, `useClientRail`) and
shows `ClientRail` (`components/ClientRail.tsx`): lead, backup, AML status, risk, fee, money owed, since; the next four
open jobs (each opens its record); the quick actions (`model/rail.ts`: write an e-mail, book a meeting, add a task, upload
documents, log time, one-off invoice, add a person). From 1024 px the rail sits beside the content (300 px); below that,
on a phone too, it is one summary card at the top of the list with the quick actions behind a "Quick actions" button.
A quick action opens the existing screen with `?client=<id>` (inbox, calendar, pipelines, documents, time, billing);
"Add a person" scrolls to the contacts card. Each action needs its permission (`can`), a former client has none. The header
keeps back, at most three buttons (`headerButtons`: Message, and Request documents as the one primary) and the data-protection
links. A failed part shows a dash and one "try again" (`partial-rail`); a failed rail leaves the page working. The company
switcher is on the rail (`rail-companies`, from `companies` of the rail answer: id, name, kind, only when the group
has several; it sets the same company scope as the page's `entity-filter` row, which shows only while the rail has no
switcher). The page has no tabs yet; the rail is
laid out to sit beside every tab when they come (AF51). Tests: `test/clientRail.test.tsx`.

## Button hierarchy (AF48)

- Variants (`components/ui.tsx`, `components/buttons.tsx`), each marked `data-variant` on the web: `primary` (`PrimaryButton`),
  `secondary` (`SecondaryButton`, the row `ChipButton`), `tertiary` (`LinkButton`: cancel, navigation) and `danger`
  (`DangerButton`: red outline, never filled, so never the primary). One primary per area; `Area` (`data-area`,
  `kind="row"` for a list row) is the unit. `Section` (card of a firm screen), `RowCard`, the confirm dialog and the record
  footer are areas; a row holds no primary at all.
- Destructive actions (`components/destructive.ts`: remove, revoke, withdraw, write off, credit, deactivate, delete, void, or
  the envelope kind `delete`) are danger and always confirmed. `DangerAction` (`components/ConfirmDialog.tsx`) is the
  button and its in-place `ConfirmDialog` (`role="alertdialog"`, confirm is a danger button, Cancel a link;
  `reasonRequired` holds the confirm until a reason is typed). The action runs only from the confirm. Test ids: trigger
  `<id>`, dialog `confirm-<id>`, buttons `confirm-<id>-yes` and `-no`, reason `confirm-<id>-reason`.
- Record footer (`ActionBar`, area `record-footer`; sheet and full screen share it): the first non-destructive transition is
  the one primary (the next step); Edit and the other actions are secondary; destructive ones open `ActionForm`, which is
  then a confirm dialog (a write-off always asks for a `reason` input, sent with the move). `MoveButtons` on a row: secondary
  chips, destructive moves red with confirm (a write-off with a reason; `onMove` gets the optional `input`).
- Applied to: team (deactivate with handover, invite and absence removal), credit note, document to bin, unpin fact, role and
  related-client removal, device removal, portal access removal, capacity override, saved payment method, withdrawing a
  document request, revoking a delegation (own confirm, now danger). Text: `i18n/buttonMessages.ts`.
- Tests: `test/buttonHierarchy.test.tsx` with `test/support/buttonHierarchy.ts` (`hierarchyProblems`: two primaries in one
  area or a primary in a row; `dangerWithoutConfirm`: presses every danger trigger and reports those that open no dialog).
  Add a new screen to the last `describe` there.
- Gaps: the record footer is the bottom of the panel, not pinned in `SideSheet` (a layout change in a shared file); the taxpayer
  flows (account deletion, children, repeater tiles, tier downgrade) keep their own confirms and are not on `DangerAction`; a
  reason typed in a removal confirm is not stored for the plain removals (only write-off and credit send one).

## Tabs with their own addresses (AF49)

- Two areas of the firm are tabbed, each tab a route that can be linked and reloaded (`model/tabAreas.ts`: `AREA_TABS`,
  `parseTab`, `tabHref`). **Settings** `/firm/settings/<profile|team|roles|timesheets|inboxes|notifications|automations|portal>`
  (sidebar item and `G S`, for `firm.manage`; others see one line saying settings are for those who manage the firm,
  except **Roles**, which every member opens).
  **Billing** `/firm/billing/<invoices|unbilled|rules>`. Routes: `app/firm/settings/{index,[tab]}.tsx`,
  `app/firm/billing/{index,[tab]}.tsx` (the old `billing.tsx` is gone; `/firm/billing` still resolves). An unknown tab
  redirects to the area's own address. The nested routes are declared hidden in `FirmShell` (`billing/index`,
  `settings/index`, `billing/[tab]`, `settings/[tab]`).
- Wide (600 px and more, native too): `AreaPage` shows the area title and a strip of links (`area-tab-<key>`, `aria-current`
  on the current one); the area address redirects to the first tab. Phone: the area address is a list of pages (`area-row-<key>`,
  title and one line each) and a tab page shows its own title with a back link (`area-back`); no strip. Components:
  `components/AreaTabs.tsx`, `SettingsTabs.tsx`, `BillingScreen.tsx` (prop `tab`; the in-page chips are gone).
- **The client page is tabbed the same way** (design `docs/demo/firm-workspace-v2.html`, client page; `model/clientTabs.ts`):
  `/firm/clients/<id>/<overview|work|documents|messages|accounting|compliance|billing>` with `?company=<id>` for the company switch,
  routes `app/firm/clients/[id]/{index,[tab]}.tsx` (screens of the clients stack, so each tab is a history entry; an unknown
  tab redirects to `/firm/clients/<id>`). Overview: group, companies, people, facts, assignment, pinned facts, contacts,
  portal access, referral, related people. Work: jobs (the tab shows their count), requests, questionnaire. Documents:
  bookkeeping bridges and a link to `/firm/documents?client=&entity=` (the screen now opens on them). Messages: the client
  conversation (`mail.read`, otherwise one line). Accounting (only for a member who may read VAT or payroll, `tabsFor`):
  the sections "VAT workspace" and "Payroll workspace". Compliance: authorities (powers of attorney), links to AML files and NRA
  letters. Engagement and billing: invoices, the individual proposal, links to billing and engagements (`tabLinks` keeps
  only the links the member may open). Wide: header, strip `client-tab-<key>`, rail beside (desktop) or above (tablet);
  `/firm/clients/<id>` shows Overview. Phone: the client address is the rail summary and a list of pages
  (`client-row-<key>`); a tab page has its own title and `client-tab-back`. Components: `ClientOverviewScreen.tsx`
  (prop `tab`, `company`), `ClientTabs.tsx`, `ClientFile.tsx` (cards per tab). Tests: `test/clientTabs.test.tsx`.
- **Roles** (`components/RolesTab.tsx`, `RoleEditor.tsx`, `model/roles.ts`; 2026-12-22): the matrix roles x permission
  groups from `GET /api/firm/v1/roles` (✓ all, ◐ part, – none; a group opens to its permissions) and who holds which
  role. A member with `firm.members.manage` changes a colleague's roles (members whose record lists `edit`): choose,
  review (roles before and after, groups gained or lost), save as `PATCH members/<id>` `{roles}` with the version read.
  `last_partner` (409) shows its own line and keeps the choice open. Team links to it (`team-roles-open`).
- Invoices filters are All, Draft, Sent, Overdue and Paid, each chip with its count and total (`invoiceTotals`,
  `filterOf`; sent = issued or part paid and not past due; overdue = marked overdue or past due and open; totals per currency,
  never added across currencies; credit notes and credited invoices are in All only). One read of the first 100 invoices
  feeds the chips and the list (`RecordList` `head` may be a function of the records read). The old server-side status
  filter is replaced by this client-side one.
- **Reminding about an invoice** (`remind-<id>` in `PaymentBox`, `components/BillingForms.tsx`): 202 reloads the list. The
  429 `reminder_rate_limited` is no failure: `ApiError.details` carries the problem's members, `reminderRefusal`
  (`model/billing.ts`) reads `reason` and `nextAllowedAt`, and the box keeps one caption `remind-limited-<id>` under the buttons
  (interval: "A reminder was already sent. The next one can go out after <date and time>"; cap: "This client has had the most
  reminders allowed for now. ..."; a missing or unreadable time, or an unknown reason, gives the generic "A reminder cannot go
  out just now. Try again later."). The time is `formatDateTime` (Europe/Sofia, `dd.mm.yyyy HH:MM` bg, `dd/mm/yyyy HH:MM` en);
  the limits themselves are never printed. The line stays until the next press that goes through or the screen is left; no
  countdown and no screen notice. Any other error keeps the generic notice. Tests: `test/firmReminderRefusal.test.tsx`.
- Tab contents use cards that exist: profile = firm settings summary; team = weekly hours + link to Team; timesheets = time
  rates card + link to Time; inboxes = firm e-mail card; notifications = firm defaults + link to the member's own
  notifications; portal = portal branding + link to the access log; Unbilled work = extra work list; Payment rules =
  billing settings (due days, reminders). **Gaps:** Automations has no settings behind it (links Recurring work and
  Templates); Portal security has none either (links the access log); E-mail inboxes shows the firm address and domain only
  (mailbox rules are in the Inbox); the More tab still shows its own settings section (unchanged).
- Text: `i18n/areaTabsMessages.ts`. Tests: `test/areaTabs.test.tsx`.

## Cookie consent (V09, flag `cookies.consent_banner`, default off)

`features/cookieConsent`. With the flag off nothing is shown, read or stored, and the app sets no non-essential cookie and calls no third party (it has no analytics today). With it on, **the web only** shows `CookieConsent` (mounted in `app/_layout.tsx` below the screens, in the page flow, so it never covers the primary action; a labelled `region`, not a modal, no live region): "Приеми" / "Откажи" are two `SecondaryButton`s of one variant and size (a test compares them), "Настройки" is a quieter link and opens one switch per purpose. Strictly necessary is shown as always on; nothing is pre-ticked; the purposes come from the one list `CONSENT_PURPOSES` in `model/consent.ts` (today `analytics`, which nothing uses yet). Phones have no cookies, so they show nothing and have no row (`applicablePurposes(false)` is empty); add a purpose there only when a native one exists.

The decision is the record `{version, decidedAt, purposes}` in the browser's `localStorage` (key `tf_cookie_consent`, `api/consentStorage.ts`; the web keystore adapter keeps nothing between visits, so it cannot hold it). It has no identifier and nothing is sent to a server (no BFF endpoint: the cookie notice asks for no server-side proof). `decidedAt` comes from an injected `Clock` (`systemClock` by default). Raising `CONSENT_POLICY_VERSION` makes every older record count as no decision, and the banner asks again. The footer link (`CookieSettingsLink`, rendered inside V08's `LegalFooter`, web, flag on) and the Account row (`CookieSettingsSection`, right after the Legal section) reopen the settings, which start from the stored choice; saving withdraws or grants.

**Non-essential code must ask first:** `import { isAllowed } from '../cookieConsent'` and call `isAllowed('analytics')` (synchronous, also outside React) before it stores anything in the browser, sets a cookie, or calls a third party. It is false with no stored decision, after a version change, after "Откажи", and before the stored record has been read. Never read `localStorage` or the record directly. A new purpose goes in `CONSENT_PURPOSES` with its two texts in `i18n/cookieConsentMessages.ts` and, if it sets a cookie, an entry in `docs/legal/cookies.yaml` and a policy-version bump. The banner links to the cookie notice (`COOKIE_NOTICE_HREF` = `/legal/cookies`, V08). Tests: `test/cookieConsent.test.tsx`, `test/a11yCookieConsent.test.tsx`.

## Cookie consent (V09)

Flag `cookies.consent_banner` (off by default, web only). With it on, `features/cookieConsent` shows a banner in the page
flow with "Приеми" and "Откажи" as two buttons of the same kind and a quieter "Настройки" link; the decision is a
versioned record `{version, decidedAt, purposes}` in `localStorage` under `tf_cookie_consent` (no identifier, no server
call). A footer link and a row on the Account screen reopen the settings. On a phone nothing is shown: no purpose applies.

Rule: any non-essential code (analytics, third-party requests) must ask `isAllowed(purpose)` from
`features/cookieConsent` first. It answers false without a stored decision, after "Откажи", and when
`CONSENT_POLICY_VERSION` has changed; a new purpose goes in `CONSENT_PURPOSES`, gets a `docs/legal/cookies.yaml` entry
and bumps the version. The banner links to `/legal/cookies` (V08).

## Bank statement view and bookkeeping bridges (AF41 firm slice)

- Client flags `firm.bank_import` and `firm.bookkeeping_bridges` (both default off, now `client: true`; the BFF evaluates
  them per user, document-service still decides per firm and answers 404, which the screens show as a note).
- `StatementPanel` (`features/firm/components`): under a firm file of kind `bank_statements` (flag `firm.bank_import`) a
  "Statement" chip in `FileRowTools` opens period, opening and closing balance and the transactions per statement, amounts
  through `formatMoney`; with `firm.bookkeeping_bridges` also "Export CSV" (comma, or semicolon for Excel), saved through the
  platform's `saveBlob`. `BridgesCard` on the client file (`ClientFile`, absent while `firm.bookkeeping_bridges` is off):
  the documents index as CSV and the SAF-T readiness form (size class, VAT, two optional amounts, currency BGN or EUR);
  the answer shows the phase or the missing facts or the source candidates and, whenever a date is unconfirmed, the
  `[verify]` caveat text ("check nra.bg"), plus "engineering reference, not legal advice". Facts are typed per check and
  never stored. Text: `i18n/bookkeepingBridgeMessages.ts`; model: `model/bridges.ts`. Tests: `test/bookkeepingBridges.test.tsx`.
- Journal import (AF41, client flag `firm.journal_import`, default off; document-service still decides per firm): on the
  Documents tab of the client file, next to `BridgesCard`, `JournalImportCard` (absent while the flag is off) with a help
  line naming the layout `taxfiller.journal.v1` and its columns. `JournalMapping` is the account mapping of the chosen
  entity as an editable table (source account, target account, optional note; add and remove rows; saved with the version
  read as `If-Match`; a 409 `record_changed` shows "changed by someone else" and reads the mapping again). The web file
  picker takes a CSV (checked on the device: `.csv`, not empty, at most 5 MB) and `HttpFirmApi.previewJournalImport` sends
  its bytes as `text/csv` (`Api.request` option `raw`, the one change in `api/client.ts`). `JournalPreview` shows counts,
  totals per currency as the decimal strings the service sent (never parsed to a number), period and the unmapped accounts,
  with "Add them to the table"; Confirm is disabled while accounts are unmapped and asks first (it cannot be undone);
  Discard asks too. Each refusal code has one sentence (`journalNoticeKey`); a refused file lists its first issues (row,
  column, code, never cell text). `JournalList` (earlier imports, newest first, status and date, paged) and `JournalLines`
  (paged). Saving the mapping does not change an open preview: preview the file again. Text: `i18n/journalImportMessages.ts`;
  model: `model/journal.ts`; calls: `hooks/useJournalCalls.ts`. Tests: `test/journalImport.test.tsx`, `test/journalImportApi.test.ts`.
- Entity size class (AF41): the entity's record form (`model/recordFields.ts`) has "Size class" (an enum with an empty
  "Not set" choice, which clears it) and "Size class as of" (the balance-sheet date); practice-service refuses one without
  the other or a future date. `ClientFile` passes `BridgesCard` the stored class of the chosen entity, or of the only one
  (`storedSizeClass`); the SAF-T form starts from it (`saftFormFor`; the member may change it, the request stays as it was)
  and shows "Stored for this entity: <class>, as of <date>" (`saft-stored`) so a stale class is visible. Tests:
  `test/firmEntitySizeClass.test.tsx`.
- Not built: uploading a camt.053 or MT940 file from the client (the upload picker still accepts PDF, JPEG and PNG only).

## Live chat (AF15, flag `firm.live_chat`)

- **One chat model for both sides** (`features/chat`): `model/chatLines.ts` (bubbles per side, queued bubbles, "seen"),
  `hooks/useLiveChat.ts` (a `ChatSource`: list, send, state, read), `components/ChatView.tsx`. The portal Messages tab
  (`portal/hooks/useChat.ts`, `MessagesView`) and the firm client file's chat card (`chat/components/FirmClientChat.tsx`,
  on `ClientOverviewScreen` for `mail.read`; `api/firmChatApi.ts`) use it.
- **Offline queue (on MB06).** `model/chatOutbox.ts` keeps written messages per person and chat in the persistent store
  (`taxfiller.chatOutbox.v1`; memory on the web, keystore on a phone), each with its own idempotency key kept across
  retries. `hooks/useChatOutbox.ts` sends in order at once, on `online`, every 15 s while one waits, and on "Try again";
  no connection or a 5xx leaves it waiting, another refusal marks it not sent (Try again / Remove). Sign-out empties it
  (`providers.tsx`).
- **Live.** `chat.changed` (thread id) from the event stream refreshes the open chat: the firm's stream, and for the
  portal `GET /api/portal/v1/events` through `FirmLiveProvider` in `PortalShell` (phones poll every 30 s, no
  EventSource). While the chat is open with something unread the caller's marker moves (`POST .../chat/read`); "Seen"
  shows under the latest own message the other side read. The portal Messages tab has an unread badge
  (`usePortalUnread`). With the flag off the state calls answer 404 and the chat works as before without counts or "seen".
- **Phone push** for the firm comes from notification-service (`conversation.client_message`, no message text); the
  notification opens the client file.
- Text: `i18n/chatMessages.ts`. Tests: `test/liveChat.test.ts`, the Messages cases of `test/portalScreens.test.tsx`.

## Error reports (OP01b, ADR 0005)

`features/errorReporting` sends unexpected JavaScript errors to the self-hosted GlitchTip with an own sender (no SDK). Off unless `EXPO_PUBLIC_ERROR_TRACKING_DSN` holds a public DSN (a key, never a secret; a DSN with a password is refused). `ops.error_reporting` is a server-side flag (`client: false`), so the app gates on configuration and on the person's `analytics` cookie consent (assumption, ADR 0005; phones have no consent record and send nothing). `installErrorReporting()` runs in `app/_layout.tsx`: web `error` and `unhandledrejection`, native `ErrorUtils` global handler (the previous handler still runs); `AppErrorBoundary` reports render errors and shows an apology with a retry; `RouteTracker` keeps the route template (`/documents/[id]`, groups left out). Expected errors (`ApiError`, failed or aborted requests) are never reported; one error object is reported once. Scrubbing (`model/scrubber.ts`) mirrors the BFF: the log patterns (generated into `model/patterns.generated.ts` by `node scripts/error-patterns-gen.mjs`, then prettier; a test compares them with the JSON) plus names, Cyrillic, UUIDs and digit runs; an event that still matches is dropped. The event has no URL, user, request, breadcrumbs or component stack. At most 10 a minute, 2 s timeout, no retry, a failed send is dropped, `report` never throws. Tests: `test/errorReporting.test.ts`, `test/errorReportingBoundary.test.tsx`.

## VAT workspace (TX17, flag `firm.accounting`, `client: true`)

`features/firm/vat/` (`api`, `hooks`, `model`, `components`), text `i18n/vatMessages.ts`. Calls: `accountingCalls`
(`useAccountingApi`), with no automatic repeat of a write. Links (sidebar and palette `vat`, More, the client tab) show only
with the flag and `accounting.read` (`model/access.ts`); a page opened by its address says why it is closed
(`AccountingGate`). The service decides on every call.

- **Client page, tab Accounting** (`ClientAccounting`): one company is chosen by itself, several are asked. `ProfileCard`: VAT
  number, ground, period, schemes, coefficient of the year, who files; the form changes the latest period and keeps the
  earlier ones (`model/profileDraft.ts`). `VatMonthsCard`: months newest first with state, last day, result and what blocks.
- **`/firm/vat?month=YYYY-MM`** (`VatFirmScreen`): the month across the firm with a filter per step. State only: the page
  says that amounts and errors are in the month of each company. `firm.manage` switches the second person's approval.
- **`/firm/vat/<id>?section=`** (`VatMonthScreen`): Overview (result, blockers, moves), Sales, Purchases, Checks, Return, VIES,
  Files, History. Every change reads the month again; the rows on screen stay until the new ones are there.
- **Ledgers**: `LedgerTable` keeps the heading, the sums and the row for typing in place and draws only the rows in view; rows
  come 200 at a time. Enter saves the typed row (`EntryRow`) and the next keeps the type and the date. A total column follows
  its parts until a person writes another total (`amountsWith`; which column is a total comes from the layout). A row opens
  in the side sheet, on a phone instead of the list of cards. Amounts are decimal text, never a number.
- **Nothing of the law is here.** Column names, document types, cells, rates and grounds come from `vat/layout`; the return,
  its explanations and the findings from tax-engine. `verify` and `notChecked` are always shown. Only two things are display
  choices of ours: under which heading a cell stands (its first digit, `model/returnCells.ts`) and the sentences for the
  stored `needsPerson` keys (`model/reasons.ts`; keep them like `personReasons` in the pack's `vat-postings.yaml`).
- **Files from another program** (`ImportPanel`): preview first (sums now and after, rows that are there already), then the
  import. **From a document** (`PostingPanel`): a person types the facts, the rules propose rows with their reason and ground,
  and the rows are stored as drafts; the scanner gives no facts for firm files yet.
- **Moves** (the shared `MonthMovesCard`): the service's `actions` decide; a move that is not offered stays visible with its reason. The
  product submits nothing, and Overview and Files say so.

Tests: `test/vatModels.test.ts`, `test/vatMonth.test.tsx`, `test/vatClient.test.tsx` (fixtures `test/vatFixtures.tsx`); browser:
`packages/e2e/tests/firm/vat-month.spec.ts`.

What is not about VAT is in `features/firm/accounting/` and used by payroll, company tax and the books as well: the month's states and moves
(`model/monthMoves.ts`, `MonthMovesCard`), its head, history and the list across the firm (`FirmMonth`), the gate
(`WorkspaceGate`), amounts, days and months as text, refusals (`model/notices.ts`), table cells and `SimpleTable`. A part takes a
`scope` (`vat`, `payroll`, `corp` or `books`): its texts are `firm.<scope>.*` and its test ids `<scope>-*`.

## Payroll workspace (TX18, flag `firm.payroll` with `firm.accounting`, `client: true`)

`features/firm/payroll/` (`api`, `hooks`, `model`, `components`), text `i18n/payrollMessages.ts`. Permissions
`accounting.payroll.read|write|close` (`model/access.ts`): links hide without the right to read, forms without the right to write.

- **Client page, tab Accounting** (`ClientPayroll`): `EmployerCard` (kept in the accounting profile, so it needs `accounting.read`;
  VAT and payroll share one read of it), `RunsCard` (months with totals and blockers), `PeopleCard` (a person, then the contract in
  three steps; an agreement starts from the terms of the day before it and sends only what differs), `MonthRecords` (absences as a
  calendar on a wide screen and a list, civil payments). The personal number is typed once and only its mask comes back. There is no
  field for a diagnosis; a sick note is entered in two parts, and the form says why.
- **`/firm/payroll?month=YYYY-MM`** (`PayrollFirmScreen`): the month across the employers, state only.
- **`/firm/payroll/<id>?section=`** (`PayrollRunScreen`): Overview (totals, accounts, computation, blockers, moves, when it was
  paid), Numbers, Payslips, Checks, Declarations, Payments, Comparison, History.
- **Numbers of the month**: `InputTable` on a wide screen (Enter saves the row and goes to the same column of the next person),
  cards and `InputForm` on a phone or in a locked month. Saves go one after the other with the version the last one answered
  (`useInputSaver`); the month is read again when none is waiting.
- **Payslip** (`PayslipView`): the engine's explanation stands under each line, so it is printed too (`web/print.ts`).
- **Nothing of the law is here**: names of codes and fields come from `payroll/layout`, amounts, findings and explanations from
  tax-engine, dates from `payroll/due`. `verify` and `notChecked` are always shown. One code is known by name: `P11` (a large change
  of the gross) marks a row of the comparison.
- The product files nothing and moves no money, and no file for declarations 1 and 6 is made; the pages say so. A month is "given
  for review" and "marked as filed", never "sent" (a test reads the copy for it).

Tests: `test/payrollModels.test.ts`, `test/payrollMonth.test.tsx`, `test/payrollClient.test.tsx` (fixtures
`test/payrollFixtures.ts`); browser: `packages/e2e/tests/firm/payroll-month.spec.ts`.

## Company tax (TX19, flag `firm.corporate_tax`, `client: true`; needs `firm.accounting`)

`features/firm/corporate/` (`api`, `hooks`, `model`, `components`), text `i18n/corporateMessages.ts`. The state, the moves,
refusals, amounts and days are those of `features/firm/accounting` with the scope `corp`. Permissions `accounting.write|close`
(`model/access.ts`).

- **Client page, tab Accounting** (`CorporateYearsCard`): the tax years of the company with state and tax owed, and a field that opens
  one (the year whose return is next is filled in).
- **`/firm/corporate/<id>?section=`** (`CorporateYearScreen`): overview (tax, what is missing, steps, last days, what a person files by
  hand, moves), figures, adjustments, assets, losses and differences, tax on expenses, instalments, dividends, size and audit, working
  paper, history with the paper of each close. A year whose pack has no company tax shows the overview and the history only.
- **From the books** (`BooksOfYear`, `model/books.ts`): with `firm.bookkeeping` on, the figures offer income and expenses of the year from
  `books/year-figures`, without the company tax itself, and name marked expenses with the section that asks about them. Nothing is
  filled in by itself, and books that do not answer are simply not shown.
- **Forms are data**: `model/forms.ts` lists the fields of each part, `DraftForm` draws them, `model/drafts.ts` reads them. A new field of
  the contract is one line there plus its label (`test/corporateModels.test.ts` fails without either). What is typed survives a change
  of section (`DraftMemory`), and a set nobody filled in is sent as null.
- **Nothing of the law is here.** Codes, names, percents, explanations, articles, rows and last days come from `corporate/layout` and the
  answers. The one computation is the subtraction of tax from accounting depreciation, in cents (`assetLines`).
- **Checks nobody stores** (forecast, dividends, size) say so above the form. Payments are numbered, never named.
- **No file**: the note of the engine stands on the overview and on the paper, which prints (`src/web/print`).

Tests: `test/corporateModels.test.ts`, `test/corporateYear.test.tsx` (fixtures `test/corporateFixtures.ts`); browser:
`packages/e2e/tests/firm/corporate-year.spec.ts`.

## Books of a client company (TX29, flags `firm.bookkeeping` and `firm.accounting`, `client: true`)

`features/firm/books/` (`api`, `hooks`, `model`, `components`), text `i18n/bookMessages.ts`. Calls: `booksCalls` (`useBooksApi`) to
`/api/firm/v1/books`; `useBookCalls` runs one write at a time and never repeats it. Links (sidebar and palette `books`, More, the
client's Accounting tab) show only with both flags and `accounting.read` (`model/access.ts`); `BooksGate` says why a page is closed.

- **`/firm/books?month=`** (`BooksFirmScreen`): the month across the firm, with a filter per step. No amounts here.
- **`/firm/books/<company>?section=&month=`** (`BooksScreen`): one chart and one month for all parts, passed down as `Books`
  (`model/workspace.ts`). `changed()` raises `stamp`, and every part reads again; `go()` leads to another part. Without a chart only
  `StartBooks` is offered.
- **Journal** (`EntryForm`, `useEntryEditor`): the difference is always on screen, and nothing is stored while it is not zero (the
  service keeps balanced entries only, drafts too). "Post" stores first and then posts, so a refused post leaves the draft. A posted
  entry has no change, only taking back (`DatedAction`). The lines of a bank entry change only by undoing the match.
- **To post** (`ToPostPanel`): proposals with lines, rule and reasons; what was left out with its reason. Payroll is not named to
  a member without `accounting.payroll.read`. Several drafts are posted one after another; the first refusal stops.
- **Bank** (`BankPanel`, `MovementPanel`, `StatementForm`): suggestions are never ticked by themselves; `chosenItems` refuses more than
  what is left. A statement is looked at by a person (`reviewed`) before its movements go to the books.
- **Assets, reports, month, year, rules**: both plans in one table; print through `web/print.ts`; the checklist says what blocks and
  leads there (`placeOf`); a step that is not offered stays visible with its reason (`model/moves.ts`).
- **Nothing of the law is here.** Accounts, rules, reasons, categories and rates come from the services; `verify` and `notChecked` are
  always shown. Refusals become sentences in `model/notices.ts`; a new code of the service needs its text there.

Tests: `test/bookModels.test.ts`, `test/bookJournal.test.tsx`, `test/bookBank.test.tsx`, `test/bookPeriods.test.tsx` (fixtures
`test/bookFixtures.ts`, `test/bookScreen.tsx`); browser: `packages/e2e/tests/firm/bookkeeping-month.spec.ts`.

## Bank matches (AF41d, flag `billing.statement_matching`, `client: true`)

- **Billing, Bank matches** (`StatementMatchesView`, tab `matches` of `AREA_TABS.billing`; the tab, its link and its phone
  list row exist only while the flag is on, `TAB_FLAGS`): the firm's own imported statements as chips, then per statement
  its credit lines with amount (`formatMoney`, decimal strings), booking date, status and basis, and the proposed invoice
  or the candidates of an unclear match (labels from the invoice list: number, client, total; an id not in the list is
  "not in the list"). Confirm is a secondary chip (an unclear match needs a chosen candidate first); Reject is the red
  `DangerAction`, asked first (AF48). A statement with no proposals yet shows "Find matches". Only what billing returns is
  shown: never a reference, counterparty name or account of the line.
- **Settings, Firm** (`StatementMatchingSetting`, in the profile tab): chips to choose the client group that holds the
  firm's own statements, or none (`firm.manage` decided by billing; a refusal is a line of text; a failed read hides it).
- **Find matches** (`FindMatchesButton`) next to the Statement chip of a `bank_statements` file in `FileRowTools`
  (needs `firm.bank_import` and this flag): proposes and shows the count; the list is in Billing.
- Refusals become lines through `matchNotice` (404 off, 403, 503 `document_unavailable`, 409 with reload, 422
  `overpayment`, 400 choose an invoice). Text: `i18n/statementMatchingMessages.ts`. Tests: `test/statementMatches.test.tsx`,
  `test/areaTabs.test.tsx`.

- **Health-data consent (V13, client flag `consent.health_data`, default off):** lives in `features/account` (public: `HealthConsentGate`, `HealthConsentStep`, `useHealthConsent`, `HEALTH_CONSENT_REQUIRED`). Disability data is health data (Art. 9(2)(a) GDPR), so before a disability question or a disabled child the person gets a separate step (never bundled with the terms): what is asked, why (only the disability reliefs), how to withdraw, and two equal `SecondaryButton`s, "Съгласен съм" (records `health_data` `given` at the version in force, then shows the question) and "Не, продължи без това" (records nothing, answers the question with its "none" value, the first of the question's `noneValues` from `noneValueFor`, and says the relief will not be applied). Nothing is pre-ticked. Which questions are health data the rule pack says (V35): the question the server sends carries `dataCategory: 'health'` and `noneValues` (BG `L2`, `L3` with `no`), and `isHealthQuestion(question)` reads the mark; the client holds no question keys or countries. `HealthConsentGate` wraps the question in `InterviewScreen` (full screen) and in `BlockPageScreen` (a card per question); "Your details" (`useDetailsHealthConsent`) opens the step instead of ticking a child as disabled. A 403 `health_consent_required` from `PUT .../answers/{key}` or `PUT .../details` (a consent withdrawn in another tab) asks identity again and opens the step; the error text is not shown under the question. Consents are the owner's own: when identity hides them (403/404, someone acting for the owner) the gate stays out of the way until filing refuses, then explains that only the owner gives this consent in person and offers only "continue without"; the account page's consents section is hidden for that caller as before. The account page lists the purpose (only with the flag on) with its status, "Дай съгласие", and "Оттегли" behind a `DangerAction` that says withdrawing deletes the disability answers of unfiled returns and sends such a return back to in progress. Strings: `i18n/healthConsentMessages.ts` (draft wording [verify]); tests: `test/healthConsent.test.tsx` (web only; BFF relays the code, no BFF change). V39: filing learns of a consent through an event a second or two after identity records it, so a save (interview answer, block-page answer, "Your details") refused with `health_consent_required` is repeated automatically (`useConsentLagRetry`, `model/consentLag.ts`: up to 4 tries, 750 ms apart) when identity, asked afresh, says the consent is given; when it says not given the step opens at once, and when the tries run out the error shows as before. The pending delay is cleared when the screen goes away. Tests: `test/consentLag.test.ts`, `test/consentLagRetry.test.tsx`.
- **Paid plans and withdrawal (V14, client flag `billing.withdrawal`):** `features/plans` (public index: `PlansSection`, `PurchaseConsent`, `purchaseBody`, `NO_CONSENT`, `PLAN_TEXT_VERSIONS`). `PlansSection` sits on the account screen after the consents and lists `GET /api/v1/plan-purchases`; a 403 or 404 hides it. "Withdraw from the contract here" opens a confirmation with a field for the person's name and the statement (name, plan, day of the contract, and the account's address from `GET /api/v1/account/email`; ЗЗП чл. 52а, ал. 3) and posts `{statementVersion, consumerName}`; an address that cannot be read never blocks it; the receipt and refund come from the API as decimal strings and only go through `formatMoney`. The text versions in `model/texts.ts` must match billing's configured versions. **Checkout (V31):** route `/account/plans` (`app/account/plans.tsx`, `PlanCheckoutScreen`), reached from "Choose a plan" (`plans-choose`) in the section, which shows only while `GET /api/v1/plans` is non-empty. Plans as a radio group (`plan-offer-<key>`, price only through `formatMoney`, term in days), the right-of-withdrawal text (`plan-checkout-right`, draft [verify]), a link to `/legal/terms` (`plan-checkout-terms`), `PurchaseConsent` (both early-start boxes or neither), the line that no payment is taken (`plan-checkout-no-payment`, while `GET /api/v1/plans` answers `takesPayment: false`) or, with payments on (V31), that the price is paid next on the provider's page (`plan-checkout-pay-next`), and one button (`plan-checkout-buy`) that says only "Order with obligation to pay" / "Поръчка със задължение за плащане" (ЗЗП чл. 49, ал. 2: with other words the buyer is not bound). `POST /api/v1/plan-purchases` carries one `Idempotency-Key` per attempt (reused on a press after a failure, new after any change; the request layer does not repeat it, `retries: 0`); `plan_terms_changed` reloads the plans and shows `plan-checkout-terms-changed`; other codes show `plan-checkout-error`; success shows `plan-checkout-done` and `plan-checkout-done-back`; a purchase with `payment.status` `due` shows `plan-checkout-pay` instead, which asks `POST /api/v1/plan-purchases/{id}/checkout` and goes to the provider's page (`api/openCheckout.ts`: https or a localhost address only; web `window.location.assign`, native `Linking.openURL`; `hooks/usePlanPayment.ts`, one call at a time, `plan-checkout-pay-error`). Card data is typed only on the provider's page. In the section each row shows `plan-payment-status` (due, paid on a date) and, while due, `plan-pay-<id>` (`plan-pay-error`); the provider's way back `/account?payment=paid|cancelled` shows `plan-payment-return` once, reads the list again and clears the query. Flag off, 403 or 404: `plan-checkout-unavailable`. The section also shows `plan-right-ended` (service fully performed: no withdraw button), `plan-refund-status` (owed, paid on a date, failed) and handles `withdrawal_right_ended`. Strings: `i18n/planMessages.ts`; tests: `test/plans.test.tsx`, `test/planCheckout.test.tsx` (web only); browser: `packages/e2e/tests/plan-checkout-sandbox.spec.ts`.

## Deleting a firm's or a client group's data (V48, flag `firm.data_erasure`)

`/firm/erasure` and `/firm/erasure?client=<id>` (`features/firm/components/Erasure*.tsx`, `hooks/useErasures.ts`,
`model/erasure.ts`, text `i18n/firmErasureMessages.ts`), for partners (`client.offboard`). The ways in
(`ErasureEntry`: Settings, "Firm and profile"; a client's header) show only while the list can be read, so the flag is
read from the BFF's answer, not as a client flag. Rules that must stay:

- A deletion never starts by one tap or by Enter: the export statement has nothing preselected, the name of the firm or
  client group is typed, and the second confirmation is two presses with the name again. A password asked for on the way
  does not repeat the request: the person presses the button again.
- For a client group no word names anti-money-laundering work: `aml_retention_running` reads as
  `retention_running`. Nothing of this is in the portal.
- When a firm workspace is taken away (deleted, or the member removed), `useLeaveGoneWorkspace` drops what was read and
  lands the person on their own start page with one sentence (`features/workspace`). It is noticed by the erasure page,
  by `useMembershipWatch` (at most once a minute, on moving between firm screens) and when a firm address is opened
  without a workspace.

Tests `test/firmErasure.test.tsx` (both projects); browser `packages/e2e/tests/firm/firm-erasure.spec.ts`.
