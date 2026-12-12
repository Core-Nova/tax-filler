package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.IntakeFormKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock

/**
 * Intake forms: of a client group the caller may write. Each answer is a text (at most 2 000 characters), a number,
 * yes/no or empty. Sending sets `sentAt`, recalling clears it; submitting sets `submittedAt`, reopening clears it.
 */
class IntakeFormRules(
    private val clients: ClientReferences,
    private val clock: Clock,
) : NoRules(IntakeFormKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_WRITE)
        draft.data.path(ANSWERS).forEachIndexed { i, answer -> requireScalar(answer.path(ANSWER), "$ANSWERS[$i].$ANSWER") }
        return draft.data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        val now = clock.instant().toString()
        when (context.record.status to move.to) {
            IntakeFormKind.DRAFT to IntakeFormKind.SENT -> data.put(SENT_AT, now)
            IntakeFormKind.SENT to IntakeFormKind.DRAFT -> data.remove(SENT_AT)
            IntakeFormKind.SENT to IntakeFormKind.SUBMITTED -> data.put(SUBMITTED_AT, now)
            IntakeFormKind.SUBMITTED to IntakeFormKind.SENT -> data.remove(SUBMITTED_AT)
        }
        return data
    }

    private fun requireScalar(
        answer: JsonNode,
        field: String,
    ) {
        val ok = answer.isMissingNode || answer.isNull || answer.isNumber || answer.isBoolean || answer.isTextual
        if (!ok || (answer.isTextual && answer.asText().length > MAX_TEXT)) throw ValidationFailedException(field, "invalid")
    }

    private companion object {
        const val ANSWERS = "answers"
        const val ANSWER = "answer"
        const val SENT_AT = "sentAt"
        const val SUBMITTED_AT = "submittedAt"
        const val MAX_TEXT = 2000
    }
}
