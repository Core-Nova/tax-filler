// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `PenaltyAmount` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PenaltyAmount(
    val validFrom: LocalDate? = null,
    val validTo: LocalDate? = null,
    val entityKinds: List<String>? = null,
    val who: Map<String, String>? = null,
    val min: String? = null,
    val max: String? = null,
    val repeatMin: String? = null,
    val repeatMax: String? = null,
    val convertedFrom: PenaltyAmountConvertedFrom? = null,
    val verify: Boolean,
)
