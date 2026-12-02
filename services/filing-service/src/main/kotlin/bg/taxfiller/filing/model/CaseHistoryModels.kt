package bg.taxfiller.filing.model

import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

/** What changed in a case. The wire value is what `case_history.kind` stores. */
enum class HistoryKind(
    val wire: String,
) {
    ANSWER_SET("answer_set"),
    ANSWER_CLEARED("answer_cleared"),
    ANSWER_OBSOLETED("answer_obsoleted"),
    DETAILS_CHANGED("details_changed"),
    DOCUMENT_CONFIRMED("document_confirmed"),
    DOCUMENT_REMOVED("document_removed"),
    STATUS_CHANGED("status_changed"),
    COMPUTATION_STORED("computation_stored"),
    ;

    companion object {
        fun fromWire(wire: String): HistoryKind = entries.first { it.wire == wire }
    }
}

/**
 * One change to record. [subject] names what changed without a personal value (question key, `docType:documentId`,
 * `status`); [old] and [new] are the values before and after (null: there was none) and are sealed before they are stored.
 */
data class HistoryChange(
    val caseId: UUID,
    val kind: HistoryKind,
    val subject: String?,
    /** Token `act.sub`, else `sub`. */
    val actor: UUID,
    val caseVersion: Int?,
    val old: Any? = null,
    val new: Any? = null,
)

/** A history entry as the read model returns it, values opened. Callers decide who may see it (it carries personal values). */
data class CaseHistoryEvent(
    val id: UUID,
    val caseId: UUID,
    val seq: Int,
    val kind: HistoryKind,
    val subject: String?,
    val actorId: UUID,
    val caseVersion: Int?,
    val occurredAt: Instant,
    val old: JsonNode?,
    val new: JsonNode?,
)
