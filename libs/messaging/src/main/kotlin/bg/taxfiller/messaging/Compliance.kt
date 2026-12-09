package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Events of compliance-service (AX09, contracts/asyncapi/events.yaml): an AML file was submitted, rated high risk,
 * approved, or is due for its re-review. Stream `COMPLIANCE`, subjects `compliance.>`, kept 30 days like the other
 * firm events. Ids and the rating code only, never an answer, a name or an identifier.
 */
object ComplianceEvents {
    const val STREAM = "COMPLIANCE"
    const val AML_SUBMITTED = "compliance.aml.submitted.v1"
    const val AML_HIGH_RISK = "compliance.aml.high_risk.v1"
    const val AML_APPROVED = "compliance.aml.approved.v1"
    const val AML_REREVIEW_DUE = "compliance.aml.rereview_due.v1"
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
