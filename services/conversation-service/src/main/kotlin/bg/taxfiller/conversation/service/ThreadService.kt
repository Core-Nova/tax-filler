package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.RecordPageView
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.model.ThreadKind

/**
 * The thread list: `q` is a whole subject, matched (case ignored) through its keyed index, since subjects are sealed
 * and never searched as text. Reading one thread, editing its tags and subject, archiving and its history are the
 * shared record operations.
 */
class ThreadService(
    private val queries: RecordQueryService,
    private val sealed: SealedFields,
) {
    fun list(
        caller: Caller,
        query: RecordQuery,
    ): RecordPageView =
        queries.list(
            ThreadKind,
            caller,
            query.copy(
                q = null,
                indexes =
                    query.q
                        ?.trim()
                        ?.takeIf { it.isNotEmpty() }
                        ?.let(sealed::textIndexes),
            ),
        )
}
