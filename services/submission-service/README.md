# submission-service

Prepares a return from a complete case and renders it as a PDF (Kotlin, Spring Boot, PostgreSQL with Flyway; the PDF is
printed by the country adapter through libs/jurisdiction, CY15). Port 8089. First slice: **prepare and render**, no filing with the NRA. Contract:
[openapi/submission.yaml](../../contracts/openapi/submission.yaml); rules: [SKILL.md](SKILL.md).

`POST /v1/preparations` checks the preconditions with [filing-service](../filing-service/README.md) (the caller's token is
forwarded), stores an immutable snapshot of what it reported, and `GET /v1/preparations/{id}/form.pdf` lays the snapshot out as
form 2001 with a "prepared, not filed" footer in Bulgarian and English on every page. The service never calculates
or changes a value.

## Run on macOS, Linux or Windows

Port **8089**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `submission`, NATS). Reads cases from filing-service (:8084); identity-service (:8081) for token keys. Every command runs from
the repository root; write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| Goal                                | Command                                                                                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run it with everything else (way A) | `pnpm dev:stack`, or `pnpm dev:stack -- --only submission` for this service alone                                                                           |
| Run it from Gradle                  | `./gradlew :services:submission-service:bootRun`                                                                                                            |
| Tests, ktlint, detekt, ArchUnit     | `./gradlew :services:submission-service:check` (needs `pnpm infra:up`)                                                                                      |
| Container image (way B)             | `docker build -f services/submission-service/Dockerfile -t taxfiller/submission-service:dev .`; on Windows `pnpm vm docker-build-all.sh submission-service` |
| Kubernetes (way C)                  | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                                                        |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## Build, run, test

```bash
.\gradlew.bat :services:submission-service:build
.\gradlew.bat :services:submission-service:check     # tests need PostgreSQL at localhost:5432 (pnpm infra:up)
.\gradlew.bat :services:submission-service:bootRun   # needs filing-service at FILING_URL for /preparations
```

Image: `services/submission-service/Dockerfile` (build context is the repository root). Migrations:
`src/main/resources/db/migration`. The database `submission` and its role are created by
`infra/postgres/init/01-service-databases.sh`.

## Configuration

`src/main/resources/application.yml`, overridable by environment: `SUBMISSION_DB_URL`, `SUBMISSION_DB_USER`,
`SUBMISSION_DB_PASSWORD`, `FILING_URL` (default `http://localhost:8084`), `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`,
`SUBMISSION_COUNTRIES` (country adapters to load, comma-separated; empty: every adapter found) and
`SUBMISSION_DEFAULT_COUNTRY` (default `BG`: the country of every preparation until preparations record their own).

## The printed PDF (CY15)

The service holds no layout of its own: the country adapter's `FormPrinter` (form 2001: `BgFormPrinter` in
[jurisdictions/bg](../../jurisdictions/bg/README.md)) prints the snapshot with the tools of [libs/pdf](../../libs/pdf/README.md)
(bundled DejaVu fonts, page writer, money layout). The PDF is deterministic: the document dates and ID come from the stored
preparation, never from the clock. Its title, footer and file name are the pack's `messages.yaml` section `pdf`: the build
copies `pack.yaml`, `messages.yaml` and `history/manifest.json` of every pack from tax-engine's resources into this jar
(`processResources`; the image build copies `services/tax-engine/src/main/resources/rulepacks` and `jurisdictions/` for it).
The visual baseline and the text regression of the layout moved with it (`VisualBaselineTest`, `PrintRegressionTest` in
jurisdictions/bg).

## Filing channels (CY16)

The `channels`, `electronicOnly` and `electronicOnlyReason` of a preparation come from the country adapter's
`FilingChannelRules` (BG: `BgFilingChannels`, electronic only for the self-insured), asked through the jurisdiction
registry by `client/RegistryChannelOfferSource` with the computation of the snapshot and the pack. The service keeps no
copy of the rule; `FilingChannelRulesTest` holds the table of every BG 2026 decision. A jurisdiction no adapter serves
is offered electronic filing only, without a reason.

## Quality gates

detekt baseline `detekt-baseline.xml` (empty); ArchUnit freeze store in `src/test/resources/archunit_store` (no
recorded violations).

## Deployment

Kubernetes: `deploy/k8s/base/apps/submission-service` (Deployment, Service `submission-service` on port 8089, namespace
`taxfiller`, sync wave 1 with filing-service). The ConfigMap `submission-service-config` holds the issuer, the JWKS URI,
`SUBMISSION_DB_URL` (database `submission` in the data namespace), `SUBMISSION_DB_USER` (`submission_svc`) and `FILING_URL`
(`filing-service`, port 8084). `SUBMISSION_DB_PASSWORD` comes from the `data-credentials` Secret key `SERVICE_DB_PASSWORD`,
the same password every service role uses; no new key is needed in `secrets.env`.

The pod runs non-root (10001) with a read-only root filesystem, all capabilities dropped, no service account token, and an
`emptyDir` for `/tmp`. Network policies: the BFF may call it on 8089 (`allow-bff-to-submission`), it may call filing-service
on 8084 (`allow-submission-to-filing`), identity-service admits it for JWKS (8081), and PostgreSQL admits the whole `taxfiller`
namespace. The BFF reads `SUBMISSION_URL` from `bff-config`.

Error reports (OP01c): the service has a flag client now (`config/FlagConfig.kt`, the configured snapshot as in
filing-service: `SUBMISSION_FLAGS_ENABLED`, `TAXFILLER_ENVIRONMENT`), so with `ERROR_TRACKING_DSN` set and
`SUBMISSION_FLAGS_ENABLED=ops.error_reporting` libs/web reports unexpected errors and failed NATS deliveries (ADR 0005).

Compose (`docker-compose.yml`) holds only infrastructure, so the service has no entry there; run it with `bootRun` or from the
image. Overlays are generated: change the table in `scripts/k8s-gen-overlays.mjs`, then `pnpm k8s:gen` and `pnpm k8s:render`.
Image: `scripts/docker-build-all.sh submission-service`.
