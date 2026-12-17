package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.BreakGlassRequestDto
import bg.taxfiller.identity.dto.BreakGlassSessionDto
import bg.taxfiller.identity.dto.BreakGlassTokenDto
import bg.taxfiller.identity.model.BreakGlassReason
import bg.taxfiller.identity.model.BreakGlassSession
import bg.taxfiller.identity.model.BreakGlassToken
import bg.taxfiller.identity.model.NewBreakGlassRequest
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import java.util.UUID

@Component
class BreakGlassMapper {
    fun toRequest(dto: BreakGlassRequestDto): NewBreakGlassRequest =
        NewBreakGlassRequest(
            ticket = dto.ticket,
            reason =
                BreakGlassReason.of(dto.reason)
                    ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_reason", "Unknown reason"),
            targetUser = parse(dto.userId) ?: throw NotFoundException("user_not_found"),
        )

    fun sessionId(raw: String): UUID = parse(raw) ?: throw NotFoundException("break_glass_not_found")

    fun toDto(session: BreakGlassSession): BreakGlassSessionDto =
        BreakGlassSessionDto(
            id = session.id.toString(),
            ticket = session.ticket,
            reason = session.reason.code,
            requestedBy = session.requestedBy.toString(),
            userId = session.targetUser.toString(),
            status = session.status.code,
            decidedBy = session.decidedBy?.toString(),
            createdAt = session.createdAt.toString(),
            decidedAt = session.decidedAt?.toString(),
            openedAt = session.openedAt?.toString(),
            expiresAt = session.expiresAt?.toString(),
            endedAt = session.endedAt?.toString(),
        )

    fun toDto(token: BreakGlassToken): BreakGlassTokenDto = BreakGlassTokenDto(token.accessToken, "Bearer", token.expiresAt.toString())

    private fun parse(raw: String): UUID? = runCatching { UUID.fromString(raw) }.getOrNull()
}
