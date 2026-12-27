// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `CorporatePayment` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporatePayment(
    val ref: String,
    val kind: String,
    val date: LocalDate,
    val amount: String,
    val treatyPercent: String? = null,
    val residenceProof: Boolean? = null,
    val yearTotal: String? = null,
)
