package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.FirmErasureDto
import bg.taxfiller.identity.dto.FirmErasureListDto
import bg.taxfiller.identity.dto.FirmErasureServiceDto
import bg.taxfiller.identity.dto.KeptRecordsDto
import bg.taxfiller.identity.model.FirmErasureCaller
import bg.taxfiller.identity.model.FirmErasureState
import bg.taxfiller.identity.model.FirmErasureView
import bg.taxfiller.identity.model.ServiceStanding
import bg.taxfiller.identity.service.FirmErasureRequestService
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Component
import java.util.UUID

/** Pure conversions of the deletion of a firm or a client group (V48). */
@Component
class FirmErasureMapper(
    private val firms: FirmMapper,
) {
    /** The token's subject and active firm; a token with `act` is a delegate's, whatever else it says. */
    fun caller(jwt: Jwt): FirmErasureCaller {
        val caller = firms.caller(jwt)
        return FirmErasureCaller(caller.userId, caller.firmId, jwt.getClaimAsString("sid"), jwt.hasClaim("act"))
    }

    fun id(value: String): UUID =
        runCatching { UUID.fromString(value) }.getOrNull() ?: throw NotFoundException(FirmErasureRequestService.NOT_FOUND)

    fun state(value: String): FirmErasureState =
        FirmErasureState.entries.firstOrNull { it.code == value }
            ?: throw ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Unknown status")

    fun toDto(views: List<FirmErasureView>) = FirmErasureListDto(views.map(::toDto))

    fun toDto(view: FirmErasureView): FirmErasureDto =
        with(view.erasure) {
            FirmErasureDto(
                id = id,
                firmId = firmId,
                clientId = clientId,
                status = state.code,
                handover = handover.code,
                requestedBy = requestedBy,
                requestedAt = requestedAt,
                confirmedAt = confirmedAt,
                notBefore = notBefore,
                startedAt = startedAt,
                completedAt = completedAt,
                cancellable = state.isCancellable,
                services = view.services.map(::toDto),
            )
        }

    private fun toDto(standing: ServiceStanding) =
        FirmErasureServiceDto(
            service = standing.reply.service,
            state = standing.state.code,
            reasons = standing.reply.reasons,
            confirmedAt = standing.reply.confirmedAt,
            deleted = standing.reply.deleted,
            kept = standing.reply.kept.map { KeptRecordsDto(it.reason, it.count, it.until) },
        )
}
