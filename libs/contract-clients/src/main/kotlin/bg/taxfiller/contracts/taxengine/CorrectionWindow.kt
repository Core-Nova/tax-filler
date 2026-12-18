// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `CorrectionWindow` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorrectionWindow(
    val returnRule: String,
    val period: String,
    val filingDeadline: LocalDate,
    val correctionLimit: LocalDate,
    val legalRef: String,
    val verify: Boolean,
)
