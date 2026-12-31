// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `ProposalData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ProposalData(
    val clientId: UUID,
    val entityId: UUID? = null,
    val title: String,
    val recipientId: UUID? = null,
    val validUntil: LocalDate? = null,
    val lines: List<ProposalDataLinesItem>,
    val total: Money? = null,
    val sentAt: Instant? = null,
    val signedAt: Instant? = null,
    val documentId: UUID? = null,
    val letter: String? = null,
    val kind: String? = null,
    val contentHash: String? = null,
    val viewedAt: Instant? = null,
    val declineReason: String? = null,
    val consumerInformationId: UUID? = null,
    val consumerWithdrawnAt: Instant? = null,
)
