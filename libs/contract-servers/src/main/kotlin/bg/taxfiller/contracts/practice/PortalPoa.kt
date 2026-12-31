// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `PortalPoa` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PortalPoa(
    val id: UUID,
    val clientId: UUID,
    val entityId: UUID? = null,
    val scope: String,
    val holderKind: String,
    val status: String,
    val documentId: UUID? = null,
    val text: PoaText?,
    val contentHash: String?,
    val approval: PoaApproval?,
    val withdrawnAt: Instant?,
    val canApprove: Boolean,
    val canWithdraw: Boolean,
)
