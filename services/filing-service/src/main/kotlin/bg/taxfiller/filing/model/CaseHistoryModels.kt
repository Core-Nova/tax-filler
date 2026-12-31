package bg.taxfiller.filing.model

import bg.taxfiller.security.Principal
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

    /** N12: a delegate asked the client for documents (subject = request id; new = the kinds asked). */
    DOCUMENT_REQUESTED("document_requested"),

    /** N12: the requester withdrew the request (subject = request id). */
    DOCUMENT_REQUEST_CANCELLED("document_request_cancelled"),

    /** N12: the client said they will not send one item (subject `requestId:itemId`; new = kind and reason code). */
    DOCUMENT_REQUEST_ITEM_DISMISSED("document_request_item_dismissed"),

    /** PV19: the answers of an earlier version were applied again (subject = that version; new = `{fromVersion, changed}`). */
    VERSION_RESTORED("version_restored"),

    /** PV20: the first entry of a corrective case (subject = the case it corrects; new = `{originalCaseId, originalVersion}`). */
    CORRECTION_STARTED("correction_started"),
    ;

    companion object {
        fun fromWire(wire: String): HistoryKind = entries.first { it.wire == wire }
    }
}

/**
 * In what capacity the actor made a change (PV19), from the token of the request: never a name. The wire value is what
 * `case_history.actor_role` stores.
 */
enum class ActorRole(
    val wire: String,
) {
    /** The taxpayer in person (no `act` claim). */
    OWNER("owner"),

    /** Someone acting for the taxpayer under a grant (token with `act.sub`). */
    DELEGATE("delegate"),

    /** Platform staff (a break-glass token). */
    STAFF("staff"),

    /** No request: a consumer or a scheduled job. */
    SYSTEM("system"),
    ;

    companion object {
        fun fromWire(wire: String?): ActorRole? = entries.firstOrNull { it.wire == wire }

        /** The role of a stored entry; one from before the role was recorded (PV19) is told by its [actorId]. */
        fun ofEntry(
            stored: ActorRole?,
            actorId: UUID,
            taxpayerId: UUID,
        ): ActorRole = stored ?: if (actorId == taxpayerId) OWNER else DELEGATE

        /** The role of the caller of the current request; null principal means no request. */
        fun of(principal: Principal?): ActorRole =
            when {
                principal == null -> SYSTEM
                principal.breakGlass != null -> STAFF
                principal.isDelegated -> DELEGATE
                else -> OWNER
            }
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
    /** PV19; null for entries written before the role was recorded. */
    val actorRole: ActorRole? = null,
)
