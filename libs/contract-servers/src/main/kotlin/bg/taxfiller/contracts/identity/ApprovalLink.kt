// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `ApprovalLink` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ApprovalLink(
    val id: UUID,
    val taxpayerId: UUID,
    val caseId: UUID,
    val caseVersion: Int,
    val preparationId: UUID?,
    val status: String,
    val expired: Boolean,
    val expiresAt: Instant,
    val createdAt: Instant,
    val usedAt: Instant?,
)
