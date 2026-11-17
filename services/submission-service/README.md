# submission-service

Prepares a return from a complete case and renders it as a PDF (Kotlin, Spring Boot, Apache PDFBox,
PostgreSQL with Flyway). Port 8089. First slice: **prepare and render**, no filing with the NRA. Contract:
[openapi/submission.yaml](../../contracts/openapi/submission.yaml); rules: [SKILL.md](SKILL.md).

`POST /preparations` checks the preconditions with [filing-service](../filing-service/README.md) (the caller's token is
forwarded), stores an immutable snapshot of what it reported, and `GET /preparations/{id}/form.pdf` lays the snapshot out as
form 2001 with a "prepared, not filed" footer in Bulgarian and English on every page. The service never calculates
or changes a value.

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
`SUBMISSION_DB_PASSWORD`, `FILING_URL` (default `http://localhost:8084`), `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`.

## PDF fonts

DejaVu Sans and Sans Bold (Cyrillic and euro glyphs) are bundled in `src/main/resources/fonts` with their licence
(`LICENSE-DejaVu.txt`, free to use and redistribute). The PDF is deterministic: the document dates and ID come from the
stored preparation, never from the clock.

## Visual baseline

`VisualBaselineTest` renders page 1 of a fixed synthetic return to a PNG and compares it with
`src/test/resources/baseline/form-2001-page-1.png` (at most 0.05% of pixels may differ by more than 64 per channel). After
an intended layout change regenerate it, look at the PNG, and commit it with the change:

```bash
.\gradlew.bat :services:submission-service:test --tests "*VisualBaselineTest*" -Dbaseline.update=true
```

The baseline was made on Windows with JDK 21; if a Linux CI run differs by anti-aliasing, regenerate it there.

## Quality gates

detekt baseline `detekt-baseline.xml` (empty); ArchUnit freeze store in `src/test/resources/archunit_store` (no
recorded violations).
