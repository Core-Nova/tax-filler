package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.RecordPageView
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.model.ThreadKind
import java.time.Instant
import java.util.UUID

/**
 * The thread list: `q` is a whole subject, matched (case ignored) through its keyed index, since subjects are sealed
 * and never searched as text. Reading one thread, editing its tags and subject, archiving and its history are the
 * shared record operations.
 */
class ThreadService(
    private val queries: RecordQueryService,
    private val sealed: SealedFields,
    private val states: ThreadStates,
    private val transactions: FirmTransactions,
) {
    /** The member's own read marker of a thread (404 while `firm.thread_states` is off); the thread's access was decided before. */
    fun markRead(
        caller: Caller,
        threadId: UUID,
        read: Boolean,
    ) {
        states.requireOn(caller.firmId)
        transactions.inFirm(caller.firmId) { states.mark(caller, threadId, read) }
    }

    /** The first-reply cut-off of the firm (settings are read in its transaction); the epoch (nothing is overdue) without hours. */
    private fun cutoff(caller: Caller): Instant = transactions.inFirm(caller.firmId) { states.overdueBefore(caller) } ?: Instant.EPOCH

    /** The state filters need the flag: `waiting` and `unread` or `overdue` (404 while it is off). */
    fun list(
        caller: Caller,
        query: RecordQuery,
        byState: ThreadStateFilters = ThreadStateFilters(),
    ): RecordPageView {
        if (byState.any()) states.requireOn(caller.firmId)
        val filters =
            query.filters.copy(
                waiting = byState.waiting,
                unreadFor = caller.sub.takeIf { byState.unread },
                threadOverdueBefore = if (byState.overdue) cutoff(caller) else null,
            )
        return queries.list(
            ThreadKind,
            caller,
            query.copy(
                filters = filters,
                q = null,
                indexes =
                    query.q
                        ?.trim()
                        ?.takeIf { it.isNotEmpty() }
                        ?.let(sealed::textIndexes),
            ),
        )
    }
}

/** The state filters of the thread list (AF13): who owes the next answer (`us` or `client`), only unread for the caller, only overdue. */
data class ThreadStateFilters(
    val waiting: String? = null,
    val unread: Boolean = false,
    val overdue: Boolean = false,
) {
    fun any(): Boolean = waiting != null || unread || overdue
}
