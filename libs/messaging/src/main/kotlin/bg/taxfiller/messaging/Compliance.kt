package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Events of compliance-service (AX09, contracts/asyncapi/events.yaml): an AML file was submitted, rated high risk,
 * approved, is due for its re-review, or let go of its evidence. Stream `COMPLIANCE`, subjects `compliance.>`, kept 30 days like the other
 * firm events. Ids and the rating code only, never an answer, a name or an identifier.
 */
object ComplianceEvents {
    const val STREAM = "COMPLIANCE"
    const val AML_SUBMITTED = "compliance.aml.submitted.v1"
    const val AML_HIGH_RISK = "compliance.aml.high_risk.v1"
    const val AML_APPROVED = "compliance.aml.approved.v1"

    /** The group has no approved AML file any more, whatever the reason (V47); an [AmlFileEvent] without a rating. */
    const val AML_CLEARANCE_ENDED = "compliance.aml.clearance_ended.v1"
    const val AML_REREVIEW_DUE = "compliance.aml.rereview_due.v1"
    const val AML_EVIDENCE_RELEASED = "compliance.aml.evidence_released.v1"
    const val AML_EVIDENCE_CHECKED = "compliance.aml.evidence_checked.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("compliance.>"), RETENTION)
}

/**
 * Payload of every `compliance.aml.*.v1` event: the file, its client group and its rating (`low`, `medium`, `high`;
 * left out while the file has none). [actorId] is the member who acted, or null for the scheduler.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlFileEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val amlFileId: UUID,
    val clientId: UUID,
    val rating: String?,
)

/**
 * Payload of `compliance.aml.evidence_released.v1`: the firm files ([documentIds], document-service) that no AML file
 * of the firm references any more, the AML file that let go last, and why ([reason], an [EvidenceReleaseReasons]
 * code). [actorId] is null for the retention sweep.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlEvidenceReleased(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val amlFileId: UUID,
    val documentIds: List<UUID>,
    val reason: String,
)

/** Why evidence was let go: its retention ended (the files are deleted), or it left a draft (only the hold ends). */
object EvidenceReleaseReasons {
    const val RETENTION_ENDED = "retention_ended"
    const val DETACHED = "detached"
}

/** The answer about one firm file; [markedAt] is the question's, so it counts for that mark only. */
data class EvidenceAnswer(
    val documentId: UUID,
    val markedAt: Instant,
    val referenced: Boolean,
)

/** Payload of `compliance.aml.evidence_checked.v1`, the answer to `document.evidence_unconfirmed`. */
data class AmlEvidenceChecked(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val items: List<EvidenceAnswer>,
)
