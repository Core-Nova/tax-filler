# libs/service-catalogue

Two data sets per country: the services accounting firms sell, and the registrations and certificates they handle.

## Services

The services accounting firms sell, as data per country (TX04): one versioned file,
`src/main/resources/service-catalogue/<CC>.yaml`. Written from the tax-law skill
[service-catalogue](../../skills/tax-law/bg/service-catalogue/SKILL.md); its header explains every field.

Why a library: practice-service (the list, adding services to a firm, suggestions) and work-service (job templates) need the same
data, services never depend on each other, and the data changes with a release, not at run time. A read of one service by the
other would add a call, a scope and an outage for a file that both can carry.

| Piece                                      | Role                                                                                                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `service-catalogue/BG.yaml`                | 60 services in 8 groups: names, buyers, recurrence, documents to ask for, deadline rule keys, days, roles, steps and suggestion facts, in Bulgarian and English |
| `ServiceCatalogues`                        | The port a service depends on; `of("BG")`, null for a country without a file                                                                                    |
| `ClasspathServiceCatalogues`               | Reads and checks the file once; an unknown field, a repeated key or a document nobody declared stops it (`InvalidCatalogueException`)                           |
| `ServiceCatalogueData`, `CatalogueService` | The model; `tasksOf(service)` are the standard tasks (ask for documents, review, client approval)                                                               |

Rules for an edit:

- Raise `version`; never rename a key (firms' services, engagements and templates name it).
- Change the skill first: `ServiceCatalogueSkillTest` compares keys, order, documents, deadline keys and the number of steps.
- No prices. No statutory date or amount: `dueRule` names a rule of tax-engine's `deadlines` section, and `dueDays` is a planning
  number used while no pack holds that rule.
- `verify: true` stays until a practising accountant has read the entry.

## Registrations and certificates

`src/main/resources/registrations/<CC>.yaml` (TX14), read by work-service through `RegistrationCatalogues`: 17 kinds with form, authority,
documents (types of the document catalogue), term after the event, state fee, days the authority takes, and the work after the
entry. Source: the skill [registrations-and-local-taxes](../../skills/tax-law/bg/registrations-and-local-taxes/SKILL.md), for VAT
[vat-and-ledgers](../../skills/tax-law/bg/vat-and-ledgers/SKILL.md). `RegistrationCatalogueTest` compares terms, articles and fees with the
skill. The terms are those of the registers' acts, the same in every tax year; when a rule pack holds a rule of the same key, the
pack decides and the term here goes. What the skill does not say (a fee, a form code) is left out.

Build and test: `./gradlew :libs:service-catalogue:check`.
