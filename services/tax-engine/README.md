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
.\gradlew.bat :services:tax-engine:pitest   # mutation testing of the rule code, about 3 minutes, not part of check
```

Image: `services/tax-engine/Dockerfile` (build context is the repository root).

## Configuration

`src/main/resources/application.yml`: `IDENTITY_JWKS_URI` (default `http://localhost:8081/oauth2/jwks`) and
`IDENTITY_ISSUER` (default `http://localhost:8081`) for token verification.

## Quality gates

detekt baseline `detekt-baseline.xml`; ArchUnit freeze store in `src/test/resources/archunit_store`.

## Mutation testing (H27)

`:services:tax-engine:pitest` (PIT with the JUnit 5 plugin) mutates `bg.taxfiller.engine.rules.*`, `bg.taxfiller.engine.form.*`
and the condition evaluator `Conditions`, and runs the unit and golden tests against each mutant (no Spring context).
Controllers and config are excluded. Threshold in `build.gradle.kts`: 70% (`mutationThreshold`); measured on 2026-11-17: 73%
(700 of 961 mutations killed, 78 without coverage). It is not wired into `check` because it is slow; run it after a change to
rule code and raise the threshold when the score rises. Report: `build/reports/pitest/index.html`.
