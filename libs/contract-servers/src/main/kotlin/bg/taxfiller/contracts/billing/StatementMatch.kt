// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `StatementMatch` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class StatementMatch(
    val id: UUID,
    val documentId: UUID,
    val statement: Int,
    val entry: Int,
    val amount: Money,
    val bookedOn: LocalDate,
    val status: String,
    val basis: String? = null,
    val invoiceId: UUID? = null,
    val candidates: List<UUID>,
    val decidedBy: String? = null,
    val decidedAt: Instant? = null,
    val createdAt: Instant,
)
