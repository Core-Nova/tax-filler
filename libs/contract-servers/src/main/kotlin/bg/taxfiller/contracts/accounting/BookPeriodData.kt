// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `BookPeriodData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BookPeriodData(
    val entityId: UUID,
    val clientId: UUID,
    val period: String,
    val checked: VatStep?,
    val approved: VatStep?,
    val closed: VatStep?,
    val filed: BookFiling?,
    val reopenReason: String?,
    val closes: Int,
    val confirmed: List<String>,
)
