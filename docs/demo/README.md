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
