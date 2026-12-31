// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `PortalProposal` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PortalProposal(
    val id: UUID,
    val clientId: UUID,
    val status: String,
    val title: String? = null,
    val letter: String? = null,
    val validUntil: LocalDate? = null,
    val lines: List<PortalProposalLinesItem>,
    val total: Money? = null,
    val contentHash: String? = null,
    val sentAt: Instant? = null,
    val signedAt: Instant? = null,
    val declineReason: String? = null,
    val open: Boolean,
    val signerName: String? = null,
    val acceptedAt: Instant? = null,
    val consumer: ConsumerBlock? = null,
)
