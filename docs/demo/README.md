# Clickable demo

`danak-demo.html` is a clickable demo of the client with no backend: sign-in always succeeds, uploads
always "scan", submitting always works. It shows the taxpayer flow, the account area and accountant
mode at phone and desktop width, in Bulgarian or English, light or dark.

The theme strip switches the whole design language (fonts, type scale, spacing, radii, borders,
shadows, brand, supporting and status colours, light and dark). Every value is a CSS custom property
set from the `THEMES` list at the top of the script; theme 1 is today's `apps/client/src/theme/tokens.ts`.

- Published copy (for comments): https://claude.ai/artifact/BpW5325rBcHN5iFJYWLKBW
- Design doc tab: "UI 8 · Demo"; to-dos: phase DM in "UI · To-do".
- Run locally: `python -m http.server 8791 --directory docs/demo`, then open
  http://localhost:8791/danak-demo.html. Opening the file directly also works.

Rules: one self-contained file, no build step, no network calls besides Google Fonts, and only
made-up names and numbers (no personal or tax data). The amounts are illustrative, not the
tax-engine calculation.

## Firm workspace demo

`firm-workspace.html` is the accountant-firm redesign (phase AF), separate from the client demo.
The strip on top switches between four design directions (calm professional, client-first portal,
office classic, bold modern), each with its own frame, and between the firm view and the client
portal. It covers triage of shared inboxes, pipelines with automations, client groups with
entities, AML (ЗМИП) onboarding, powers of attorney and КЕП expiry, proposals with e-signing,
billing, the capacity planner, calendar, documents, templates, reports and settings. Actions on
one side show up on the other (a client upload moves the firm's job, a signature creates work).

Calm professional is the chosen direction (A-AF-4). Every button opens a step-by-step flow or moves a
record to its next status; every record keeps a history. The Workflows page (Firm → Workflows) lists
each workflow with its statuses, live counts and who moves each step (staff, the client or the
system), plus a table of what every button starts. Client and system steps are buttons marked
"Simulate" so the demo can be walked through alone.

Every record can be edited from its panel (click its name or row): Edit covers every field the lists show,
shows the changes before saving and writes them to the history. Records that must not change say why
(issued invoices, signed proposals, booked files, filed jobs, sent e-mails, submitted timesheets, former
clients). The panel also has Delete or archive where allowed and team comments with @mentions. The
Workflows page opens with what a partner, an accountant, an assistant and a client do each day. Jobs run
preparer → reviewer → client approval → filing with the NRA number: only the reviewer asks the client, no
job skips the review, and the preparer is fixed from review on (an NRA letter's
owner from approval on). Once every colleague is deactivated, the one member left approves their own work and the
history says there was no second reviewer. Clients can be offboarded and colleagues deactivated with their work handed over.

- Published copy (for comments): https://claude.ai/artifact/7YVE68e6UqE5qC6QzjoQwC
- To-dos: AF00–AF43 and AF00b in "UI · To-do". Bulgarian deadlines and fines are `[verify]`.

## Firm workspace v2

- Published copy (for comments): https://claude.ai/artifact/GkXwL2XccjVq63s3axzS6Q

`firm-workspace-v2.html` is v1 with only the calm professional design, the fixes from the UI review and
more ways to work without leaving the page:

- The page never reloads. The sidebar, top bar, main area and overlays are separate regions, and each
  is redrawn only when it changes, so focus, the caret and scroll position stay put.
- Records open in a side sheet with Details, Comments, History and How it works tabs; Updates and every
  workflow open in side sheets too. Create and edit flows stay centred dialogs. Ctrl K opens a command
  palette for records, pages and commands; `?` lists the shortcuts (N, C, G then T/I/P/C/D/B/W/S).
- Settings, Billing and Workflows have tabs with their own addresses. The client page keeps an
  at-a-glance rail (lead, AML, risk, fee, money owed, next work, quick actions). The portal home leads
  with one "Do this first".
- Workflows (Firm → Workflows) has a map of every workflow by stage, the handoffs between them and which
  ones run as automations, daily journeys, lifecycles, automations, every button, and the design
  decisions (kept from v1 and new in v2), each with a "See it" link.
- Review fixes: primary buttons pass contrast in both themes; dialogs and sheets trap focus and return it;
  a skip link and a live region; real headings and `lang`; one primary action per area; destructive
  actions in red; demo-only steps dashed and labelled Demo; the demo controls moved to the sidebar footer;
  badges say what they count; the client portal has no firm search.
- Second review (2026-12-18): a former client is read-only on every tab; under 1180px the at-a-glance
  summary moves above the tabs; filed jobs are never reopened (as in work-service) and Reception can be
  invited (both fixed in v1); buttons are at least 36px tall on phones and touch screens; a tab strip that
  scrolls keeps the current tab in view; a write-off keeps its reason; only Inter and IBM Plex Mono load.

### The individual client (v2 only)

"Demo · view as" has a third choice, **Individual**: Елена Маринова, a private person who wants her 2026 annual
return done. Her journey is clickable from start to end, and the firm side follows every step:

1. She signs up alone on the firm's public page (name, e-mail, a password, consent), then confirms
   her e-mail from a link: a normal account, as the owner decided on 2026-12-21. The firm gets an enquiry and a
   prospect.
2. A questionnaire in five sections; each answer opens only its follow-ups, and required answers are checked.
3. Her document list is built from the answers, each item with why it is needed and where to get it. She
   uploads, says "I don't have this" or asks; documents issued in January show as not available yet.
4. She signs the fee agreement and a power of attorney for the NRA, in either order with the documents.
   Signing makes her an active client with a personal tax return job.
5. She approves a plain summary of the return; after filing she sees the NRA receipt, the tax to pay or the
   refund, and the firm's invoice, which she pays.
6. Notifications: every event is listed with the channels it went by and a preview of each message; settings
   per event and channel, quiet hours. Viber and SMS carry no names and no amounts.

What the firm or the calendar would do (send the fee, reject a file, three days pass, January, prepare,
file) are dashed Demo buttons under "Meanwhile at the firm". Amounts are made up; rates, reliefs and
deadlines are `[verify]`. The code is `v2-build/v2-individual.js` and `.css`: the build adds every
`v2-<feature>.js` and `.css` next to `v2.js`. Design: `docs/superpowers/specs/2026-12-19-individual-client-demo-design.md`.

To check the journey after a rebuild, open the demo fresh and run in the console
`await (await import('./v2-build/individual-check.js')).run()` (reload, then `.runRefund()` for the second
scenario). Both return the list of failed checks, which should be empty.

v2 is built from v1, not edited by hand: v1 stays the source of the data and flows, and `v2-build/` holds the
v2 layer (`v2.js`, `v2.css`) and the script that applies it. To rebuild after changing v1 or the layer:
`python docs/demo/v2-build/make_v2.py docs/demo/firm-workspace.html docs/demo/v2-build/v2.js docs/demo/v2-build/v2.css docs/demo/firm-workspace-v2.html`

`v2.js` replaces some v1 screens and helpers whole (the client page, Billing, Settings, Workflows, the portal
home, row buttons). The build stops when v1 changes one of them (fingerprints in `v2-build/v1-base.json`):
port the change into `v2.js`, then run once with `--accept` added.
