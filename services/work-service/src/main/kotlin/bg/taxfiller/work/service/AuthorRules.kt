package bg.taxfiller.work.service

import bg.taxfiller.records.Transition
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import com.fasterxml.jackson.databind.node.ObjectNode

/**
 * Who did the work that someone else approves: a job's preparer, an NRA letter's owner. Work sent on always names its
 * author, and the name is fixed until it is sent back, so nobody approves their own work by leaving or clearing it.
 */
internal object AuthorRules {
    /** The history note of an approval by the work's own author, which only a firm's one active member can make. */
    private const val NO_SECOND_REVIEWER = "no_second_reviewer"

    /** The note for a move whose key is in [approvals], made by the author in [field]; null for any other move. */
    fun noSecondReviewer(
        context: TransitionContext,
        move: Transition<TransitionContext>,
        field: String,
        approvals: Set<String>,
    ): String? = if (move.key in approvals && context.callerIsAuthor(field)) NO_SECOND_REVIEWER else null

    /** Puts the sender in [field] of [data] when it names nobody (the system sends for nobody). */
    fun nameSender(
        context: TransitionContext,
        data: ObjectNode,
        field: String,
    ) {
        if (context.caller.principal != null && data.path(field).asText("").isEmpty()) data.put(field, context.caller.sub)
    }

    /** 400 `immutable` on [field] when an edit changes it in a status other than [free]. */
    fun requireSame(
        draft: Draft,
        field: String,
        free: Set<String>,
    ) {
        val before = draft.before ?: return
        if (before.status in free) return
        if (draft.data.path(field).asText("") != before.data.path(field).asText("")) throw ValidationFailedException(field, "immutable")
    }
}
