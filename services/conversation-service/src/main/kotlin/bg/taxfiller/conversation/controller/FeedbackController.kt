package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.FeedbackDto
import bg.taxfiller.conversation.dto.FeedbackInput
import bg.taxfiller.conversation.dto.FeedbackPromptDto
import bg.taxfiller.conversation.mapper.RecordDtoMapper
import bg.taxfiller.conversation.model.FeedbackAnswer
import bg.taxfiller.conversation.model.FeedbackView
import bg.taxfiller.conversation.service.FeedbackService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Client feedback (`/v1/feedback`, AF43, flag `firm.feedback`): a portal contact's prompt and one-tap rating. */
@RestController
@RequestMapping("/feedback")
class FeedbackController(
    private val mapper: RecordDtoMapper,
    private val feedback: FeedbackService,
) {
    @GetMapping("/prompt")
    @DecidedInService("portal.read", reason = ON_CLIENT)
    fun prompt(principal: Principal): FeedbackPromptDto {
        val view = feedback.prompt(mapper.caller(principal))
        return FeedbackPromptDto(view.pending?.let(::dto), view.recent?.let(::dto))
    }

    @PutMapping("/{id}")
    @DecidedInService("portal.message", reason = ON_CLIENT)
    fun rate(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: FeedbackInput,
    ): FeedbackDto = dto(feedback.rate(mapper.caller(principal), id, FeedbackAnswer(body.score!!, body.comment)))

    private fun dto(view: FeedbackView): FeedbackDto {
        val f = view.feedback
        return FeedbackDto(f.id, f.kind, f.subjectId, f.clientId, f.requestedAt, f.score, view.comment, f.changeableUntil)
    }

    private companion object {
        const val ON_CLIENT =
            "the request names its client group, and the contact it was made for is the only one who may see or answer it: " +
                "decided in the service on that client group (portal.read / portal.message)"
    }
}
