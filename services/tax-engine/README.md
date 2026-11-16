# tax-engine

Stateless engine: per-year rule packs, interview questions, the documents a taxpayer needs, and
computation (Kotlin, Spring Boot, no database). Port 8083. Contract and rules: [SKILL.md](SKILL.md).
Rule packs live in `src/main/resources/rulepacks/<year>/` (`questions.yaml`, `documents.yaml`, `parameters.yaml`, `messages.yaml`); formats are
in the [questions contract](../../contracts/questions/README.md) and the
[documents contract](../../contracts/documents/README.md); the computation (`/compute`, `/validate`, `/missing`) is in the
[computation contract](../../contracts/computation/README.md). Golden cases: `src/test/resources/golden/<year>/`.

## Build, run, test

```bash
.\gradlew.bat :services:tax-engine:build
.\gradlew.bat :services:tax-engine:test
.\gradlew.bat :services:tax-engine:bootRun
```

Image: `services/tax-engine/Dockerfile` (build context is the repository root).

## Configuration

`src/main/resources/application.yml`: `IDENTITY_JWKS_URI` (default `http://localhost:8081/oauth2/jwks`) and
`IDENTITY_ISSUER` (default `http://localhost:8081`) for token verification.

## Quality gates

detekt baseline `detekt-baseline.xml`; ArchUnit freeze store in `src/test/resources/archunit_store`.
