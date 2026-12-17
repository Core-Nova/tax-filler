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
