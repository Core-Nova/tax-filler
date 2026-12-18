// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `StatementImport` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class StatementImport(
    val documentId: UUID,
    val clientId: UUID,
    val format: String,
    val transactionCount: Int,
    val status: String,
    val receivedAt: Instant,
    val proposedAt: Instant? = null,
    val proposedBy: String? = null,
)
