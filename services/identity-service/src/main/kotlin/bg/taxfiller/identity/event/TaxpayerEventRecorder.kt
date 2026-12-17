package bg.taxfiller.identity.event

import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.StreamSpec
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * The taxpayer events of identity-service (AC06, contracts/asyncapi/events.yaml): a workspace created, archived or
 * unarchived a managed client, or the client claimed it with an account of their own. Stream `TAXPAYERS`, subjects
 * `identity.taxpayer.>`, kept 30 days like the member events. Ids and times only: never the label or the address.
 */
object TaxpayerEvents {
    const val STREAM = "TAXPAYERS"
    const val CREATED = "identity.taxpayer.created.v1"
    const val ARCHIVED = "identity.taxpayer.archived.v1"
    const val UNARCHIVED = "identity.taxpayer.unarchived.v1"
    const val CLAIMED = "identity.taxpayer.claimed.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("identity.taxpayer.>"), RETENTION)
}

/**
 * Payload of every `identity.taxpayer.*.v1`: the taxpayer, the workspace that holds (or held) it and who acted (the
 * workspace member; on `claimed` the client's new account, whose id is the taxpayer's).
 */
data class TaxpayerEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val taxpayerId: UUID,
    val workspaceId: UUID,
    val actorId: UUID,
)

/** Records the taxpayer events in the caller's transaction through identity's outbox. */
fun interface TaxpayerEventRecorder {
    /** [subject] is one of [TaxpayerEvents]' subjects. */
    fun record(
        subject: String,
        taxpayerId: UUID,
        workspaceId: UUID,
        actorId: UUID,
    )
}

class OutboxTaxpayerEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
    private val clock: Clock,
) : TaxpayerEventRecorder {
    override fun record(
        subject: String,
        taxpayerId: UUID,
        workspaceId: UUID,
        actorId: UUID,
    ) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        outbox.add(id, subject, json.writeValueAsString(TaxpayerEvent(id, now, taxpayerId, workspaceId, actorId)), now)
    }
}
