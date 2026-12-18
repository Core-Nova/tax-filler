// GENERATED from contracts/openapi/filing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `Child` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Child(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val personalId: String? = null,
    val birthDate: LocalDate? = null,
    val residence: String? = null,
    val role: String? = null,
    val notInStateCare: Boolean? = null,
    val disabled: Boolean? = null,
    val disabilityDecision: ChildDisabilityDecision? = null,
    val otherParent: ChildOtherParent? = null,
)
