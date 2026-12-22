package bg.taxfiller.work.model

import bg.taxfiller.records.TransitionNotAllowedException
import com.fasterxml.jackson.databind.JsonNode

/**
 * The state of one line of a document request (AF58, flag `portal.return_documents`). It replaces the meaning of
 * `received`, which stays on the line as `sent` or `accepted`. A line stored before AF58 has no `state`: it reads as
 * `sent` when its file is in, else `needed` ([of]), so existing requests keep working without a data migration.
 */
object LineState {
    const val NEEDED = "needed"
    const val NOT_AVAILABLE_YET = "not_available_yet"
    const val DONT_HAVE = "dont_have"
    const val SENT = "sent"
    const val ACCEPTED = "accepted"
    const val REJECTED = "rejected"
    const val WITHDRAWN = "withdrawn"

    val ALL = listOf(NEEDED, NOT_AVAILABLE_YET, DONT_HAVE, SENT, ACCEPTED, REJECTED, WITHDRAWN)

    /** A required line in one of these is done: the request is complete when every required line is. */
    val DONE = setOf(SENT, ACCEPTED, DONT_HAVE, WITHDRAWN)

    /** The lines a reminder is about: still to send, or sent back by the firm. */
    val REMINDED = setOf(NEEDED, REJECTED)

    /** A file for the line is in. */
    val RECEIVED = setOf(SENT, ACCEPTED)

    /** States an upload moves to `sent` (a withdrawn line and a line already in are left alone). */
    val UPLOADABLE = setOf(NEEDED, REJECTED, NOT_AVAILABLE_YET, DONT_HAVE)

    /** The line's state, or the state a line stored before AF58 reads as. */
    fun of(item: JsonNode): String =
        item
            .path(RequestLineFields.STATE)
            .asText("")
            .ifEmpty { if (item.path(RequestLineFields.RECEIVED).asBoolean(false)) SENT else NEEDED }
}

/** Who moves a line by hand: the client through the portal, or a member of the firm. */
enum class LineActor {
    CLIENT,
    FIRM,
}

/** One move of a line by hand: [action] (the route's last segment), from [from] to [to], by [actor]. */
data class LineMove(
    val action: String,
    val actor: LineActor,
    val from: Set<String>,
    val to: String,
)

/**
 * The moves people make on a line (AF58). The others are the service's own: an upload (`needed`, `rejected` → `sent`),
 * the sync (`withdrawn`, back to `needed` or `sent`) and the sweep (`not_available_yet` → `needed` on its date).
 */
object LineMoves {
    const val DONT_HAVE = "dont-have"
    const val LATER = "later"
    const val REOPEN = "reopen"
    const val ACCEPT = "accept"
    const val REJECT = "reject"

    val ALL =
        listOf(
            LineMove(DONT_HAVE, LineActor.CLIENT, setOf(LineState.NEEDED), LineState.DONT_HAVE),
            LineMove(LATER, LineActor.CLIENT, setOf(LineState.NEEDED), LineState.NOT_AVAILABLE_YET),
            LineMove(REOPEN, LineActor.CLIENT, setOf(LineState.DONT_HAVE, LineState.NOT_AVAILABLE_YET), LineState.NEEDED),
            LineMove(ACCEPT, LineActor.FIRM, setOf(LineState.SENT), LineState.ACCEPTED),
            LineMove(REJECT, LineActor.FIRM, setOf(LineState.SENT, LineState.ACCEPTED), LineState.REJECTED),
            LineMove(REOPEN, LineActor.FIRM, setOf(LineState.DONT_HAVE, LineState.NOT_AVAILABLE_YET), LineState.NEEDED),
        )

    /** The move [actor] asks for with [action]; unknown actions are a programming error (routes name them). */
    fun of(
        actor: LineActor,
        action: String,
    ): LineMove = ALL.first { it.actor == actor && it.action == action }

    /** The state [move] leads to from [current], else 409 `transition_not_allowed`. */
    fun target(
        move: LineMove,
        current: String,
    ): String {
        if (current !in move.from) throw TransitionNotAllowedException(current, move.to)
        return move.to
    }
}

/** Why the firm sent a file back (`rejectReason.code`); shown to the client, never in a notice. */
object RejectCodes {
    val ALL = setOf("unreadable", "wrong_document", "wrong_year", "incomplete", "other")
}

/** Why a line changed (`work.request.item_changed.v1` `reason`). */
object LineChangeReason {
    const val UPLOAD = "upload"
    const val CLIENT = "client"
    const val FIRM = "firm"
    const val SYNC = "sync"
    const val SWEEP = "sweep"
}

/**
 * A request's status from its lines: complete when every required line is done ([LineState.DONE]); a complete request
 * whose line is needed again is partial; a request that went out becomes partial when a file is in.
 */
object RequestProgress {
    fun complete(items: JsonNode): Boolean =
        items.filter { it.path(RequestLineFields.REQUIRED).asBoolean(true) }.all { LineState.of(it) in LineState.DONE }

    /** Whether a required line is still to send ([LineState.REMINDED]): only then is the client reminded. */
    fun missing(items: JsonNode): Boolean =
        items.filter { it.path(RequestLineFields.REQUIRED).asBoolean(true) }.any { LineState.of(it) in LineState.REMINDED }

    /** The status after a line changed, or null when it stays [current] (a cancelled request never moves here). */
    fun statusAfter(
        current: String,
        items: JsonNode,
    ): String? {
        val open = current in RequestKind.OPEN
        val target =
            when {
                !open && current != RequestKind.COMPLETE -> null
                complete(items) -> RequestKind.COMPLETE
                current == RequestKind.COMPLETE -> RequestKind.PARTIAL
                items.any { LineState.of(it) in LineState.RECEIVED } -> RequestKind.PARTIAL
                else -> null
            }
        return target?.takeIf { it != current }
    }
}

/** Field names of a request line (`data.items[]`). */
object RequestLineFields {
    const val ID = "id"
    const val TITLE = "title"
    const val REQUIRED = "required"
    const val RECEIVED = "received"
    const val DOCUMENT_ID = "documentId"
    const val STATE = "state"
    const val DOC_TYPE = "docType"
    const val COPY = "copy"
    const val SOURCE = "source"
    const val WHY = "why"
    const val WHERE = "where"
    const val AVAILABLE_FROM = "availableFrom"
    const val STATE_NOTE = "stateNote"
    const val REJECT_REASON = "rejectReason"
    const val PORTAL_KIND = "portalKind"

    const val SOURCE_RULES = "rules"
    const val SOURCE_FIRM = "firm"

    /** Fields only the service writes on a line: kept across a member's edit, never taken from one. */
    val SERVER = listOf(STATE, DOC_TYPE, COPY, SOURCE, WHY, WHERE, AVAILABLE_FROM, STATE_NOTE, REJECT_REASON, PORTAL_KIND)
}
