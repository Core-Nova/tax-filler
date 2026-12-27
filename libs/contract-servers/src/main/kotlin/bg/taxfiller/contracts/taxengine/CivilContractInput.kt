// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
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
)
