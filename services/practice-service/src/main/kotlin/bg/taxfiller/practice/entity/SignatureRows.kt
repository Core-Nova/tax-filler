package bg.taxfiller.practice.entity

import java.time.Instant
import java.util.UUID

/** A row of `signature_request`: one signing request sent to the provider for a proposal. */
data class SignatureRequestRow(
    val id: UUID,
    val firmId: UUID,
    val proposalId: UUID,
    val provider: String,
    val reference: String,
    val createdAt: Instant,
)

/** A row of `signature_event`: a provider callback already applied (its event id, never its body). */
data class SignatureEventRow(
    val firmId: UUID,
    val eventId: String,
    val proposalId: UUID,
    val outcome: String,
    val documentRef: String?,
    val receivedAt: Instant,
)
