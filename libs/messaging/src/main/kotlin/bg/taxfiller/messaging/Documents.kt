package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * document-service's `document.received` (AX11, stream `DOCUMENT`, subjects `document.>`, published by the Python
 * service, which makes the stream): a firm file arrived for a request item. Only the subject and the payload are
 * mirrored here, for work-service's consumer; the stream is the owner's, so its retention is not set from here.
 */
object DocumentEvents {
    const val STREAM = "DOCUMENT"
    const val RECEIVED = "document.received"
    const val EVIDENCE_UNCONFIRMED = "document.evidence_unconfirmed"
    val RETENTION: Duration = Duration.ofDays(7)

    val streamSpec = StreamSpec(STREAM, listOf("document.>"), RETENTION)
}

/**
 * Payload of `document.received`: file [documentId] (a firm file) is for request item [requestItemId] of client group
 * [clientId]. Ids only; never the file's name or content.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class DocumentReceived(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val documentId: UUID,
    val requestItemId: UUID,
    val clientId: UUID? = null,
)

/** A firm file marked as evidence at [markedAt], in a question about it. */
data class EvidenceMark(
    val documentId: UUID,
    val markedAt: Instant,
)

/** Payload of `document.evidence_unconfirmed`: does an AML file reference these firm files? For compliance-service. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class EvidenceUnconfirmed(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val items: List<EvidenceMark>,
)
