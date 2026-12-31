package bg.taxfiller.identity.model

import bg.taxfiller.messaging.KeptRecords
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Where a request to delete a firm or a client group stands (V48, ADR 0007). */
enum class FirmErasureState(
    val code: String,
) {
    /** Asked for; a second confirmation is missing. */
    REQUESTED("requested"),

    /** Confirmed; the waiting time runs and the services are asked. A partner can still cancel. */
    WAITING("waiting"),

    /** Announced: the services delete. There is no way back. */
    STARTED("started"),
    COMPLETED("completed"),
    CANCELLED("cancelled"),
    EXPIRED("expired"),
    ;

    val isOpen: Boolean get() = this == REQUESTED || this == WAITING || this == STARTED
    val isCancellable: Boolean get() = this == REQUESTED || this == WAITING

    companion object {
        fun of(code: String): FirmErasureState = entries.first { it.code == code }
    }
}

/** A step the other partners hear of; [eventKey] is the key in notification-service's catalogue. */
enum class DeletionStep(
    val eventKey: String,
) {
    REQUESTED("firm.deletion_requested"),
    CONFIRMED("firm.deletion_confirmed"),
    CANCELLED("firm.deletion_cancelled"),
}

/** What the partner says about the data before it goes: the firm has its export, or it wants none. */
enum class DataHandover(
    val code: String,
) {
    RECEIVED("received"),
    DECLINED("declined"),
    ;

    companion object {
        fun of(code: String?): DataHandover? = entries.firstOrNull { it.code == code }
    }
}

/** One request; [clientId] null means the whole firm. */
data class FirmErasure(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID?,
    val state: FirmErasureState,
    val handover: DataHandover,
    val requestedBy: UUID,
    val requestedAt: Instant,
    val confirmedAt: Instant?,
    val notBefore: Instant?,
    val round: Int,
    val askedAt: Instant?,
    val startedAt: Instant?,
    val announcedAt: Instant?,
    val completedAt: Instant?,
    /** The managed taxpayers of the firm's workspace, known from the start of the deletion on. */
    val taxpayerIds: List<UUID> = emptyList(),
)

/** What one service said about a request, as stored; [reasons] belong to [round]. */
data class ServiceReply(
    val service: String,
    val round: Int?,
    val reasons: List<String>,
    val confirmedAt: Instant?,
    val deleted: Map<String, Long>,
    val kept: List<KeptRecords>,
)

/** What a service counts as for a request. MISSING until it said something about the present round. */
enum class ServiceErasureState(
    val code: String,
) {
    MISSING("missing"),
    CLEAR("clear"),
    BLOCKED("blocked"),
    CONFIRMED("confirmed"),
}

/** One expected service with where it stands. */
data class ServiceStanding(
    val state: ServiceErasureState,
    val reply: ServiceReply,
)

/** A request with every expected service, the silent ones included. */
data class FirmErasureView(
    val erasure: FirmErasure,
    val services: List<ServiceStanding>,
)

/**
 * The person who asks: from the token only. [sessionId] carries the recent sign-in; [delegated] is a token with `act`,
 * which may never do this.
 */
data class FirmErasureCaller(
    val userId: UUID,
    val firmId: UUID,
    val sessionId: String?,
    val delegated: Boolean,
)

/** Times of a request (`taxfiller.identity.firm-erasure`). */
data class FirmErasureTimes(
    val firmWaiting: Duration,
    val clientWaiting: Duration,
    /** How long a request waits for its second confirmation. */
    val confirmWithin: Duration,
    /** How long the only partner of a firm has to wait before confirming their own request. */
    val ownConfirmationAfter: Duration,
    /** How often the services are asked again, and how old an answer may be when the deletion starts. */
    val askEvery: Duration,
    /** How often a deletion is announced again while a service did not confirm. */
    val announceEvery: Duration,
    /** From then on a missing confirmation is an error in the log. */
    val overdueAfter: Duration,
)

/** The services that must answer before a deletion starts and confirm before it is complete; identity-service itself only confirms. */
data class ExpectedFirmErasureServices(
    val others: List<String>,
) {
    val all: List<String> get() = listOf(IDENTITY) + others

    companion object {
        const val IDENTITY = "identity-service"
    }
}
