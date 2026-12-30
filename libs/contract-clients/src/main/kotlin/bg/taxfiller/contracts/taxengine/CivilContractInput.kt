// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CivilContractInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CivilContractInput(
    val period: String,
    val kind: String,
    val amount: String,
    val birthGroup: String,
    val insuredElsewhere: Boolean? = null,
    val pensioner: Boolean? = null,
    val pensionByChoice: Boolean? = null,
    val selfInsured: Boolean? = null,
    val withholdInFourthQuarter: Boolean? = null,
    val earlierInsurable: String? = null,
    val reducedCapacity: Boolean? = null,
)
