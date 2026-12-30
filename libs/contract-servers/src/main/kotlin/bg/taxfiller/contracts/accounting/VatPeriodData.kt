// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `VatPeriodData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatPeriodData(
    val entityId: UUID,
    val clientId: UUID,
    val period: String,
    val enteredCells: Map<String, String>,
    val carriedCredit: String? = null,
    val carriedCreditMonth: String? = null,
    val checked: VatStep? = null,
    val approved: VatStep? = null,
    val closed: VatStep? = null,
    val filed: VatFiling? = null,
    val reopenReason: String? = null,
    val closes: Int,
    val filedBefore: Boolean,
)
