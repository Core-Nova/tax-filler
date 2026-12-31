package bg.taxfiller.compliance.event

import bg.taxfiller.messaging.AmlEvidenceChecked
import bg.taxfiller.messaging.AmlEvidenceReleased
import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.EvidenceAnswer
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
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

/** Evidence no AML file references any more: the firm, the AML file that let go last, the firm files and the reason code. */
data class EvidenceRelease(
    val firmId: UUID,
    val amlFileId: UUID,
    val documentIds: List<UUID>,
    val reason: String,
)

/**
 * A `notify.requested` command: whom to notify ([recipientIds], account ids) by [eventKey], with id [refs] only.
 * [recipientAudience] (V27, `member` or `contact`) is the one audience of all the recipients and must be the key's.
 */
data class NotifyCommand(
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
    val recipientAudience: String? = null,
)

/**
 * Records compliance-service's events in the caller's transaction through its outbox; the relay publishes them with
 * the event id as the message id. Ids and the rating code only: never an answer, an owner or a note. [actorId] is the
 * member who acted (token `act.sub`, else `sub`), or null when the system did.
 */
interface ComplianceEventRecorder {
    /** One `compliance.aml.*.v1` event ([subject], a `ComplianceEvents` constant) about [file]. */
    fun amlFile(
        subject: String,
        actorId: String?,
        file: AmlFileFacts,
    )

    /** The command `notify.requested` (a re-review reminder to the file's preparer and reviewer). */
    fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    )

    /** `compliance.aml.evidence_released.v1`: document-service deletes the files or ends their hold. */
    fun evidenceReleased(
        actorId: String?,
        release: EvidenceRelease,
    )

    /** `compliance.aml.evidence_checked.v1`: which of the files document-service asked about are referenced. */
    fun evidenceChecked(
        firmId: UUID,
        answers: List<EvidenceAnswer>,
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

    override fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    ) {
        val id = UUID.randomUUID()
        val payload =
            NotifyRequested(
                id,
                clock.instant(),
                command.firmId,
                actorId,
                command.eventKey,
                command.recipientIds,
                command.refs,
                command.recipientAudience,
            )
        outbox.add(id, NotifyContract.REQUESTED, json.writeValueAsString(payload), clock.instant())
    }

    override fun evidenceReleased(
        actorId: String?,
        release: EvidenceRelease,
    ) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        val payload =
            AmlEvidenceReleased(id, now, release.firmId, actorId, release.amlFileId, release.documentIds, release.reason)
        outbox.add(id, ComplianceEvents.AML_EVIDENCE_RELEASED, json.writeValueAsString(payload), now)
    }

    override fun evidenceChecked(
        firmId: UUID,
        answers: List<EvidenceAnswer>,
    ) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        outbox.add(id, ComplianceEvents.AML_EVIDENCE_CHECKED, json.writeValueAsString(AmlEvidenceChecked(id, now, firmId, answers)), now)
    }
}
