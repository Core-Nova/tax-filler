package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.ApprovalCodeSentDto
import bg.taxfiller.identity.dto.ApprovalLinkCreateRequest
import bg.taxfiller.identity.dto.ApprovalLinkDto
import bg.taxfiller.identity.dto.ApprovalLinkStateDto
import bg.taxfiller.identity.dto.ApprovalLinksDto
import bg.taxfiller.identity.dto.ApprovalTokenDto
import bg.taxfiller.identity.model.ApprovalBinding
import bg.taxfiller.identity.model.ApprovalCodeOutcome
import bg.taxfiller.identity.model.ApprovalLinkRequest
import bg.taxfiller.identity.model.ApprovalLinkState
import bg.taxfiller.identity.model.ApprovalLinkView
import bg.taxfiller.identity.model.ApprovalToken
import bg.taxfiller.identity.model.ApprovalVerifyOutcome
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** Approval links (AC07) between DTOs and models, and the outcomes of the page's steps as answers or problems. */
@Component
class ApprovalLinkMapper(
    private val clock: Clock,
) {
    fun toModel(
        workspaceId: UUID,
        taxpayerId: UUID,
        body: ApprovalLinkCreateRequest,
    ): ApprovalLinkRequest {
        val caseId = uuidOrNull(body.caseId) ?: throw invalid("caseId")
        val preparationId = body.preparationId?.let { uuidOrNull(it) ?: throw invalid("preparationId") }
        return ApprovalLinkRequest(workspaceId, taxpayerId, ApprovalBinding(caseId, body.caseVersion!!, preparationId))
    }

    fun toDto(link: ApprovalLinkView): ApprovalLinkDto =
        ApprovalLinkDto(
            id = link.id.toString(),
            taxpayerId = link.taxpayerId.toString(),
            caseId = link.binding.caseId.toString(),
            caseVersion = link.binding.caseVersion,
            preparationId = link.binding.preparationId?.toString(),
            status = link.status.code,
            expired = !Instant.now(clock).isBefore(link.expiresAt),
            expiresAt = link.expiresAt.toString(),
            createdAt = link.createdAt.toString(),
            usedAt = link.usedAt?.toString(),
        )

    fun toDto(links: List<ApprovalLinkView>): ApprovalLinksDto = ApprovalLinksDto(links.map(::toDto))

    fun toDto(state: ApprovalLinkState): ApprovalLinkStateDto = ApprovalLinkStateDto(state.expiresAt.toString(), state.codeSent)

    /** A sent code, or the refusal: 429 `code_rate_limited` (with `retryAfterSeconds`) or 429 `code_limit_reached`. */
    fun toDto(outcome: ApprovalCodeOutcome): ApprovalCodeSentDto =
        when (outcome) {
            is ApprovalCodeOutcome.Sent -> ApprovalCodeSentDto(outcome.expiresAt.toString())
            is ApprovalCodeOutcome.TooSoon ->
                throw ProblemException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "code_rate_limited",
                    "Wait a moment before asking for another code",
                    extensions = mapOf("retryAfterSeconds" to outcome.retryAfterSeconds),
                )
            ApprovalCodeOutcome.LimitReached ->
                throw ProblemException(HttpStatus.TOO_MANY_REQUESTS, "code_limit_reached", "Ask your accountant for a new link")
        }

    /** The token, or the refusal: 400 `code_invalid` (with `attemptsLeft`), 400 `code_expired`, 410 when it locked the link. */
    fun toDto(outcome: ApprovalVerifyOutcome): ApprovalTokenDto =
        when (outcome) {
            is ApprovalVerifyOutcome.Verified -> toDto(outcome.token)
            is ApprovalVerifyOutcome.WrongCode ->
                throw ProblemException(
                    HttpStatus.BAD_REQUEST,
                    "code_invalid",
                    "The code is not right",
                    extensions = mapOf("attemptsLeft" to outcome.attemptsLeft),
                )
            ApprovalVerifyOutcome.CodeExpired -> throw ProblemException(HttpStatus.BAD_REQUEST, "code_expired", "Ask for a new code")
            ApprovalVerifyOutcome.Locked ->
                throw ProblemException(HttpStatus.GONE, "approval_link_gone", "Too many wrong codes; ask your accountant for a new link")
        }

    private fun toDto(token: ApprovalToken): ApprovalTokenDto = ApprovalTokenDto(token.token, token.expiresAt.toString())

    private fun uuidOrNull(raw: String): UUID? = runCatching { UUID.fromString(raw.trim()) }.getOrNull()

    private fun invalid(field: String) = ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Invalid request", field)
}
