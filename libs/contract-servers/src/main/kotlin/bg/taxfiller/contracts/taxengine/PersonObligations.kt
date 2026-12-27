// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `PersonObligations` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PersonObligations(
    val taxYear: Int,
    val packVersion: String,
    val currency: String,
    val asOf: LocalDate,
    val annualReturn: PersonObligationsAnnualReturn,
    val obligations: List<PersonObligation>,
    val undecided: List<PersonObligationsUndecidedItem>,
    val hints: List<PersonObligationsHintsItem>,
)
