package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.repository.InboxSettingsStore
import bg.taxfiller.conversation.repository.ThreadReadStore
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * What a thread says about who owes the next answer (AF13, flag `firm.thread_states`, read per firm). A thread keeps the
 * direction of its latest message and when the client's unanswered run began ([ThreadWaiting]); a member's answer ends
 * the run. For a member's response only this adds `waiting` (`us`: the client wrote last, `client`: the firm did),
 * `waitingSince`, `replyDueAt` and `overdue` (the firm's first-reply hours of AF37 are the response-time target; the
 * clock runs while `waiting` is `us` and the thread is open), and `unreadForMe`: incoming messages after the member's own
 * read marker. Off, none of these are in a response and the stored direction fields are left out too. No message text,
 * no names, no tax-year logic.
 */
class ThreadStates(
    private val flags: FeatureFlags,
    private val settings: InboxSettingsStore,
    private val reads: ThreadReadStore,
    private val clock: Clock,
) {
    fun enabled(firmId: UUID): Boolean = flags.enabled(FeatureFlags.THREAD_STATES, firmId.toString(), emptySet())

    /** 404 while the flag is off (the routes behind it do not exist then). */
    fun requireOn(firmId: UUID) {
        if (!enabled(firmId)) throw NotFoundException()
    }

    /** [records] (threads opened for the response) with their states added, or without the stored fields while the flag is off. */
    fun decorate(
        caller: Caller,
        records: List<StoredRecord>,
    ): List<StoredRecord> {
        if (records.isEmpty()) return records
        if (!enabled(caller.firmId) || caller.isContact) return records.map { it.withData(ThreadWaiting::strip) }
        val hours = settings.firstReplyHours(caller.firmId)
        val now = clock.instant()
        val unread = reads.unread(caller.firmId, caller.sub, records.map { it.id })
        return records.map { record ->
            record.withData { data ->
                val waiting = ThreadWaiting.stateOf(record.status, data)
                ThreadWaiting.strip(data)
                val since = record.data.path(ThreadWaiting.WAITING_SINCE).asText("")
                if (waiting != null) {
                    data.put(WAITING, waiting)
                    if (since.isNotEmpty()) data.put(ThreadWaiting.WAITING_SINCE, since)
                }
                if (waiting == ThreadWaiting.US && hours != null && since.isNotEmpty()) {
                    val due = Instant.parse(since).plus(Duration.ofHours(hours.toLong()))
                    data.put(DUE, due.toString())
                    data.put(OVERDUE, due.isBefore(now))
                }
                data.put(UNREAD_FOR_ME, unread[record.id] ?: 0)
            }
        }
    }

    /** The cut-off of the `overdue` list: open threads the client has waited on since before it; null without the flag or hours. */
    fun overdueBefore(caller: Caller): Instant? {
        if (!enabled(caller.firmId)) return null
        val hours = settings.firstReplyHours(caller.firmId) ?: return null
        return clock.instant().minus(Duration.ofHours(hours.toLong()))
    }

    /** The caller's own read marker: everything now is read, or (with [read] false) nothing is. */
    fun mark(
        caller: Caller,
        threadId: UUID,
        read: Boolean,
    ) {
        requireOn(caller.firmId)
        if (read) {
            reads.markRead(
                caller.firmId,
                threadId,
                caller.sub,
                clock.instant(),
            )
        } else {
            reads.markUnread(caller.firmId, threadId, caller.sub)
        }
    }

    private fun StoredRecord.withData(change: (ObjectNode) -> Unit): StoredRecord = copy(data = data.deepCopy().also(change))

    private companion object {
        const val WAITING = "waiting"
        const val DUE = "replyDueAt"
        const val OVERDUE = "overdue"
        const val UNREAD_FOR_ME = "unreadForMe"
    }
}

/**
 * The stored part of a thread's waiting state, in its `data`: [LAST_DIRECTION] (`in`: the client or an outside sender wrote
 * last, `out`: the firm did) and [WAITING_SINCE] (when the current unanswered incoming run began; absent after an answer).
 * Kept whatever the flag says, so turning it on later has the history; the response shows them only with the flag on.
 */
object ThreadWaiting {
    const val LAST_DIRECTION = "lastDirection"
    const val WAITING_SINCE = "waitingSince"
    const val US = "us"
    const val CLIENT = "client"
    const val IN = "in"
    const val OUT = "out"

    /** [data] after a message came [at]: [incoming] starts a run (unless one runs), an answer ends it. Returns the names that changed. */
    fun messageAdded(
        data: ObjectNode,
        at: Instant,
        incoming: Boolean,
    ): List<String> {
        val before = data.path(LAST_DIRECTION).asText("")
        data.put(LAST_DIRECTION, if (incoming) IN else OUT)
        if (!incoming) {
            data.remove(WAITING_SINCE)
        } else if (before != IN || !data.hasNonNull(WAITING_SINCE)) {
            data.put(WAITING_SINCE, at.toString())
        }
        return listOf(LAST_DIRECTION, WAITING_SINCE)
    }

    /** `us`, `client` or null (archived thread, or nothing known of its direction). */
    fun stateOf(
        status: String,
        data: ObjectNode,
    ): String? =
        when {
            status != ThreadKind.OPEN -> null
            data.path(LAST_DIRECTION).asText("") == IN -> US
            data.path(LAST_DIRECTION).asText("") == OUT -> CLIENT
            else -> null
        }

    /** Takes the stored fields out of a response copy. */
    fun strip(data: ObjectNode) {
        data.remove(LAST_DIRECTION)
        data.remove(WAITING_SINCE)
    }
}
