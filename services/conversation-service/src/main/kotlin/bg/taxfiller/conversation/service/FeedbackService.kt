package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.Feedback
import bg.taxfiller.conversation.model.FeedbackAnswer
import bg.taxfiller.conversation.model.FeedbackClosedException
import bg.taxfiller.conversation.model.FeedbackFacts
import bg.taxfiller.conversation.model.FeedbackKinds
import bg.taxfiller.conversation.model.FeedbackPromptView
import bg.taxfiller.conversation.model.FeedbackView
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.FeedbackStore
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** What the portal routes of client feedback need besides the store: flags, the guard, the seal, events and the clock. */
data class FeedbackParts(
    val flags: FeatureFlags,
    val guard: PermissionGuard,
    val sealed: SealedFields,
    val events: ConversationEventRecorder,
    val clock: Clock,
)

/**
 * A portal contact's side of client feedback (AF43). `GET /v1/feedback/prompt` shows at most one unanswered request a
 * day (the newest one made in the last 14 days; asked again the same day it is the same one) and the latest answer
 * still open to change. `PUT /v1/feedback/{id}` rates 1 to 5 with an optional comment, and may change it for 7 days after
 * the first rating (409 `feedback_closed` after). Only the contact the request was made for sees or answers it
 * (another contact: 404), and only with `portal.read` / `portal.message` on its client group. The comment is sealed
 * (type `feedback`); `conversation.feedback.rated.v1` carries the score, never the comment. Off with `firm.feedback`: 404.
 */
class FeedbackService(
    private val store: FeedbackStore,
    private val parts: FeedbackParts,
    private val transactions: FirmTransactions,
) {
    fun prompt(caller: Caller): FeedbackPromptView {
        requireContact(caller)
        return transactions.inFirm(caller.firmId) {
            val now = parts.clock.instant()
            val day = LocalDate.now(parts.clock.withZone(ZONE))
            val shown = store.promptOf(caller.firmId, caller.sub, day) ?: pick(caller, day, now)
            val pending = shown?.takeIf { it.score == null && allowed(caller, it, PORTAL_READ) }
            val recent =
                store
                    .latestAnswered(caller.firmId, caller.sub, now.minus(FeedbackKinds.CHANGE_WINDOW))
                    ?.takeIf { allowed(caller, it, PORTAL_READ) }
            FeedbackPromptView(pending?.let { view(it) }, recent?.let { view(it) })
        }
    }

    fun rate(
        caller: Caller,
        id: UUID,
        answer: FeedbackAnswer,
    ): FeedbackView {
        requireContact(caller)
        val comment = checked(answer)
        return transactions.inFirm(caller.firmId) {
            val current = store.findForUpdate(caller.firmId, id)?.takeIf { it.contactSub == caller.sub } ?: throw NotFoundException()
            require(caller, current, PORTAL_MESSAGE)
            val now = parts.clock.instant()
            current.ratedAt?.let { if (now.isAfter(it.plus(FeedbackKinds.CHANGE_WINDOW))) throw FeedbackClosedException() }
            val rated = current.copy(score = answer.score, ratedAt = current.ratedAt ?: now, changedAt = now)
            store.answer(rated)
            seal(rated, comment)
            if (current.score != answer.score) parts.events.feedbackRated(caller.eventActorId, FeedbackFacts(rated, answer.score), now)
            FeedbackView(rated, comment)
        }
    }

    /** The request to show today: the newest unanswered one the contact may still see, booked as the day's prompt. */
    private fun pick(
        caller: Caller,
        day: LocalDate,
        now: Instant,
    ): Feedback? {
        val next = store.newestPending(caller.firmId, caller.sub, now.minus(FeedbackKinds.PENDING_WINDOW)) ?: return null
        store.markPrompted(caller.firmId, caller.sub, day, next.id)
        return next
    }

    private fun requireContact(caller: Caller) {
        val roles = caller.principal?.wsRoles.orEmpty()
        if (!parts.flags.enabled(FeatureFlags.FEEDBACK, caller.firmId.toString(), roles)) throw NotFoundException()
        if (!caller.isContact) throw ForbiddenException(PERMISSION_MISSING)
    }

    private fun allowed(
        caller: Caller,
        feedback: Feedback,
        permission: String,
    ): Boolean {
        val principal = caller.principal ?: return false
        val resource = ClientReferences.resourceOf(caller.firmId, feedback.clientId)
        return parts.guard.allows(principal, Permission.fromKey(permission)!!, resource)
    }

    private fun require(
        caller: Caller,
        feedback: Feedback,
        permission: String,
    ) {
        val principal = caller.principal ?: return
        parts.guard.require(principal, Permission.fromKey(permission)!!, ClientReferences.resourceOf(caller.firmId, feedback.clientId))
    }

    private fun checked(answer: FeedbackAnswer): String? {
        if (answer.score !in FeedbackKinds.MIN_SCORE..FeedbackKinds.MAX_SCORE) throw ValidationFailedException("score", "out_of_range")
        val comment = answer.comment?.trim()?.takeIf { it.isNotEmpty() }
        if (comment != null && comment.length > FeedbackKinds.MAX_COMMENT) throw ValidationFailedException("comment", "too_long")
        return comment
    }

    private fun seal(
        feedback: Feedback,
        comment: String?,
    ) {
        if (comment == null) {
            parts.sealed.erase(FeedbackKinds.SEALED_TYPE, feedback.firmId, feedback.id)
        } else {
            parts.sealed.sealAs(FeedbackKinds.SEALED_TYPE, feedback.firmId, feedback.id, mapOf(FeedbackKinds.COMMENT to comment))
        }
    }

    private fun view(feedback: Feedback): FeedbackView {
        val comment =
            parts.sealed
                .open(FeedbackKinds.SEALED_TYPE, feedback.firmId, listOf(feedback.id))[feedback.id]
                ?.path(FeedbackKinds.COMMENT)
                ?.asText()
        return FeedbackView(feedback, comment)
    }

    private companion object {
        const val PORTAL_READ = "portal.read"
        const val PORTAL_MESSAGE = "portal.message"
        const val PERMISSION_MISSING = "permission_missing"
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
