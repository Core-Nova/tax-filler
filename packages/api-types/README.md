# api-types

TypeScript types generated from every contract in [contracts/openapi](../../contracts/openapi) with
`openapi-typescript` (pinned, exact version in `package.json`). The client, the admin app and the BFF import
them from `@taxfiller/api-types` instead of hand-writing request and response shapes, so a contract change
that breaks one of them fails `tsc`.

- `src/generated/<contract>.ts`: one file per `contracts/openapi/<contract>.yaml`, generated, committed,
  ignored by Prettier and ESLint. Never edit them. Free-form objects (`type: object` without properties, such
  as a record's `data`) are `Record<string, unknown>`.
- `src/index.ts`: the client BFF (bff.yaml) at the top level (`components`, `operations`, `paths` and friendly
  aliases such as `Case`, `Review`, `HomeView`), and every other contract as a namespace: `AuditApi`,
  `BffFirmApi`, `BillingApi`, `ComplianceApi`, `ConversationApi`, `DocumentApi`, `FilingApi`, `IdentityApi`, `InsightsApi`,
  `PracticeApi`, `SubmissionApi`, `TaxEngineApi`, `WorkApi` (`FilingApi.components['schemas']['Case']`).
- `src/firm.ts`: firm workspace aliases (`RecordEnvelope`, `RecordPage`, `FirmRecord<JobData>`, `FirmMe`,
  the record `*Data` shapes). Add an alias when an app starts using a schema.

```bash
pnpm --filter @taxfiller/api-types generate    # rewrite src/generated after a contract change (also removes files whose contract is gone)
pnpm --filter @taxfiller/api-types check       # fails when a generated file is missing, out of date or stale (part of pnpm lint)
pnpm --filter @taxfiller/api-types typecheck   # tsc --noEmit
pnpm --filter @taxfiller/api-types test        # the generator's own tests
```

Rules:

- The contract follows the producer's code, the consumer follows the contract. What the BFF sends is the
  bff.yaml type itself (`apps/bff/src/models`). Where the BFF reads only part of an upstream answer it keeps
  a narrower type, and `apps/bff/test/contractTypes.test.ts` checks at compile time that the upstream contract
  type still fits it.
- The client's interview, details and document types (`apps/client/src/interview/types.ts`, `documents/types.ts`,
  `features/finish/model/types.ts`) are these generated types, widened only where the app tolerates more than the
  contract promises (an unknown question type or outcome reason, a newer enum value, a key an old server leaves out).
  `apps/client/test/contractTypes.test.ts` fails `tsc` when a contract change no longer fits them.

CI: a change to any file in `contracts/openapi` runs this package and its dependents (cross link in
`scripts/ci-affected.mjs`).
