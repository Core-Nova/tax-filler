// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `ExtraWorkData` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ExtraWorkData(
    val clientId: UUID,
    val entityId: UUID? = null,
    val description: String,
    val workDate: LocalDate,
    val hours: String? = null,
    val amount: Money,
    val invoiceId: UUID? = null,
    val note: String? = null,
)
