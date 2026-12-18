// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `DocumentRequestItem` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class DocumentRequestItem(
    val id: UUID,
    val docType: String,
    val note: String? = null,
    val status: String,
    val dismissReason: String? = null,
    val receivedDocumentId: UUID? = null,
    val updatedAt: Instant,
)
