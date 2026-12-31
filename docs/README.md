# tax-filler documentation index

The one place every document is linked from. `pnpm docs:check` fails when a `README.md` or
`SKILL.md` in the repository is missing from this page, or when a link here is broken.

Design document (architecture, UI, to-do list, progress):
https://claude.ai/artifact/7AhpjdKWNSHVr8yQk2dksA

## Start here

- [Repository README](../README.md): first start, containers, Kubernetes, end-to-end tests
- [CLAUDE.md](../CLAUDE.md): working rules for agents and the scheduled routine
- [Code guidelines](engineering/code-guidelines.md): layers, function shape, SOLID, feature flags, docs
- [Test inventory](engineering/test-inventory.md): generated count of tests per project, language and level (TP01)
- [Testing pyramid](engineering/testing-pyramid.md): levels, target shares and minimums per project type, today's gaps (TP02)
- [Translating the app](engineering/translations.md): export the bg and en text as XLIFF or CSV, edit it outside the code, import it back with checks (`pnpm i18n:export`, `pnpm i18n:import`) (OP13)
- [Service configuration schema](engineering/configuration.md): every service's environment variables, checked against application.yml and the deployment (F02)
- [Tracing](engineering/tracing.md): OpenTelemetry traces of the services and the BFF, off unless an OTLP endpoint is set; local collector and Jaeger (compose profile `tracing`); what a span may carry (C20)
- [Coding excellence](engineering/coding-excellence.md): shared rules, rules per service type and per language, each marked in force or planned (CE01)
- [Review agents](engineering/review-agents.md): roster of review agents with folders, models, tools and skills, how `/review` picks them, escalation to Sonnet, the report format ([JSON Schema](engineering/review-report.schema.json)), cost (RA01, RA05)
- [Review tooling](../tools/review/README.md): committed sources of the review agents and `/review`, installed into `.claude/` with `pnpm review:install` (RA02 to RA06)
- [Service types](engineering/service-types.yaml): the type of every app, service, lib and package: REST service, gateway, BFF, rules engine, worker, client app, library, scripts; `pnpm docs:check` refuses a folder with no type (CE02)
- [Adding a country](engineering/adding-a-country.md): adapter module, pack, services' configuration, scanner worker, flag (CY22)
- [Adding a tax year](engineering/adding-a-tax-year.md): overlay or copy, adapter years, golden cases, release, publish (CY22)
- [Adding a service](engineering/new-service.md): `scripts/new-service.mjs` copies the [Spring service template](../templates/README.md) to `services/<name>` and lists the steps left by hand (C18)
- [Chaos checks](engineering/chaos-checks.md): what happens when a service is down, slow or a queue backs up, which tests check it without a live stack, how to run them, the drills that remain (Q09, OP12)
- [Form 2001 check, November 2026](legal/form-2001-check-2026-11.md): our form model and rules against the official form
- [Documents check, November 2026](legal/documents-check-2026-11.md): the documents we ask for, their fields and where they land, against the official samples
- [Rule pack BG/2025 sources, December 2026](legal/bg-2025-pack-sources.md): where each 2025 amount comes from and what stays `[verify]` (CY20)
- [Dependency, image and secret scanning](security/scanning.md): scanners, severity policy, allowlist with expiry, local commands, CI jobs (P03)
- [Backup and restore](operations/backup-restore.md): PostgreSQL dumps and object-store mirror, restore into a fresh target, rehearsal with measured timings, retention (P11)
- [Using the app on this computer](operations/local-use.md): start everything on localhost, addresses, sign-up codes in Mailpit, uploads, accountant and firm, start again from empty
- [Runbook](operations/runbook.md): start, stop, deploy, roll back, restore, rotate secrets, read alerts; what is unverified or not built (Y17)
- [Capacity and load test of prod: k6 scenarios, profiles, smoke results, what to watch, owner run template (OP11)](operations/capacity.md)
- [Chaos drills: method, alerting that exists, results and findings (OP12)](operations/chaos-drills.md)
- [Chaos drills, December 2026: the first live run in dev, results, findings and follow-ups (OP12)](operations/chaos-drills-2026-12.md)
- [Personal-data breach runbook: who decides, the 72-hour clock, notices to the authority, people and firms, record, templates, drill (V19)](operations/breach-runbook.md)
- [Data-subject requests: procedure per right, identity check, one-month deadline, refusals, tracker (V20)](operations/data-subject-requests.md)
- [E-mail in production](operations/email-production.md): sending subdomain, SPF, DKIM, DMARC ramp, bounces, List-Unsubscribe, owner checklist, weekly sandbox check from staging (U14)
- [Session security review, December 2026](security/session-review-2026-12.md): cookie flags, CSRF on every changing route, fixation, sign-out everywhere, timeouts (P09)
- [No tipping-off check, December 2026](legal/aml-tipping-off-check-2026-12.md): what of a firm's anti-money-laundering work could reach a client (access view, portal, notifications, exports), what was hidden and what is left (V22; engineering reference, not legal advice)
- [Internal legal review, December 2026](legal/legal-review-2026-12.md): the legal drafts against ЗЗЛД, ЗЕТ, ЗЗП, ДОПК, ЗМИП, the GDPR and EDPB guidance, findings, fixes and what the owner must still supply (internal review as preparation for V12; engineering reference, not legal advice)
- [Internal legal review of documents and logic, 30 December 2026](legal/legal-review-2026-12-30.md): the documents against the product of today, and the consumer, data protection, income tax, payroll, VAT, company tax and anti-money-laundering rules in the code against the acts; what was corrected, what must be built first, and the questions for the lawyer, an accountant and the owner (engineering reference, not legal advice)
- Legal drafts (V01 to V04; internal review as preparation for V12 done, V12 itself, a qualified Bulgarian lawyer's review, still open before real users): [terms of service](legal/terms-of-service.en.md) ([bg](legal/terms-of-service.bg.md)), [privacy notice](legal/privacy-notice.en.md) ([bg](legal/privacy-notice.bg.md)), [cookie notice](legal/cookie-notice.en.md) ([bg](legal/cookie-notice.bg.md)), [terms for accountants and firms](legal/accountant-terms.en.md) ([bg](legal/accountant-terms.bg.md)), [data processing addendum](legal/data-processing-addendum.en.md) ([bg](legal/data-processing-addendum.bg.md)); the cookie tables are generated from the [cookie registry](legal/cookies.yaml) by `scripts/legal-cookies.mjs` (`pnpm legal:check`)
- [Data protection impact assessment (draft) and retention schedule](legal/dpia-draft.md): GDPR Art. 35 structure, risks with the controls in the repository, retention per data store, gaps and who decides (P12; engineering draft, `[verify]` items need counsel)
- [Clickable demo](demo/README.md): the client with no backend and switchable themes, for design feedback
- [Demo feedback (DM07)](demo/dm07-demo-feedback.md): owner comments and what was done, theme not yet decided (Indigo kept by default), token comparison with Calm professional, the five layout ideas (DM07 open)

## Decisions

- [Architecture decision records](adr/README.md): why the main choices were made, starting with [one React Native codebase for phone and web](adr/0001-one-react-native-codebase.md)
- [ADR 0003: REST BFF, GraphQL in the BFF, or gateway federation](adr/0003-rest-bff-vs-graphql.md): rejected for GraphQL (GQ06); the REST BFF stays the API of record; pilot removed on 2026-12-19
- [ADR 0004: Server stubs generated from the contracts](adr/0004-generated-server-stubs.md): accepted; in-repo generator, one endpoint interface per operation, pilot in tax-engine (C17)
- [ADR 0005: Error tracking with a self-hosted GlitchTip, scrubbed at the source](adr/0005-error-tracking.md): accepted; BFF first behind `ops.error_reporting`, minimal sender with the log patterns (OP01)
- [ADR 0006: No certificate pinning in the phone app](adr/0006-no-certificate-pinning-on-the-phone.md): accepted; TLS, short tokens and keystore rotation instead, with the conditions for revisiting
- [ADR 0007: Deletion of a whole firm and of a client group](adr/0007-deletion-of-a-firm-and-of-a-client-group.md): accepted for the build; two confirmations, a waiting time, every service asked first and confirming afterwards, flag `firm.data_erasure` off (V48)
- [Individual client journey: contract additions (AF55)](superpowers/specs/2026-12-21-individual-journey-design.md): design for AF56 to AF63; routes, events, notice keys, rule-pack fields and flags that each build slice adds to its contract

## Main folders

| Folder                  | Index                                                                 |
| ----------------------- | --------------------------------------------------------------------- |
| Apps                    | [apps/README.md](../apps/README.md)                                   |
| Services                | [services/README.md](../services/README.md)                           |
| Kotlin libraries        | [libs/README.md](../libs/README.md)                                   |
| TypeScript packages     | [packages/README.md](../packages/README.md)                           |
| Contracts               | [contracts/README.md](../contracts/README.md)                         |
| Deployment              | [deploy/README.md](../deploy/README.md) · [SKILL](../deploy/SKILL.md) |
| Local infrastructure    | [infra/README.md](../infra/README.md)                                 |
| Linux VM (Mac, Windows) | [deploy/vm/README.md](../deploy/vm/README.md)                         |
| Scripts                 | [scripts/README.md](../scripts/README.md)                             |
| Skills                  | [skills/README.md](../skills/README.md)                               |
| Build tooling           | [tools/README.md](../tools/README.md)                                 |
| Cross-service tests     | [tests/roundtrip](../tests/roundtrip/README.md)                       |
| Tool configuration      | [config/README.md](../config/README.md)                               |
| Feature flags           | [flags/README.md](../flags/README.md)                                 |

## Apps

- [apps/admin](../apps/admin/README.md) · [SKILL](../apps/admin/SKILL.md)
- [apps/bff](../apps/bff/README.md) · [SKILL](../apps/bff/SKILL.md)
- [apps/client](../apps/client/README.md) · [SKILL](../apps/client/SKILL.md) · [API client and TanStack Query, migration guide](../apps/client/src/api/README.md)

## Services

- [api-gateway](../services/api-gateway/README.md) · [SKILL](../services/api-gateway/SKILL.md)
- [identity-service](../services/identity-service/README.md) · [SKILL](../services/identity-service/SKILL.md)
- [tax-engine](../services/tax-engine/README.md) · [SKILL](../services/tax-engine/SKILL.md)
- [filing-service](../services/filing-service/README.md) · [SKILL](../services/filing-service/SKILL.md)
- [document-service](../services/document-service/README.md) · [SKILL](../services/document-service/SKILL.md) · [scanner core and country adapters](../services/document-service/README.md#country-adapters)
- [notification-service](../services/notification-service/README.md) · [SKILL](../services/notification-service/SKILL.md)
- [submission-service](../services/submission-service/README.md) · [SKILL](../services/submission-service/SKILL.md)
- [billing-service](../services/billing-service/README.md) · [SKILL](../services/billing-service/SKILL.md)
- [audit-service](../services/audit-service/README.md) · [SKILL](../services/audit-service/SKILL.md)
- [practice-service](../services/practice-service/README.md) · [SKILL](../services/practice-service/SKILL.md)
- [work-service](../services/work-service/README.md) · [SKILL](../services/work-service/SKILL.md)
- [conversation-service](../services/conversation-service/README.md) · [SKILL](../services/conversation-service/SKILL.md)
- [compliance-service](../services/compliance-service/README.md) · [SKILL](../services/compliance-service/SKILL.md)
- [accounting-service](../services/accounting-service/README.md) · [SKILL](../services/accounting-service/SKILL.md)
- [insights-service](../services/insights-service/README.md) · [SKILL](../services/insights-service/SKILL.md)
- [admin-service](../services/admin-service/README.md) · [SKILL](../services/admin-service/SKILL.md)

## Libraries and packages

- [libs/common](../libs/common/README.md) · [libs/messaging](../libs/messaging/README.md) · [libs/records](../libs/records/README.md) ·
  [libs/service-catalogue](../libs/service-catalogue/README.md) ·
  [libs/security](../libs/security/README.md) · [libs/validation](../libs/validation/README.md) ·
  [libs/web](../libs/web/README.md) · [libs/flags](../libs/flags/README.md) ·
  [libs/testing](../libs/testing/README.md) · [libs/jurisdiction](../libs/jurisdiction/README.md) · [libs/pdf](../libs/pdf/README.md) ·
  [libs/contract-clients](../libs/contract-clients/README.md) · [libs/contract-servers](../libs/contract-servers/README.md)
- Country adapters (CY04): [jurisdictions](../jurisdictions/README.md) · [jurisdictions/bg](../jurisdictions/bg/README.md) · [SKILL](../jurisdictions/bg/SKILL.md) · [jurisdictions/xt](../jurisdictions/xt/README.md) (fictional, tests only, CY21) · [SKILL](../jurisdictions/xt/SKILL.md)
- [packages/api-types](../packages/api-types/README.md) · [packages/authz](../packages/authz/README.md) · [packages/e2e](../packages/e2e/README.md) · [packages/flags](../packages/flags/README.md) · [packages/test-data](../packages/test-data/README.md)

## Tools

- [tools/detekt-rules](../tools/detekt-rules/README.md): custom detekt rule `NoLocalFunction`
- [tests/roundtrip](../tests/roundtrip/README.md): golden cases printed to form 2001 and read back by document-service (M05, `pnpm test:roundtrip`)

## Contracts

- [Contracts overview](../contracts/README.md)
- OpenAPI: [BFF](../contracts/openapi/bff.yaml) · [identity-service](../contracts/openapi/identity.yaml) ·
  [tax-engine](../contracts/openapi/tax-engine.yaml) · [filing-service](../contracts/openapi/filing.yaml) ·
  [document-service](../contracts/openapi/document.yaml) · [submission-service (design)](../contracts/openapi/submission.yaml) ·
  [audit-service](../contracts/openapi/audit.yaml) · [practice-service](../contracts/openapi/practice.yaml) ·
  [work-service](../contracts/openapi/work.yaml) · [conversation-service](../contracts/openapi/conversation.yaml) ·
  [compliance-service](../contracts/openapi/compliance.yaml) · [accounting-service](../contracts/openapi/accounting.yaml) · [billing-service](../contracts/openapi/billing.yaml) ·
  [insights-service](../contracts/openapi/insights.yaml)
- [Events (AsyncAPI)](../contracts/asyncapi/events.yaml)
- [API documentation portal](../contracts/README.md#api-documentation-portal-op09): `pnpm docs:api` builds Redoc pages from the contracts (internal use only)
- [Contract lint settings](../contracts/redocly.yaml)
- [Questions contract](../contracts/questions/README.md)
- [Computation contract](../contracts/computation/README.md)
- [Documents contract](../contracts/documents/README.md)
- [Permission catalogue](../contracts/permissions/README.md)
- [Notify contract (email command)](../contracts/events/notify.md)
- [Usage events contract (counters for the admin panel)](../contracts/events/usage.md)
- [Data export contract ("Download my data")](../contracts/events/export.md)
- [Audit events contract (`audit.decision.v1`, access decision records)](../contracts/events/audit.md)

## Deployment

- [Kubernetes apps](../deploy/k8s/base/apps/README.md)
- [Releases: which image build an environment runs](../deploy/k8s/releases/README.md)
- [CI runner for the workflows on Gitea Actions (Y05)](../deploy/ci-runner/README.md)
- [Self-hosted GitHub runner in the cluster for e2e, k6 and ZAP (S16)](../deploy/platform/actions-runner/README.md)
- [Images from GHCR: pull Secret and pull-through cache (S14)](../deploy/platform/ghcr/README.md)
- [Argo CD notifications: deploy status on GitHub commits (S21)](../deploy/argocd/notifications/README.md)
- [Kyverno admission policies (Y11)](../deploy/platform/kyverno/README.md)
- [Monitoring: Prometheus, Grafana, dashboards, alerts (Y12)](../deploy/platform/monitoring/README.md)
- [Uptime Kuma: status page and uptime checks (OP02)](../deploy/platform/uptime-kuma/README.md)
- [Renovate: self-hosted dependency updates against Gitea (OP06)](../deploy/platform/renovate/README.md)
- [Argo Rollouts: canary releases with automatic rollback (OP05)](../deploy/platform/argo-rollouts/README.md)
- [GlitchTip: self-hosted error tracking (OP01)](../deploy/platform/glitchtip/README.md)
- [Umami: self-hosted cookieless product analytics for the Usage screen (OP03)](../deploy/platform/umami/README.md)
- [ingress-nginx controller settings: response compression (GQ06)](../deploy/platform/ingress-nginx/README.md)
- [CloudNativePG: prod database cluster, WAL archive, nightly backups (Y09)](../deploy/platform/cnpg/README.md)
- [Sealed Secrets: environment Secrets sealed into git, key backup (S13)](../deploy/platform/sealed-secrets/README.md)
- [Milestone 2 check: employee journey on phone and desktop (J19)](testing/milestone-2-check.md)
- [Mobile web walkthrough: taxpayer, firm and portal at phone size, fixes and gaps (MB04, MB12, R12)](testing/mobile-web-walkthrough-2026-12.md)
- [Zero-downtime deploy test: the app keeps answering while every Deployment restarts (Y15)](testing/zero-downtime.md)
- [Load test: k6 model of the end-of-March peak, thresholds, results and limits (Q08)](../perf/README.md)

## Skills

Design: [business impact](../skills/design/business-impact/SKILL.md) ·
[design considerations](../skills/design/design-considerations/SKILL.md) ·
[testing](../skills/design/testing/SKILL.md)

Review skills (RA02, used by the review agents; [installing them](../tools/review/README.md)): [review-kotlin](../skills/review/review-kotlin/SKILL.md) · [review-typescript](../skills/review/review-typescript/SKILL.md) · [review-python](../skills/review/review-python/SKILL.md) · [review-shell](../skills/review/review-shell/SKILL.md) · [review-infra](../skills/review/review-infra/SKILL.md) · [test-audit](../skills/review/test-audit/SKILL.md) · [review-architecture](../skills/review/review-architecture/SKILL.md) · [review-rulepack](../skills/review/review-rulepack/SKILL.md)

Tax law, one folder per country ([layout](../skills/tax-law/README.md); engineering reference, not legal advice), Bulgaria:
[overview](../skills/tax-law/bg/tax-overview/SKILL.md) ·
[form 2001](../skills/tax-law/bg/form-2001-and-appendices/SKILL.md) ·
[income types and rates](../skills/tax-law/bg/income-types-and-rates/SKILL.md) ·
[reliefs](../skills/tax-law/bg/reliefs-and-deductions/SKILL.md) ·
[source documents](../skills/tax-law/bg/source-documents/SKILL.md) ·
[identifiers](../skills/tax-law/bg/identifiers-and-validation/SKILL.md) ·
[deadlines and penalties](../skills/tax-law/bg/deadlines-and-penalties/SKILL.md) ·
[NRA filing channels](../skills/tax-law/bg/nra-filing-channels/SKILL.md) ·
[social security](../skills/tax-law/bg/social-security-self-insured/SKILL.md) ·
[accountant workflows](../skills/tax-law/bg/accountant-workflows/SKILL.md) ·
[authorities: powers of attorney, KEP](../skills/tax-law/bg/authorities/SKILL.md) ·
[bookkeeping bridges](../skills/tax-law/bg/bookkeeping-bridges/SKILL.md) ·
[filing obligations by person](../skills/tax-law/bg/filing-obligations-by-person/SKILL.md) ·
[vat and ledgers](../skills/tax-law/bg/vat-and-ledgers/SKILL.md) ·
[payroll and insurance](../skills/tax-law/bg/payroll-and-insurance/SKILL.md) ·
[corporate tax and accounts](../skills/tax-law/bg/corporate-tax-and-accounts/SKILL.md) ·
[registrations and local taxes](../skills/tax-law/bg/registrations-and-local-taxes/SKILL.md) ·
[document catalogue](../skills/tax-law/bg/document-catalogue/SKILL.md) ·
[service catalogue](../skills/tax-law/bg/service-catalogue/SKILL.md)
