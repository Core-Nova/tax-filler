// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `DocumentRequest` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class DocumentRequest(
    val id: UUID,
    val caseId: UUID,
    val requestedBy: UUID,
    val status: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val items: List<DocumentRequestItem>,
)
