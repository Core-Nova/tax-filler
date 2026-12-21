package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * The firm workspace's search feed (AX12, contracts/asyncapi/events.yaml): a source service tells insights-service
 * what one of its records is called, so the global search (Ctrl+K) can find it. Stream `SEARCH`, subjects `search.>`,
 * kept 30 days like the other firm events. The one firm channel that carries names: [SearchDocChanged.label] is the
 * name or number exactly as the source shows it unsealed in its own lists; a field the source seals at rest (a
 * conversation subject, an AML file's owners) is never sent, so a conversation thread is announced by a fixed neutral
 * label only. Each source adds its producer when it opts in; insights-service consumes it.
 */
object SearchEvents {
    const val STREAM = "SEARCH"
    const val DOC_UPSERTED = "search.doc.upserted.v1"
    const val DOC_REMOVED = "search.doc.removed.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("search.>"), RETENTION)
}

/**
 * Payload of `search.doc.upserted.v1` and `search.doc.removed.v1`: record [docId] of type [docType] (`client`,
 * `entity`, `person`, `job`, `file`, `invoice`, `thread`), its client group (null for the firm's own records), its state code
 * and its [label] (upserted only; at most 200 characters). Removed: the record was deleted or erased, so the index
 * forgets it.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class SearchDocChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val docType: String,
    val docId: UUID,
    val clientId: UUID? = null,
    val state: String? = null,
    val label: String? = null,
)
