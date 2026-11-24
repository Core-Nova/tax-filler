# api-types

TypeScript types generated from [contracts/openapi/bff.yaml](../../contracts/openapi/bff.yaml) with
`openapi-typescript` (pinned, exact version in `package.json`). The client imports them from
`@taxfiller/api-types` instead of hand-writing request and response shapes, so a contract change that
breaks the client fails `tsc`.

- `src/generated/bff.ts`: generated, committed, ignored by Prettier. Never edit it.
- `src/index.ts`: friendly aliases (`Case`, `Review`, `HomeView`, `UploadTicket`, ...) plus `components`,
  `operations` and `paths`. Add an alias when a new schema is used by the client.

```bash
pnpm --filter @taxfiller/api-types generate    # rewrite src/generated/bff.ts after a contract change
pnpm --filter @taxfiller/api-types check       # fails when the committed file differs from the contract (part of pnpm lint)
pnpm --filter @taxfiller/api-types typecheck   # tsc --noEmit
```

Rule: the contract follows the BFF code, the client follows the contract. Where a schema is opaque in the
contract (`InterviewResponse.step` is the tax-engine `InterviewStep`; the details bodies are filing-service
shapes), the client keeps its own type until the contract describes it.

CI: a change to `contracts/openapi/bff.yaml` runs this package and its dependents (cross link in
`scripts/ci-affected.mjs`).
