package bg.taxfiller.messaging

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Deletion of a whole firm and of one client group (V48, ADR 0007). identity-service owns the request. It first asks
 * every service whether anything stands against it ([REQUESTED], answered with [ANSWERED]); only when all of them answered
 * that nothing does, and the waiting time is over, it announces [FIRM_DELETED] or [CLIENT_DELETED]. Each service then
 * deletes what it holds and confirms with [COMPLETED]. All on the stream of the firm events; ids, codes and counts only.
 */
object FirmErasureEvents {
    const val REQUESTED = "identity.firm.erasure_requested.v1"
    const val FIRM_DELETED = "identity.firm.deleted.v1"
    const val CLIENT_DELETED = "identity.firm.client_deleted.v1"
    const val ANSWERED = "identity.firm.erasure_answered.v1"
    const val COMPLETED = "identity.firm.erasure_completed.v1"

    val streamSpec = FirmEvents.streamSpec
}

/** Payload of [FirmErasureEvents.REQUESTED]: may [clientId] (null: the whole firm) be deleted? [round] counts the times it was asked. */
data class FirmErasureRequested(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val requestId: UUID,
    val clientId: UUID?,
    val round: Int,
)

/**
 * Payload of [FirmErasureEvents.FIRM_DELETED]: delete everything of [firmId]. Repeated until every service confirmed.
 * [taxpayerIds] are the managed taxpayers the firm's workspace still held when the deletion started. Only identity knows
 * who claimed their record since: a taxpayer of that workspace who is not named here is a person with an account, and
 * their returns are their own.
 */
data class FirmDeleted(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val requestId: UUID,
    val round: Int,
    val taxpayerIds: List<UUID> = emptyList(),
)

/** Payload of [FirmErasureEvents.CLIENT_DELETED]: delete everything of the client group [clientId] of [firmId]. */
data class FirmClientDeleted(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val requestId: UUID,
    val clientId: UUID,
    val round: Int,
)

/** Payload of [FirmErasureEvents.ANSWERED]: [reasons] are codes of what stands against the deletion; none means nothing does. */
data class FirmErasureAnswered(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val requestId: UUID,
    val clientId: UUID?,
    val service: String,
    val round: Int,
    val reasons: List<String>,
)

/** Records a service keeps after the deletion: why (a code), how many, and until when (null: no fixed day). */
data class KeptRecords(
    val reason: String,
    val count: Long,
    val until: LocalDate? = null,
)

/** Payload of [FirmErasureEvents.COMPLETED]: [service] deleted what it held; [deleted] counts rows per table or kind. */
data class FirmErasureCompleted(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val requestId: UUID,
    val clientId: UUID?,
    val service: String,
    val deleted: Map<String, Long>,
    val kept: List<KeptRecords>,
)
