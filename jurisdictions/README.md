# jurisdictions

Country adapters (CY04): one Gradle module per country, `jurisdictions/<cc>` with the package
`bg.taxfiller.jurisdictions.<cc>`, implementing the interfaces of [libs/jurisdiction](../libs/jurisdiction/README.md)
for the tax years whose packs exist. Design: "Countries, years and accounts" in the design document, section
"Architecture: core and adapters".

| Module             | Country  | Years | Adapter (`pack.yaml` `adapter:`) |
| ------------------ | -------- | ----- | -------------------------------- |
| [bg](bg/README.md) | Bulgaria | 2026  | `bg` 1.0.0 (packs ask for `^1`)  |

Rules:

- An adapter depends on libs only, never on a service (`verifyModuleBoundaries`).
- A service never compiles against an adapter: it adds it as `runtimeOnly(project(":jurisdictions:<cc>"))` and reaches it
  through `JurisdictionRegistry` (ServiceLoader). `verifyModuleBoundaries` of every service refuses an adapter in any other
  configuration, and `assertDependsOnlyOnJurisdictionApi` (libs/testing) refuses any use of an adapter package.
- Tax-year law lives here or in the pack, never in a service. Numbers, texts and form rows are pack data; the adapter
  holds the steps that cannot be data.
