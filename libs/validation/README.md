# libs/validation

Country-neutral checks of identifiers that are the same in every country: today `Iban` (ISO 13616 shape, mod-97
checksum, normalisation, check digits). Country identifiers (a national personal or company number) and country rules
(which accounts a return accepts) live in the country adapter (`jurisdictions/<cc>`, behind
`bg.taxfiller.jurisdiction.IdentifierValidator`, CY11); the Bulgarian ones and the synthetic Bulgarian test identities
are in [jurisdictions/bg](../../jurisdictions/bg/README.md).

- Build and test: `.\gradlew.bat :libs:validation:check`
- Source: `src/main/kotlin/bg/taxfiller/validation`; no configuration.
- Used by: `jurisdictions/bg` (the IBAN scheme of its `BgIdentifier`). A service never checks an identifier itself; it
  asks its jurisdiction adapter through `JurisdictionRegistry.identifierValidators`.
