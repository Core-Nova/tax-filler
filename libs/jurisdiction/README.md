# libs/jurisdiction

The country-neutral interfaces of a jurisdiction adapter and the `JurisdictionRegistry` that finds adapters (CY03).
Design: "Countries, years and accounts" in the design document (sections "Architecture: core and adapters" and
"Computation and filing output per country"). Plain Kotlin, no framework, no other library.

## What is in it (package `bg.taxfiller.jurisdiction`)

| Type                             | Role                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CountryCode`, `JurisdictionKey` | ISO 3166-1 alpha-2 country and tax year (`BG/2026`)                                                                                                                                                                                                                                                                                                                                     |
| `PackHeader`, `JurisdictionPack` | A published pack as an adapter sees it: header (version, currency, languages, deadline, adapter requirement), checksum, read access to its files                                                                                                                                                                                                                                        |
| `TaxCalculator`                  | `calculate(pack, input)` → `CalculationResult` (neutral `Computation` + missing details); `estimate`; `missing`; `parameter` → `PackParameter` (value, provisional)                                                                                                                                                                                                                     |
| `FormFiller`                     | `fill(pack, computation, details)` → `FilledForm` (rows, sections, attachments, verify)                                                                                                                                                                                                                                                                                                 |
| `FormPrinter`, `PrintRequest`    | `print(pack, request)` → `PrintedForm` (PDF bytes and file name) from a stored preparation snapshot and the `DetailSources` read at print time; texts from the pack's messages (CY15). `JurisdictionModule.formPrinter` defaults to `jurisdiction_not_supported`                                                                                                                        |
| `DetailsRules`                   | Details checks beyond the field types of `details.yaml` → `FieldProblem`s (path and code, never a value)                                                                                                                                                                                                                                                                                |
| `DetailsSchema`, `DetailField`   | The pack's `details.yaml` (CY10): `schemaVersion` and fields with a neutral `DetailFieldType`, an `IdentifierKind`, the country hooks `validator` and `requiredWhen`, choices, limits, `sealed`, and V35 `dataCategory` (`DataCategory`, `health` only; the field's `noneValues` follow from its type); `fromMap` reads the map a YAML parser gives (this library reads no file format) |
| `IdentifierValidator`            | One identifier scheme of a country (kind `personal_id`, `company_id` or `iban`) → `IdentifierCheck`                                                                                                                                                                                                                                                                                     |
| `FilingChannelRules`             | Which filing channels a computed return is offered → `ChannelOffer` (`electronicOnly` when only `ELECTRONIC` is; CY16: the one source of the rule, submission asks it)                                                                                                                                                                                                                  |
| `JurisdictionModule`             | One country's adapter: country, adapter id and version, supported tax years, and the parts above per year                                                                                                                                                                                                                                                                               |
| `JurisdictionRegistry`           | Discovers modules with `java.util.ServiceLoader`, keyed by country and tax year; immutable after load                                                                                                                                                                                                                                                                                   |

Rules of the interface layer: money is `BigDecimal`, its currency comes from the pack header (`PackHeader.currency`,
`Computation.currency`), never from code; texts are `LocalText` (BCP-47 language tag → text, the pack lists its
languages, the default first; CY19); no country-specific names or rules appear here.

`LocalText` is the one text type of packs, adapters and contracts (OpenAPI component `LocalText`, the map itself on the
wire): `inLanguage(language, packLanguages)` resolves by the fallback rule (the language asked for, English, the pack's
default, the first it has); `problems(where, packLanguages)` lists what breaks the pack rule (the default language
missing or blank, an undeclared language, a blank text), which tax-engine applies at start and `pnpm rulepacks:check`
before a commit. This library reads no JSON: tax-engine's `LocalTextJson` module writes and reads it.

## Adding an adapter

The adapters are listed in [jurisdictions](../../jurisdictions/README.md) (BG since CY04).

An adapter is a Gradle module `jurisdictions/<cc>` with the package `bg.taxfiller.jurisdictions.<cc>`. It implements
`JurisdictionModule` (public no-argument constructor) and lists the class in
`src/main/resources/META-INF/services/bg.taxfiller.jurisdiction.JurisdictionModule`. A service adds it as
`runtimeOnly(project(":jurisdictions:<cc>"))` and builds the registry once at start:

```kotlin
val registry = JurisdictionRegistry.load(countries = setOf(CountryCode.of("BG"))) // ENGINE_COUNTRIES; null = all found
val calculator = registry.calculator(JurisdictionKey.of("BG", 2026))
val module = registry.moduleFor(pack.header) // also checks the pack's `adapter: bg@^3` requirement
```

## Errors

- Unknown country, or a year outside every adapter of the country: `JurisdictionNotSupportedException`, code
  `jurisdiction_not_supported` (`JurisdictionErrorCodes.NOT_SUPPORTED`); services map it to their error response.
- Two adapters of one country with overlapping years, one adapter id for two countries, an empty year range, a broken
  `META-INF/services` entry, a configured country without an adapter, or an adapter that does not satisfy a pack's
  requirement: `JurisdictionConfigurationException` (a deployment error; the service must not start).
- Whether a pack is open (`jurisdiction_not_open`) is decided by the pack registry in tax-engine, not here.

## Boundary

Services may use this package only, never an adapter package: `assertDependsOnlyOnJurisdictionApi(basePackage)` in
[libs/testing](../testing/README.md) is the ArchUnit rule; each service's `ArchitectureTest` calls it (tax-engine does).

- Build and test: `.\gradlew.bat :libs:jurisdiction:check`
- Tests: `JurisdictionRegistryTest` discovers two fictional test countries (XT, XU) through
  `src/test/resources/META-INF/services`.
