# Feature flags

`registry.yaml` is the one list of feature flags: key, description, owner, type, code default,
whether the browser and apps may see it (`client`) and the date it must be removed by (`removeBy`).
Values are changed at run time in [admin-service](../services/admin-service/README.md), never by
editing the registry; the registry only says which flags exist and what they default to.

How flags reach code: admin-service holds overrides and targeting per environment and serves a
snapshot; each language reads it through OpenFeature (`libs/flags` for Kotlin, `packages/flags` for
the BFF; the BFF passes the evaluated `client: true` flags to the client app at `GET /api/v1/flags`).
When admin-service is down, code uses its last snapshot and then the registry default.

## Adding and removing a flag

1. Add the entry to `registry.yaml` (key `area.behaviour`, lower case; quote the date).
2. Read it through the flag client, never through an environment variable; test both values.
3. Remove the flag, its code path and its registry entry before `removeBy`.

## Evaluation

A flag has a code default and, per environment, optionally an override with targeting:
`everyone` (on for all), `percentage` (0 to 100, by a stable hash of flag key and subject id),
`allowList` (subject ids) and `roles`. A boolean flag with an override is on when any of them
matches, otherwise off. A variant flag with an override returns the rule's `variant` when any of
them matches, otherwise its default. The bucket is the first four bytes of
`sha256("<flagKey>:<subject>")` as an unsigned big-endian number, modulo 100.

## Version flags

`client.min_version_ios|android|web` are variant flags (`client: false`): the BFF reads them to answer 426
`client_update_required` to older apps (see apps/bff/SKILL.md). The variants list the versions an operator
may require; a release that needs a new minimum adds it to `variants` first.

## Checks

- `pnpm flags:check` validates the schema and fails when a flag is past `removeBy`
  (`scripts/check-flags.test.mjs` injects the date to test that).
- `test-vectors.json` holds evaluation cases that the Kotlin (`libs/flags`) and TypeScript
  (`packages/flags`) tests both run, so the two evaluators cannot drift apart.

A flag never decides authorization or which tax rule applies.
