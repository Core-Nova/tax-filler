---
name: jurisdiction-xt
description: XT, the fictional test country (CY21) - a minimal adapter and pack used only in tests to prove a country can be added without changing any service. Use when testing country neutrality or checking what a new country needs.
---

# jurisdictions/xt

A fictional country for tests only; read [README.md](README.md) first. Package `bg.taxfiller.jurisdictions.xt`.

Rules:

- Keep it minimal: it shows the shape of an adapter, not tax law. Every number is in `parameters.yaml`, every text in
  `messages.yaml`, every row in `form.yaml`; the code only reads them.
- Never add it to a non-test configuration, an image, a cluster manifest or tax-engine's resources (the build and
  `pnpm rulepacks:check` refuse it). New fictional countries use another user-assigned code (QM to QZ, XA to XZ).
- When a service needs a code change to serve XT, that is a finding: list it in
  [jurisdictions/README.md](../README.md#adding-a-country-known-gaps) and fix it only when it is a plain bug of country
  neutrality, with a generic change.
- A pack change is a version change (`questions.yaml` and `pack.yaml` `version`) with a `CHANGELOG.md` entry; XT
  versions are never released (`history/` stays empty).

Tests: `XtModuleTest` (registry, calculator, estimate, filler, channels, identifier, details), `XtFormPrinterTest`.
