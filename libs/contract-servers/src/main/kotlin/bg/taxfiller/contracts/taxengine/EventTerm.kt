// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `EventTerm` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class EventTerm(
    val ruleKey: String,
    val eventDate: LocalDate,
    val due: LocalDate,
    val effectiveDue: LocalDate?,
    val legalRef: String,
    val penalty: String?,
    val verify: Boolean,
)
