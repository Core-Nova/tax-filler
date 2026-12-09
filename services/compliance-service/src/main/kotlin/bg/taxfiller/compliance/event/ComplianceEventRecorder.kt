package bg.taxfiller.compliance.event

import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/** What an AML file event names: its firm, the file, its client group and its rating (null while it has none). */
data class AmlFileFacts(
    val firmId: UUID,
    val amlFileId: UUID,
    val clientId: UUID,
    val rating: String?,
)

/**
 * Records compliance-service's events in the caller's transaction through its outbox; the relay publishes them with
 * the event id as the message id. Ids and the rating code only: never an answer, an owner or a note. [actorId] is the
 * member who acted (token `act.sub`, else `sub`), or null when the system did.
 */
fun interface ComplianceEventRecorder {
    /** One `compliance.aml.*.v1` event ([subject], a `ComplianceEvents` constant) about [file]. */
    fun amlFile(
        subject: String,
        actorId: String?,
        file: AmlFileFacts,
    )
}

class OutboxComplianceEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : ComplianceEventRecorder {
    override fun amlFile(
        subject: String,
        actorId: String?,
        file: AmlFileFacts,
    ) {
        val id = UUID.randomUUID()
        val payload = AmlFileEvent(id, clock.instant(), file.firmId, actorId, file.amlFileId, file.clientId, file.rating)
        outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
    }
}
