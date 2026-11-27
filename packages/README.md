# TypeScript packages

Shared TypeScript code in the pnpm workspace (`packages/*`).

| Package                          | Purpose                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------- |
| [api-types](api-types/README.md) | Types generated from `contracts/openapi/bff.yaml` (openapi-typescript), checked in lint             |
| [authz](authz/README.md)         | Permission catalogue generated from `contracts/permissions/catalogue.yaml`, checked in lint         |
| [e2e](e2e/README.md)             | Playwright end-to-end tests against the local stack or the k3s cluster                              |
| [flags](flags/README.md)         | Feature flags through OpenFeature: shared evaluator, registry, snapshot store, provider for the BFF |
| [test-data](test-data/README.md) | Synthetic Bulgarian identifiers with valid checksums for tests                                      |

Test all packages: `pnpm test:ts`. Index of every document: [docs/README.md](../docs/README.md).
